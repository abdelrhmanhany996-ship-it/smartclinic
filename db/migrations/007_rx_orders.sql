-- Lab tests / imaging requested on a prescription: [{ kind: 'lab' | 'imaging', name, notes? }]
alter table prescriptions add column orders jsonb not null default '[]'::jsonb;
