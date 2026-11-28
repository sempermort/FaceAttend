import {
  getSupabase
} from './supabaseClient.js';
export async function signIn(email, password) {
  const db = await getSupabase();
  if (!db) throw new Error('Supabase is not configured. Add your project URL and publishable key.');
  const {
    data,
    error
  } = await db.auth.signInWithPassword({
    email,
    password
  });
  if (error) throw error;
  return data.user;
}
export async function signOut() {
  const db = await getSupabase();
  if (db) {
    const {
      error
    } = await db.auth.signOut();
    if (error) throw error;
  }
}
export async function getSession() {
  const db = await getSupabase();
  if (!db) return null;
  const {
    data,
    error
  } = await db.auth.getSession();
  if (error) throw error;
  return data.session;
}
export async function onAuthChange(callback) {
  const db = await getSupabase();
  if (!db) return () => {};
  const {
    data
  } = db.auth.onAuthStateChange((_event, session) => callback(session));
  return () => data.subscription.unsubscribe();
}