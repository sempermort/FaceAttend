import {
  getSupabase
} from './supabaseClient.js';

export async function listPeople() {
  const db = await getSupabase();
  if (!db) return [];
  const {
    data,
    error
  } = await db.from('people')
    .select('id,employee_number,first_name,last_name,department,position,active,face_enrolled,face_enrolled_at')
    .order('last_name');
  if (error) throw error;
  return data ?? [];
}

export async function addPerson(person) {
  const db = await getSupabase();
  if (!db) throw new Error('Configure Supabase first.');
  const {
    data,
    error
  } = await db.from('people').insert(person).select().single();
  if (error) throw error;
  return data;
}

// Employee ID is the stable key. Existing IDs are updated; new IDs are inserted.
export async function importPeople(rows) {
  const db = await getSupabase();
  if (!db) throw new Error('Configure Supabase first.');
  if (!rows.length) return {
    count: 0
  };
  const {
    data,
    error
  } = await db.from('people').upsert(rows, {
    onConflict: 'employee_number'
  }).select('id');
  if (error) throw error;
  return {
    count: data?.length ?? rows.length
  };
}

// Temporary enrollment-photo capture only. This is NOT a biometric template.
export async function enrollFacePhoto(personId, blob, consent) {
  if (!consent) throw new Error('Enrollment consent is required.');
  const db = await getSupabase();
  if (!db) throw new Error('Configure Supabase first.');
  const {
    data: {
      user
    },
    error: userError
  } = await db.auth.getUser();
  if (userError || !user) throw new Error('Please sign in again.');
  const path = `${user.id}/${personId}/${Date.now()}.jpg`;
  const {
    error: uploadError
  } = await db.storage.from('face-enrollment').upload(path, blob, {
    contentType: 'image/jpeg',
    upsert: false
  });
  if (uploadError) throw uploadError;
  const {
    error: updateError
  } = await db.from('people').update({
    face_enrolled: true,
    face_enrolled_at: new Date().toISOString(),
    face_enrollment_path: path
  }).eq('id', personId);
  if (updateError) {
    await db.storage.from('face-enrollment').remove([path]);
    throw updateError;
  }
  return path;
}