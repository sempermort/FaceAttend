import {
  getSupabase
} from './supabaseClient.js';
import {
  ATTENDANCE_API_URL
} from '../config/supabase.js';

export async function recordFaceAttendance(personId, imageBlob) {
  if (!ATTENDANCE_API_URL) {
    throw new Error('Attendance API is not configured. Set ATTENDANCE_API_URL in src/config/supabase.js.');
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

  const apiUrl = `${ATTENDANCE_API_URL.replace(/\/$/, '')}/attendance/verify`;
  let response;
  try {
    response = await fetch(apiUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${session.access_token}`
      },
      body: formData
    });
  } catch (error) {
    if (error instanceof TypeError) {
      throw new Error(
        `Cannot reach the attendance API at ${apiUrl}. Check that the JavaScript backend is running, the API URL is correct, and its CORS settings allow this website.`,
      );
    }
    throw error;
  }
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