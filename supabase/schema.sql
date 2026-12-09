-- Skema Database PostgreSQL untuk Buku Kerja Guru PAUD
-- Kurikulum Merdeka (Fase Fondasi) & Pembelajaran Mendalam
-- Jalankan skrip ini pada Supabase SQL Editor di proyek Supabase Anda.

create extension if not exists "pgcrypto";

-- 1. Profil Guru & Satuan PAUD
create table if not exists public.teacher_profiles (
  id uuid primary key default gen_random_uuid(),
  owner_id text not null unique,
  email text not null default '',
  teacher_name text not null,
  school_name text not null,
  npsn text not null default '',
  headmaster_name text not null default '',
  class_group text not null default 'Kelompok B (5-6 Tahun)',
  active_semester text not null default 'Semester 1 (Ganjil)',
  academic_year text not null default '2026/2027',
  extended_data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.teacher_profiles add column if not exists extended_data jsonb not null default '{}'::jsonb;

-- 2. Data Anak Didik (Lengkap sesuai Buku Induk Peserta Didik)
create table if not exists public.students (
  id uuid primary key default gen_random_uuid(),
  owner_id text not null,
  full_name text not null,
  nickname text not null,
  gender text not null check (gender in ('L', 'P')),
  birth_date text not null default '',
  age_group text not null default '5-6 Tahun',
  parent_name text not null default '',
  special_notes text not null default '',
  photo_file_id text,
  is_active boolean not null default true,
  citizenship text not null default 'WNI',
  siblings_biological text not null default '',
  siblings_step text not null default '',
  siblings_adopted text not null default '',
  home_language text not null default '',
  weight_kg text not null default '',
  height_cm text not null default '',
  blood_type text not null default '',
  past_illnesses text not null default '',
  living_arrangement text not null default '',
  distance_to_school text not null default '',
  father_education text not null default '',
  mother_education text not null default '',
  guardian_name text not null default '',
  guardian_relation text not null default '',
  guardian_education text not null default '',
  guardian_job text not null default '',
  extended_data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

alter table public.students add column if not exists citizenship text not null default 'WNI';
alter table public.students add column if not exists siblings_biological text not null default '';
alter table public.students add column if not exists siblings_step text not null default '';
alter table public.students add column if not exists siblings_adopted text not null default '';
alter table public.students add column if not exists home_language text not null default '';
alter table public.students add column if not exists weight_kg text not null default '';
alter table public.students add column if not exists height_cm text not null default '';
alter table public.students add column if not exists blood_type text not null default '';
alter table public.students add column if not exists past_illnesses text not null default '';
alter table public.students add column if not exists living_arrangement text not null default '';
alter table public.students add column if not exists distance_to_school text not null default '';
alter table public.students add column if not exists father_education text not null default '';
alter table public.students add column if not exists mother_education text not null default '';
alter table public.students add column if not exists guardian_name text not null default '';
alter table public.students add column if not exists guardian_relation text not null default '';
alter table public.students add column if not exists guardian_education text not null default '';
alter table public.students add column if not exists guardian_job text not null default '';
alter table public.students add column if not exists extended_data jsonb not null default '{}'::jsonb;

create index if not exists idx_students_owner on public.students(owner_id);

-- 3. Absensi Harian
create table if not exists public.attendance_records (
  id uuid primary key default gen_random_uuid(),
  owner_id text not null,
  student_id uuid not null references public.students(id) on delete cascade,
  date text not null, -- YYYY-MM-DD
  status text not null check (status in ('hadir', 'izin', 'sakit', 'alpha')),
  arrival_note text not null default '',
  updated_at timestamptz not null default now(),
  unique(student_id, date)
);

create index if not exists idx_attendance_owner_date on public.attendance_records(owner_id, date);

-- 4. Modul Ajar / RPPH Berbasis Pembelajaran Mendalam
create table if not exists public.lesson_modules (
  id uuid primary key default gen_random_uuid(),
  owner_id text not null,
  title text not null,
  subtopic text not null default '',
  age_group text not null default '5-6 Tahun',
  week_label text not null default 'Pekan 1',
  date_range text not null default '',
  dpl_dimensions jsonb not null default '[]'::jsonb,
  cp_elements jsonb not null default '[]'::jsonb,
  learning_objectives jsonb not null default '[]'::jsonb,
  pedagogy_model text not null default 'Bermain Berbasis Proyek & Sentra',
  materials text not null default '',
  spark_questions text not null default '',
  opening_steps text not null default '',
  core_understand text not null default '',
  core_apply text not null default '',
  core_reflect text not null default '',
  closing_steps text not null default '',
  assessment_plan text not null default '',
  daily_plans jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.lesson_modules add column if not exists daily_plans jsonb not null default '[]'::jsonb;

create index if not exists idx_modules_owner on public.lesson_modules(owner_id);

-- 5. Asesmen Autentik (Anekdot, Ceklis, Hasil Karya, Foto Berseri)
create table if not exists public.assessments (
  id uuid primary key default gen_random_uuid(),
  owner_id text not null,
  student_id uuid not null references public.students(id) on delete cascade,
  module_id uuid references public.lesson_modules(id) on delete set null,
  semester text not null default 'Semester 1 (Ganjil)',
  observed_date text not null, -- YYYY-MM-DD
  instrument_type text not null check (instrument_type in ('anekdot', 'ceklis', 'hasil_karya', 'foto_berseri')),
  cp_element text not null,
  dpl_dimensions jsonb not null default '[]'::jsonb,
  title text not null,
  observation_notes text not null default '',
  child_quote text not null default '',
  checklist_status text not null default '',
  teacher_analysis text not null default '',
  attachment_file_ids jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_assessments_owner_student on public.assessments(owner_id, student_id);

-- 6. Rapor Narasi Semester
create table if not exists public.semester_reports (
  id uuid primary key default gen_random_uuid(),
  owner_id text not null,
  student_id uuid not null references public.students(id) on delete cascade,
  semester text not null,
  academic_year text not null,
  narrative_agama text not null default '',
  narrative_jati_diri text not null default '',
  narrative_literasi_steam text not null default '',
  reflection_parents text not null default '',
  status text not null default 'draf' check (status in ('draf', 'final')),
  extended_data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  unique(student_id, semester, academic_year)
);

alter table public.semester_reports add column if not exists extended_data jsonb not null default '{}'::jsonb;

create index if not exists idx_reports_owner_student on public.semester_reports(owner_id, student_id);

-- 7. Brankas Dokumentasi & Arsip Ekspor (Channel Privat Telegram / Lokal)
create table if not exists public.media_files (
  id uuid primary key default gen_random_uuid(),
  owner_id text not null,
  student_id uuid references public.students(id) on delete set null,
  module_id uuid references public.lesson_modules(id) on delete set null,
  assessment_id uuid references public.assessments(id) on delete set null,
  category text not null check (category in ('hasil_karya', 'foto_berseri', 'foto_anak', 'ekspor_modul', 'ekspor_rapor', 'dokumen_pembelajaran')),
  file_name text not null,
  mime_type text not null,
  file_size integer not null default 0,
  storage_provider text not null check (storage_provider in ('telegram', 'preview_local')),
  telegram_file_id text,
  telegram_message_id bigint,
  telegram_channel_id text,
  telegram_channel_label text,
  local_path text,
  caption text not null default '',
  created_at timestamptz not null default now()
);

alter table public.media_files add column if not exists telegram_channel_id text;
alter table public.media_files add column if not exists telegram_channel_label text;

create index if not exists idx_media_files_owner on public.media_files(owner_id);

-- Row-Level Security (RLS) untuk Supabase Auth
alter table public.teacher_profiles enable row level security;
alter table public.students enable row level security;
alter table public.attendance_records enable row level security;
alter table public.lesson_modules enable row level security;
alter table public.assessments enable row level security;
alter table public.semester_reports enable row level security;
alter table public.media_files enable row level security;

-- Kebijakan akses pemilik akun (auth.uid()::text = owner_id)
do $$
begin
  if not exists (select 1 from pg_policies where tablename = 'teacher_profiles' and policyname = 'Owner access teacher_profiles') then
    create policy "Owner access teacher_profiles" on public.teacher_profiles
      for all using (auth.uid()::text = owner_id) with check (auth.uid()::text = owner_id);
  end if;
  if not exists (select 1 from pg_policies where tablename = 'students' and policyname = 'Owner access students') then
    create policy "Owner access students" on public.students
      for all using (auth.uid()::text = owner_id) with check (auth.uid()::text = owner_id);
  end if;
  if not exists (select 1 from pg_policies where tablename = 'attendance_records' and policyname = 'Owner access attendance_records') then
    create policy "Owner access attendance_records" on public.attendance_records
      for all using (auth.uid()::text = owner_id) with check (auth.uid()::text = owner_id);
  end if;
  if not exists (select 1 from pg_policies where tablename = 'lesson_modules' and policyname = 'Owner access lesson_modules') then
    create policy "Owner access lesson_modules" on public.lesson_modules
      for all using (auth.uid()::text = owner_id) with check (auth.uid()::text = owner_id);
  end if;
  if not exists (select 1 from pg_policies where tablename = 'assessments' and policyname = 'Owner access assessments') then
    create policy "Owner access assessments" on public.assessments
      for all using (auth.uid()::text = owner_id) with check (auth.uid()::text = owner_id);
  end if;
  if not exists (select 1 from pg_policies where tablename = 'semester_reports' and policyname = 'Owner access semester_reports') then
    create policy "Owner access semester_reports" on public.semester_reports
      for all using (auth.uid()::text = owner_id) with check (auth.uid()::text = owner_id);
  end if;
  if not exists (select 1 from pg_policies where tablename = 'media_files' and policyname = 'Owner access media_files') then
    create policy "Owner access media_files" on public.media_files
      for all using (auth.uid()::text = owner_id) with check (auth.uid()::text = owner_id);
  end if;
end $$;

-- 8. Daftar Kegiatan Doa Harian, Hafalan & Sholat (dapat dikustomisasi guru)
create table if not exists public.worship_items (
  id uuid primary key default gen_random_uuid(),
  owner_id text not null,
  category text not null check (category in ('sholat', 'doa', 'hafalan')),
  title text not null,
  target_note text not null default '',
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

alter table public.worship_items drop constraint if exists worship_items_category_check;
alter table public.worship_items
  add constraint worship_items_category_check check (category in ('sholat', 'doa', 'hafalan'));

create index if not exists idx_worship_items_owner on public.worship_items(owner_id, sort_order);

-- 9. Jurnal Penilaian Doa, Hafalan & Sholat Anak Didik
create table if not exists public.worship_records (
  id uuid primary key default gen_random_uuid(),
  owner_id text not null,
  student_id uuid not null references public.students(id) on delete cascade,
  worship_item_id uuid not null references public.worship_items(id) on delete cascade,
  recorded_date text not null,
  semester text not null default 'Semester 1 (Ganjil)',
  achievement text not null check (achievement in ('BB', 'MB', 'BSH', 'BSB')),
  teacher_note text not null default '',
  updated_at timestamptz not null default now(),
  unique(student_id, worship_item_id, recorded_date)
);

create index if not exists idx_worship_records_owner_date on public.worship_records(owner_id, recorded_date);
create index if not exists idx_worship_records_student on public.worship_records(owner_id, student_id);

alter table public.worship_items enable row level security;
alter table public.worship_records enable row level security;

drop policy if exists "Owner access worship_items" on public.worship_items;
create policy "Owner access worship_items" on public.worship_items
  for all using (auth.uid()::text = owner_id) with check (auth.uid()::text = owner_id);

drop policy if exists "Owner access worship_records" on public.worship_records;
create policy "Owner access worship_records" on public.worship_records
  for all using (auth.uid()::text = owner_id) with check (auth.uid()::text = owner_id);

