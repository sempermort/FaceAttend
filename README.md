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

## Milestone 2 — Employee registration & enrollment photo

- Registration now supports Employee No., Full name, Department, and Position.
- The roster shows enrollment status and an Enroll/Re-enroll action.
- Enrollment requests explicit confirmation and captures a still photo using the phone's front camera.
- Captured enrollment photos are uploaded to the private `face-enrollment` Storage bucket under a user-scoped folder; the database stores enrollment status and photo path metadata.
- This is photo enrollment only, not face recognition or liveness detection. Do not use this flow as an attendance decision until a vetted verification service, spoof-resistant liveness, policies, and alternative attendance method are implemented and tested.

### Apply the Milestone 2 SQL

Run the Milestone 2 additions at the end of `database/schema.sql` in Supabase SQL Editor. If the base schema was already applied, the ALTER TABLE and bucket setup additions can be run separately.


## Milestone 3 — Excel employee import

The People page now imports `.xlsx`/`.xls` workbooks using these exact headers: `Employee ID`, `First Name`, `Last Name`, `Department Name`, `Position Name`. Download the in-app template first. Rows missing Employee ID, First Name, or Last Name and duplicate IDs within the workbook are skipped and reported. Existing Employee IDs are upserted (updated); new IDs are inserted. Importing the roster does not overwrite face-enrollment fields.

Employees can be edited or permanently deleted from the People page. Deleting an employee also deletes their attendance history; the database migration configures this cascade.

Before using this feature against Supabase, run the latest `database/milestone-3-employee-import.sql`. If you ran an earlier version, run the updated script again to install the employee-delete policy, attendance cascade, private photo bucket, and storage policies. This migration adds `first_name`, `last_name`, `position`, and the face-enrollment metadata columns. SheetJS is loaded from jsDelivr, so the Excel import requires an internet connection. Store Employee IDs as text in Excel if leading zeros are significant.

**Biometric note:** the current enrollment screen captures a consented enrollment photograph. A photograph is not itself a face template. Actual face-template generation and matching must be performed by a vetted biometric verification service in a protected backend, with consent, access controls, retention/deletion rules, and a non-biometric attendance alternative.
