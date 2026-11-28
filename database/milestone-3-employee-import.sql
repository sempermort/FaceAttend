-- Run once in Supabase SQL Editor after applying the previous schema.
-- Keep employee_number as the unique upsert key.
alter table public.people add column if not exists first_name text;
alter table public.people add column if not exists last_name text;
alter table public.people add column if not exists position text;
