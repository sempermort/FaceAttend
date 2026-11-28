import {
  getSupabase
} from './supabaseClient.js';
import {
  DEEPFACE_API_URL
} from '../config/supabase.js';

export async function recordFaceAttendance(personId, imageBlob) {
  if (!DEEPFACE_API_URL) {
    throw new Error('DeepFace API is not configured. Set DEEPFACE_API_URL in src/config/supabase.js after deploying the backend.');
  }

  const db = await getSupabase();
  if (!db) throw new Error('Configure Supabase first.');
  const {
    data: {
      session
    },
    error
  } = await db.auth.getSession();
  if (error) throw error;
  if (!session) throw new Error('Please sign in again.');

  const formData = new FormData();
  formData.append('employee_id', personId);
  formData.append('image', imageBlob, 'attendance-check.jpg');

  const response = await fetch(`${DEEPFACE_API_URL.replace(/\/$/, '')}/attendance/verify`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${session.access_token}`
    },
    body: formData
  });
  let result;
  try {
    result = await response.json();
  } catch (error) {
    if (!response.ok) {
      throw new Error(`Face verification service failed (HTTP ${response.status}).`);
    }
    throw error;
  }
  if (!response.ok) {
    throw new Error(typeof result.detail === 'string' ? result.detail : 'Face verification failed.');
  }
  return result;
}

export async function listToday() {
  const db = await getSupabase();
  if (!db) return [];

  const today = new Date().toISOString().slice(0, 10);
  const {
    data,
    error
  } = await db
    .from('attendance')
    .select(
      'id,person_id,attendance_date,check_in,verification_method,people(employee_number,first_name,last_name,department)'
      )
    .eq('attendance_date', today)
    .order('check_in', {
      ascending: false
    });

  if (error) throw error;
  return data ?? [];
}