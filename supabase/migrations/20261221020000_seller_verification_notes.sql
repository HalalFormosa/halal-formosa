-- Seller verification is done by the team outside the app (phone / LINE, within 48 hours).
-- This table is the private record of it: when the team first contacted the applicant, and what was checked.
-- Admins only. The applicant can read their own application row, so these notes must NOT be columns on it.

create table if not exists public.merchant_application_notes (
  application_id uuid primary key references public.merchant_applications(id) on delete cascade,
  contacted_at   timestamptz,
  note           text check (note is null or char_length(note) <= 2000),
  updated_by     uuid default auth.uid(),
  updated_at     timestamptz not null default now()
);

alter table public.merchant_application_notes enable row level security;

drop policy if exists "Admins manage application notes" on public.merchant_application_notes;
create policy "Admins manage application notes" on public.merchant_application_notes
  for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

revoke all on public.merchant_application_notes from anon;
grant select, insert, update, delete on public.merchant_application_notes to authenticated;
-- Undo: drop table public.merchant_application_notes;
