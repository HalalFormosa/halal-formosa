-- The seller application form sends the applicant's LINE ID (optional), and the admin review page
-- shows it, but the column was never created. Every application failed with
-- "Could not find the 'line_id' column of 'merchant_applications' in the schema cache".
-- The existing row rules already cover it: only the applicant and admins can read it.
alter table public.merchant_applications
  add column if not exists line_id text;

comment on column public.merchant_applications.line_id is
  'Optional LINE ID the applicant gave so admins can contact them.';

notify pgrst, 'reload schema';
