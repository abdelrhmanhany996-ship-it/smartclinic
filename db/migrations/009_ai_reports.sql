-- Daily cache of the monthly AI analysis (one per clinic, day and language) + indexes for the paginated filters
create table ai_reports (
  clinic_id uuid not null references clinics(id) on delete cascade,
  day date not null, lang text not null check (lang in ('ar','en')),
  text text not null, source text not null, period text not null,
  created_at timestamptz not null default now(),
  primary key (clinic_id, day, lang)
);
create index on patients(clinic_id, gender);
create index on audit_logs(clinic_id, entity, id desc);
