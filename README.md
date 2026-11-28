# FaceAttend Starter v1

A mobile-first attendance web app starter using HTML, CSS, vanilla JavaScript ES modules, Supabase and Netlify.

## Included
- Responsive dashboard and navigation
- Supabase email/password login wiring
- People roster UI and Supabase CRUD for roster insert/list
- Consent-based enrollment photos and a DeepFace attendance API scaffold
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

## DeepFace attendance verification

The Attendance page performs a 1:1 check against the selected active employee's enrollment photo and records attendance only after a match. Face verification runs in a separate Python API; the browser never receives the Supabase service-role key. Captures are sent to that API for verification and are not stored in attendance records or intentionally retained after the request.

1. Apply the latest `database/milestone-3-employee-import.sql` migration and ensure employees have consented enrollment photos.
2. In `backend`, create a virtual environment, install `requirements.txt`, and copy `.env.example` to `.env`. Fill in the Supabase URL, publishable key, and service-role key in the backend `.env` only.
   ```powershell
   cd backend
   py -m venv .venv
   .\.venv\Scripts\Activate.ps1
   pip install -r requirements.txt
   Copy-Item .env.example .env
   ```
3. Run locally from the `backend` folder with `uvicorn main:app --reload --host 127.0.0.1 --port 8001`. The first verification downloads the DeepFace model weights and may take time; the backend needs outbound network access and enough disk space.
4. Add the exact frontend origin to `ALLOWED_ORIGINS`, then set `DEEPFACE_API_URL` in `src/config/supabase.js` to the backend URL. For remote use, deploy the Docker image in `backend/Dockerfile` to a host that supports Python containers, configure its environment variables, and use an HTTPS API URL.

To run the container locally from the repository root, build with `docker build -t faceattend-deepface backend` and start it with `docker run --env-file backend/.env -p 8001:8000 faceattend-deepface`.

DeepFace code is MIT-licensed, but downloaded recognition and anti-spoof model weights may have separate terms; check the selected weights' license before commercial use. The image anti-spoof check is probabilistic and is not guaranteed liveness detection. This feature is experimental: validate it with your camera, lighting, and workforce before relying on it, obtain informed consent, define retention/deletion controls, secure the backend, and maintain an operational non-biometric attendance alternative. The existing starter RLS policies are not production-ready multi-tenant controls.

## Important limitations
- CSV export currently covers today's attendance only; XLSX is planned.
- The verification backend must be deployed and `DEEPFACE_API_URL` configured before face attendance can run.
- Face matching and anti-spoofing are probabilistic; neither guarantees identity or liveness.

## Milestone 2 — Employee registration & enrollment photo

- Registration now supports Employee No., Full name, Department, and Position.
- The roster shows enrollment status and an Enroll/Re-enroll action.
- Enrollment requests explicit confirmation and captures a still photo using the phone's front camera.
- Captured enrollment photos are uploaded to the private `face-enrollment` Storage bucket under a user-scoped folder; the database stores enrollment status and photo path metadata.
- The photo is used as the reference for the DeepFace 1:1 verification API described above. Enrollment alone does not verify identity.

### Apply the Milestone 2 SQL

Run the Milestone 2 additions at the end of `database/schema.sql` in Supabase SQL Editor. If the base schema was already applied, the ALTER TABLE and bucket setup additions can be run separately.


## Milestone 3 — Excel employee import

The People page now imports `.xlsx`/`.xls` workbooks using these exact headers: `Employee ID`, `First Name`, `Last Name`, `Department Name`, `Position Name`. Download the in-app template first. Rows missing Employee ID, First Name, or Last Name and duplicate IDs within the workbook are skipped and reported. Existing Employee IDs are upserted (updated); new IDs are inserted. Importing the roster does not overwrite face-enrollment fields.

Employees can be edited or permanently deleted from the People page. Deleting an employee also deletes their attendance history; the database migration configures this cascade.

Before using this feature against Supabase, run the latest `database/milestone-3-employee-import.sql`. If you ran an earlier version, run the updated script again to install the employee-delete policy, attendance cascade, private photo bucket, and storage policies. This migration adds `first_name`, `last_name`, `position`, and the face-enrollment metadata columns. SheetJS is loaded from jsDelivr, so the Excel import requires an internet connection. Store Employee IDs as text in Excel if leading zeros are significant.

**Biometric note:** the enrollment screen stores a consented photograph. DeepFace generates and compares face representations in the protected backend; it does not persist a separate face template in this app. Keep consent, access controls, retention/deletion rules, a tested fallback, and model-weight licensing in scope.
