# FaceAttend Starter v1

A mobile-first attendance web app starter using HTML, CSS, vanilla JavaScript ES modules, Supabase and Netlify.

## Included
- Responsive dashboard and navigation
- Supabase email/password login wiring
- People roster UI and Supabase CRUD for roster insert/list
- Camera preview (technical test only; no facial recognition)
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

## Important limitations
- Camera preview is a test and does not recognize faces or record attendance.
- CSV export currently covers today's attendance only; XLSX is planned.
- RLS policies are starter policies for a single trusted workspace, not production-ready multi-tenant controls.
- Biometric data and enrollment are not implemented. Before deployment, review consent, alternatives, security, retention, applicable laws, and vendor/service requirements.
