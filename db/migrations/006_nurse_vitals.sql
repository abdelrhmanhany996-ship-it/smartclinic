-- Nurse role + triage vital signs
alter table users drop constraint if exists users_role_check;
alter table users add constraint users_role_check check (role in ('super_admin','receptionist','doctor','nurse'));

create table vitals (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  appointment_id uuid not null references appointments(id) on delete cascade,
  patient_id uuid not null references patients(id) on delete cascade,
  recorded_by uuid references users(id) on delete set null,
  bp_sys int check (bp_sys between 50 and 260),
  bp_dia int check (bp_dia between 30 and 160),
  pulse int check (pulse between 20 and 250),
  temp_c numeric(3,1) check (temp_c between 30 and 45),
  spo2 int check (spo2 between 50 and 100),
  resp_rate int check (resp_rate between 5 and 70),
  weight_kg numeric(4,1) check (weight_kg between 1 and 400),
  height_cm int check (height_cm between 30 and 250),
  glucose int check (glucose between 20 and 800),
  complaint text,
  notes text,
  created_at timestamptz not null default now()
);
create index on vitals(appointment_id, created_at desc);
create index on vitals(patient_id, created_at desc);
alter table vitals enable row level security;
