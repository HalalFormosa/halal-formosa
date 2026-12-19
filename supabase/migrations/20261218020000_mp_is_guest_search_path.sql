-- Security advisor (2026-12-18): mp_is_guest() had a mutable search_path. It only reads auth.jwt(),
-- so pin the path. No behaviour change.
alter function public.mp_is_guest() set search_path = '';
