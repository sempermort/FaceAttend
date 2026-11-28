import {getSupabase} from './supabaseClient.js';
export async function listPeople(){const db=await getSupabase();if(!db)return [];const {data,error}=await db.from('people').select('id,employee_number,full_name,department,position,active').order('full_name');if(error)throw error;return data??[];}
export async function addPerson(person){const db=await getSupabase();if(!db)throw new Error('Configure Supabase first.');const {data,error}=await db.from('people').insert(person).select().single();if(error)throw error;return data;}
