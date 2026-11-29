# FaceAttend Starter v1

A mobile-first attendance web app starter using HTML, CSS, vanilla JavaScript ES modules, Supabase and Netlify.

## Included
- Responsive dashboard and navigation
- Supabase email/password login wiring
- People roster UI and Supabase CRUD for roster insert/list
- Consent-based enrollment photos and a JavaScript attendance API with a private DeepFace worker
- Today's attendance list
- CSV export for today's records
- Starter PostgreSQL schema and RLS

## Configure Supabase
1. Create a Supabase project.
2. Run `database/schema.sql` in the SQL Editor.
3. In `src/config/supabase.js`, set your project URL and publishable (anon) key.
4. Create users through Supabase Auth. For the starter, sign-up is not exposed in the app.
5. Serve the site over HTTPS or localhost for camera access.

## Run locally
Use a local static web server (not `file://`):
- VS Code Live Server, or
- `python -m http.server 8000` then open `http://localhost:8000`.

## Attendance verification backend

The Attendance page performs a 1:1 check against the selected active employee's enrollment photo and records attendance only after a match. The public API is Node.js; it validates the signed-in Supabase session, reads the private enrollment photo, and records the result. A private Python worker retains DeepFace matching and the existing probabilistic anti-spoof check. The browser never receives the Supabase service-role key, and neither service intentionally stores captured attendance images.

1. Apply `database/milestone-3-employee-import.sql` and ensure employees have consented enrollment photos.
2. In `backend`, create the environment file if you do not already have one. Set the Supabase URL, publishable key, service-role key, and a long random `FACE_VERIFICATION_TOKEN`. Keep `.env` private; never put the service-role key or worker token in browser code.
   ```powershell
   cd backend
   if (-not (Test-Path .env)) { Copy-Item .env.example .env }
   ```
3. In a terminal from `backend`, install the Python worker dependencies and run the worker:
   ```powershell
   py -m venv .venv
   .\.venv\Scripts\Activate.ps1
   pip install -r requirements.txt
   uvicorn main:app --reload --host 127.0.0.1 --port 8002
   ```
4. In a second terminal from `backend`, install the Node.js 20+ dependencies and start the JavaScript API:
   ```powershell
   npm install
   npm start
   ```
   The Node API listens on `http://localhost:8001`; the Python worker listens privately on `http://127.0.0.1:8002`. Both load the same backend `.env` file. The first face check may download DeepFace model weights and take time.
5. Add the exact frontend origin to `ALLOWED_ORIGINS` in `backend/.env`. The default allows `http://localhost:8000`; add the origin used by VS Code Live Server or your deployed site as needed. For a deployed frontend, deploy the Node API at a public HTTPS URL, set that URL in `ATTENDANCE_API_URL` in `src/config/supabase.js`, and allow the deployed frontend origin in `ALLOWED_ORIGINS`.

The Python worker must stay private and be reachable only by the Node API. In a cloud deployment, use the platform's private service networking and set the same `FACE_VERIFICATION_TOKEN` on both services. For Docker, build `backend/Dockerfile.node` for the public Node API and `backend/Dockerfile` for the Python worker; attach both to a private Docker network, publish only the Node API port, and set `FACE_VERIFICATION_URL` on the Node service to the worker's private address.

DeepFace code is MIT-licensed, but downloaded recognition and anti-spoof model weights may have separate terms; check the selected weights' license before commercial use. The image anti-spoof check is probabilistic and is not guaranteed liveness detection. This feature is experimental: validate it with your camera, lighting, and workforce before relying on it, obtain informed consent, define retention/deletion controls, secure the backend, and maintain an operational non-biometric attendance alternative. The existing starter RLS policies are not production-ready multi-tenant controls.

## Important limitations
- CSV export currently covers today's attendance only; XLSX is planned.
- Both the JavaScript API and private face-verification worker must be running; hosted frontends must use the deployed HTTPS API URL rather than `localhost`.
- Face matching and anti-spoofing are probabilistic; neither guarantees identity or liveness.

## Milestone 2 — Employee registration & enrollment photo

- Registration now supports Employee No., Full name, Department, and Position.
- The roster shows enrollment status and an Enroll/Re-enroll action.
- Enrollment requests explicit confirmation and captures a still photo using the phone's front camera.
- Captured enrollment photos are uploaded to the private `face-enrollment` Storage bucket under a user-scoped folder; the database stores enrollment status and photo path metadata.
- The photo is used as the reference for the private DeepFace worker described above. Enrollment alone does not verify identity.

### Apply the Milestone 2 SQL

Run the Milestone 2 additions at the end of `database/schema.sql` in Supabase SQL Editor. If the base schema was already applied, the ALTER TABLE and bucket setup additions can be run separately.


## Milestone 3 — Excel employee import

The People page now imports `.xlsx`/`.xls` workbooks using these exact headers: `Employee ID`, `First Name`, `Last Name`, `Department Name`, `Position Name`. Download the in-app template first. Rows missing Employee ID, First Name, or Last Name and duplicate IDs within the workbook are skipped and reported. Existing Employee IDs are upserted (updated); new IDs are inserted. Importing the roster does not overwrite face-enrollment fields.

Employees can be edited or permanently deleted from the People page. Deleting an employee also deletes their attendance history; the database migration configures this cascade.

Before using this feature against Supabase, run the latest `database/milestone-3-employee-import.sql`. If you ran an earlier version, run the updated script again to install the employee-delete policy, attendance cascade, private photo bucket, and storage policies. This migration adds `first_name`, `last_name`, `position`, and the face-enrollment metadata columns. SheetJS is loaded from jsDelivr, so the Excel import requires an internet connection. Store Employee IDs as text in Excel if leading zeros are significant.

**Biometric note:** the enrollment screen stores a consented photograph. DeepFace generates and compares face representations in the protected backend; it does not persist a separate face template in this app. Keep consent, access controls, retention/deletion rules, a tested fallback, and model-weight licensing in scope.
