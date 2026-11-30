-- Logout revokes that exact session token (jti) server-side, so a copied cookie stops working immediately.
create table revoked_sessions (jti uuid primary key, expires_at timestamptz not null);
create index on revoked_sessions(expires_at);
