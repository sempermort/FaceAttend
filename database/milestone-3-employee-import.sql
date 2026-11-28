-- Run once in Supabase SQL Editor after applying the previous schema.
-- Keep employee_number as the unique upsert key.
alter table public.people add column if not exists first_name text;
alter table public.people add column if not exists last_name text;
alter table public.people add column if not exists position text;
alter table public.people add column if not exists face_enrolled boolean not null default false;
alter table public.people add column if not exists face_enrolled_at timestamptz;
alter table public.people add column if not exists face_enrollment_path text;

alter table public.people drop column if exists full_name;

alter table public.attendance
  drop constraint if exists attendance_person_id_fkey,
  add constraint attendance_person_id_fkey
  foreign key (person_id) references public.people(id) on delete cascade;

drop policy if exists "authenticated roster delete" on public.people;
create policy "authenticated roster delete" on public.people
  for delete to authenticated using (true);

insert into storage.buckets (id, name, public)
values ('face-enrollment', 'face-enrollment', false)
on conflict (id) do update set public = false;

drop policy if exists "face enrollment owner upload" on storage.objects;
create policy "face enrollment owner upload" on storage.objects
  for insert to authenticated with check (
    bucket_id = 'face-enrollment'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "face enrollment owner read" on storage.objects;
create policy "face enrollment owner read" on storage.objects
  for select to authenticated using (
    bucket_id = 'face-enrollment'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "face enrollment owner delete" on storage.objects;
create policy "face enrollment owner delete" on storage.objects
  for delete to authenticated using (
    bucket_id = 'face-enrollment'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
