-- Run once in Supabase SQL Editor after applying the previous schema.
-- Keep employee_number as the unique upsert key.
alter table public.people add column if not exists first_name text;
alter table public.people add column if not exists last_name text;
alter table public.people add column if not exists position text;
alter table public.people add column if not exists face_enrolled boolean not null default false;
alter table public.people add column if not exists face_enrolled_at timestamptz;
alter table public.people add column if not exists face_enrollment_path text;

alter table public.people drop column if exists full_name;
