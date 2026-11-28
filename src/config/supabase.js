// Replace these with your Supabase project's URL and publishable (anon) key.
// Never place a service-role key in browser code.
export const SUPABASE_URL = 'https://frvsmqpimatjrdguuxsf.supabase.co';
export const SUPABASE_ANON_KEY = 'sb_publishable_a954atageyfbOw55uRtnpA_3g-HSOgM';
export const SUPABASE_CONFIGURED = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);
export const ALLOWED_ORIGINS = 'http://localhost:8000,https://your-netlify-site.netlify.app';
export const DEEPFACE_MODEL = 'ArcFace';
export const DEEPFACE_DETECTOR = 'opencv';
// Set this to the deployed DeepFace API URL. Never put backend secrets here.
export const DEEPFACE_API_URL = '';