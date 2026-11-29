import 'dotenv/config';
import cors from 'cors';
import express from 'express';
import multer from 'multer';

const PORT = Number(process.env.PORT || 8001);
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const allowedOrigins = (process.env.ALLOWED_ORIGINS ||
  'http://localhost:8000,http://127.0.0.1:8000')
  .split(',')
  .map(origin => origin.trim())
  .filter(Boolean);

class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function getSettings() {
  const config = {
    supabaseUrl: process.env.SUPABASE_URL?.replace(/\/+$/, ''),
    anonKey: process.env.SUPABASE_ANON_KEY,
    serviceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY,
    verifierUrl: (process.env.FACE_VERIFICATION_URL || 'http://127.0.0.1:8002').replace(/\/+$/, ''),
    verifierToken: process.env.FACE_VERIFICATION_TOKEN,
  };
  if (!config.supabaseUrl || !config.anonKey || !config.serviceRoleKey || !config.verifierToken) {
    throw new Error(
      'SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY, and FACE_VERIFICATION_TOKEN must be configured.',
    );
  }
  return config;
}

function serviceHeaders(config) {
  return {
    apikey: config.serviceRoleKey,
    Authorization: `Bearer ${config.serviceRoleKey}`,
  };
}

async function fetchWithTimeout(url, options, timeoutMs, errorMessage) {
  try {
    return await fetch(url, {
      ...options,
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch {
    throw new ApiError(502, errorMessage);
  }
}

async function readJson(response, errorMessage) {
  try {
    return await response.json();
  } catch {
    throw new ApiError(502, errorMessage);
  }
}

const app = express();
app.disable('x-powered-by');
app.use((request, response, next) => {
  const origin = request.get('Origin');
  if (origin && !allowedOrigins.includes(origin)) {
    return response.status(403).json({ detail: 'This website origin is not allowed by the attendance API.' });
  }
  return cors({
    origin: origin || false,
    methods: ['GET', 'POST'],
    allowedHeaders: ['Authorization', 'Content-Type'],
  })(request, response, next);
});

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_IMAGE_BYTES, files: 1, fields: 1, fieldSize: 100 },
  fileFilter: (request, file, callback) => {
    if (!file.mimetype.startsWith('image/')) {
      return callback(new ApiError(415, 'Upload a camera image.'));
    }
    return callback(null, true);
  },
});

app.get('/health', (request, response) => {
  response.json({ status: 'ok' });
});

app.post('/attendance/verify', upload.single('image'), async (request, response) => {
  const config = getSettings();
  const authorization = request.get('Authorization') || '';
  const tokenMatch = authorization.match(/^Bearer\s+(.+)$/i);
  if (!tokenMatch) {
    throw new ApiError(401, 'Sign in to verify attendance.');
  }
  if (!request.file) {
    throw new ApiError(400, 'The captured image is missing.');
  }
  const employeeId = request.body.employee_id;
  if (typeof employeeId !== 'string' || !UUID_PATTERN.test(employeeId)) {
    throw new ApiError(400, 'Select a valid employee.');
  }

  const authResponse = await fetchWithTimeout(
    `${config.supabaseUrl}/auth/v1/user`,
    {
      headers: {
        apikey: config.anonKey,
        Authorization: `Bearer ${tokenMatch[1]}`,
      },
    },
    15_000,
    'Could not validate your Supabase session.',
  );
  if (authResponse.status !== 200) {
    throw new ApiError(401, 'Your session is invalid or expired.');
  }
  const user = await readJson(authResponse, 'Supabase returned an invalid user session.');
  if (typeof user.id !== 'string' || !UUID_PATTERN.test(user.id)) {
    throw new ApiError(401, 'Supabase returned an invalid user session.');
  }

  const personUrl = new URL(`${config.supabaseUrl}/rest/v1/people`);
  personUrl.searchParams.set('select', 'id,active,face_enrolled,face_enrollment_path');
  personUrl.searchParams.set('id', `eq.${employeeId}`);
  personUrl.searchParams.set('limit', '1');
  const personResponse = await fetchWithTimeout(
    personUrl,
    { headers: serviceHeaders(config) },
    15_000,
    'Could not load the selected employee.',
  );
  if (!personResponse.ok) {
    throw new ApiError(502, 'Could not load the selected employee.');
  }
  const people = await readJson(personResponse, 'Could not load the selected employee.');
  if (!Array.isArray(people) || people.length === 0) {
    throw new ApiError(404, 'The selected employee was not found.');
  }
  const person = people[0];
  if (!person.active) {
    throw new ApiError(409, 'This employee is inactive.');
  }
  if (!person.face_enrolled || !person.face_enrollment_path) {
    throw new ApiError(409, 'This employee has no enrollment photo.');
  }

  const encodedPath = person.face_enrollment_path
    .split('/')
    .map(segment => encodeURIComponent(segment))
    .join('/');
  const photoResponse = await fetchWithTimeout(
    `${config.supabaseUrl}/storage/v1/object/face-enrollment/${encodedPath}`,
    { headers: serviceHeaders(config) },
    15_000,
    'Could not load the enrollment photo.',
  );
  if (!photoResponse.ok) {
    throw new ApiError(502, 'Could not load the enrollment photo.');
  }
  const enrollmentPhoto = await photoResponse.arrayBuffer();
  if (enrollmentPhoto.byteLength > MAX_IMAGE_BYTES) {
    throw new ApiError(413, 'The enrollment photo must be 5 MB or smaller.');
  }

  const verificationForm = new FormData();
  verificationForm.append(
    'enrollment_image',
    new Blob([enrollmentPhoto], { type: photoResponse.headers.get('content-type') || 'application/octet-stream' }),
    'enrollment-photo',
  );
  verificationForm.append(
    'capture_image',
    new Blob([request.file.buffer], { type: request.file.mimetype }),
    'attendance-check.jpg',
  );
  const verificationResponse = await fetchWithTimeout(
    `${config.verifierUrl}/verify`,
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${config.verifierToken}` },
      body: verificationForm,
    },
    180_000,
    'Could not reach the face verification worker. Make sure the Python worker is running.',
  );
  const verificationResult = await readJson(
    verificationResponse,
    'The face verification worker returned an invalid response.',
  );
  if (!verificationResponse.ok) {
    throw new ApiError(
      verificationResponse.status,
      typeof verificationResult.detail === 'string' ? verificationResult.detail : 'Face verification failed.',
    );
  }
  if (verificationResult.verified !== true) {
    throw new ApiError(401, 'The face did not match the selected employee.');
  }

  const now = new Date();
  const attendanceResponse = await fetchWithTimeout(
    `${config.supabaseUrl}/rest/v1/attendance`,
    {
      method: 'POST',
      headers: {
        ...serviceHeaders(config),
        'Content-Type': 'application/json',
        Prefer: 'return=representation',
      },
      body: JSON.stringify({
        person_id: employeeId,
        recorded_by: user.id,
        attendance_date: now.toISOString().slice(0, 10),
        check_in: now.toISOString(),
        verification_method: 'face',
      }),
    },
    15_000,
    'Face matched, but Supabase could not record attendance.',
  );
  if (attendanceResponse.status === 409) {
    throw new ApiError(409, 'Attendance has already been recorded for this employee today.');
  }
  if (attendanceResponse.status !== 200 && attendanceResponse.status !== 201) {
    throw new ApiError(502, 'Face matched, but Supabase could not record attendance.');
  }

  response.json({ verified: true, message: 'Face verified and attendance recorded.' });
});

app.use((error, request, response, next) => {
  if (response.headersSent) {
    return next(error);
  }
  if (error instanceof multer.MulterError) {
    const status = error.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
    return response.status(status).json({
      detail: status === 413 ? 'The captured image must be 5 MB or smaller.' : 'The uploaded image is invalid.',
    });
  }
  if (error instanceof ApiError) {
    return response.status(error.status).json({ detail: error.message });
  }
  console.error('Attendance API request failed:', error);
  return response.status(500).json({ detail: 'The attendance API encountered an unexpected error.' });
});

try {
  getSettings();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}

if (process.exitCode !== 1) {
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`FaceAttend JavaScript API listening on port ${PORT}.`);
  });
}
