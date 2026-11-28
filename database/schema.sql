-- FaceAttend starter schema. Apply through Supabase SQL Editor.
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  created_at timestamptz not null default now()
);
create table if not exists public.people (
  id uuid primary key default gen_random_uuid(),
  employee_number text not null unique,
  full_name text not null,
  department text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create table if not exists public.attendance (
  id uuid primary key default gen_random_uuid(),
  person_id uuid not null references public.people(id),
  recorded_by uuid references auth.users(id),
  attendance_date date not null default current_date,
  check_in timestamptz not null default now(),
  verification_method text not null default 'manual',
  created_at timestamptz not null default now(),
  unique(person_id, attendance_date)
);
-- Starter policies: signed-in workspace users may view and manage the roster and records.
-- Before production, replace these with organization-scoped policies and role restrictions.
alter table public.profiles enable row level security;
alter table public.people enable row level security;
alter table public.attendance enable row level security;
create policy "profile self read" on public.profiles for select to authenticated using (id=auth.uid());
create policy "profile self insert" on public.profiles for insert to authenticated with check (id=auth.uid());
create policy "authenticated roster read" on public.people for select to authenticated using (true);
create policy "authenticated roster insert" on public.people for insert to authenticated with check (true);
create policy "authenticated roster update" on public.people for update to authenticated using (true) with check (true);
create policy "authenticated attendance read" on public.attendance for select to authenticated using (true);
create policy "authenticated attendance insert" on public.attendance for insert to authenticated with check (recorded_by=auth.uid());
-- Photo storage and biometric data are intentionally not included in this starter schema.
