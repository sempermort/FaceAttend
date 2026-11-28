import {
  getSupabase
} from './supabaseClient.js';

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