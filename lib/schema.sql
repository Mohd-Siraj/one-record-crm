-- Clean records. IDs are random and never reused, so other systems can store them.
create table if not exists companies (
  id text primary key check (id like 'co\_%'),
  name text not null,
  domain text,
  owner text,
  opted_out boolean not null default false,
  -- False when no approved row supports this record any more. IDs are never deleted.
  active boolean not null default true,
  created_at timestamptz not null default now(),
  -- Set when this record is merged into another: old IDs keep resolving.
  merged_into text references companies(id),
  check (merged_into is distinct from id)
);
create table if not exists contacts (
  id text primary key check (id like 'ct\_%'),
  company_id text references companies(id),
  name text not null,
  email text,
  role text,
  owner text,
  consent text not null default 'unknown' check (consent in ('yes', 'no', 'unknown')),
  opted_out boolean not null default false,
  -- A possible duplicate opted out: do not contact until a person decides.
  on_hold boolean not null default false,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  merged_into text references contacts(id),
  check (merged_into is distinct from id),
  -- Someone who opted out can never also be marked as consenting.
  check (not (opted_out and consent = 'yes'))
);
create table if not exists company_aliases (
  company_id text not null references companies(id),
  alias text not null,
  primary key (company_id, alias)
);
create table if not exists imports (
  id text primary key,
  seq integer generated always as identity,
  status text not null default 'draft' check (status in ('draft', 'approved', 'discarded')),
  issues jsonb not null default '[]',
  skipped integer not null default 0,
  created_at timestamptz not null default now(),
  approved_at timestamptz,
  approved_by text,
  -- The human check, enforced by the database and not only by the screen.
  check (status <> 'approved' or (approved_by is not null and approved_at is not null))
);
-- Original rows exactly as uploaded, so any clean record can be traced back.
create table if not exists source_rows (
  record_id text primary key,
  import_id text not null references imports(id),
  position integer not null,
  -- The parsed row, including the untouched original under "raw".
  record jsonb not null,
  company_id text references companies(id),
  contact_id text references contacts(id),
  -- The ID this row was first given. Kept so undoing a merge brings the old ID back.
  home_company_id text references companies(id),
  home_contact_id text references contacts(id)
);
-- Only one import can be open at a time.
create unique index if not exists one_draft on imports ((status)) where status = 'draft';
create table if not exists match_decisions (
  import_id text not null references imports(id),
  kind text not null check (kind in ('company', 'contact')),
  record_a text not null references source_rows(record_id),
  record_b text not null references source_rows(record_id),
  verdict text not null check (verdict in ('same', 'different')),
  decided_by text not null,
  decided_at timestamptz not null default now(),
  primary key (kind, record_a, record_b)
);
