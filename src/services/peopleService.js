import {
  getSupabase
} from './supabaseClient.js';

export async function listPeople() {
  const db = await getSupabase();
  if (!db) return [];

  const pageSize = 1000;
  const people = [];

  for (let start = 0;; start += pageSize) {
    const {
      data,
      error
    } = await db.from('people')
      .select('id,employee_number,first_name,last_name,department,position,active,face_enrolled,face_enrolled_at,face_enrollment_path')
      .order('last_name')
      .order('employee_number')
      .range(start, start + pageSize - 1);
    if (error) throw error;

    const page = data ?? [];
    people.push(...page);
    if (page.length < pageSize) break;
  }

  return people;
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

export async function updatePerson(personId, changes) {
  const db = await getSupabase();
  if (!db) throw new Error('Configure Supabase first.');
  const {
    data,
    error
  } = await db.from('people').update(changes).eq('id', personId).select().single();
  if (error) throw error;
  return data;
}

export async function deletePerson(person) {
  const db = await getSupabase();
  if (!db) throw new Error('Configure Supabase first.');
  const {
    data,
    error
  } = await db.from('people').delete().eq('id', person.id).select('id').single();
  if (error) throw error;
  if (!data) throw new Error('Employee was not found or you do not have permission to delete it.');

  if (!person.face_enrollment_path) return;
  const {
    error: photoError
  } = await db.storage.from('face-enrollment').remove([person.face_enrollment_path]);
  return photoError ? {
    photoCleanupError: photoError.message
  } : undefined;
}

// Employee ID is the stable key. Existing IDs are updated; new IDs are inserted.
export async function importPeople(rows, onProgress) {
  const db = await getSupabase();
  if (!db) throw new Error('Configure Supabase first.');
  if (!rows.length) return {
    count: 0
  };

  const batchSize = 100;
  let imported = 0;

  for (let start = 0; start < rows.length; start += batchSize) {
    const batch = rows.slice(start, start + batchSize);
    const {
      data,
      error
    } = await db.from('people').upsert(batch, {
      onConflict: 'employee_number'
    }).select('id');

    if (error) throw error;
    imported += data?.length ?? batch.length;
    onProgress?.({
      completed: Math.min(start + batch.length, rows.length),
      total: rows.length,
      percent: Math.round(Math.min(start + batch.length, rows.length) / rows.length * 100)
    });
  }

  return {
    count: imported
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