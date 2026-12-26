-- New products and places always start unpublished, whoever submits them. Publishing is the review step (an UPDATE).
-- Until now admins were exempt (20261006214000). The triggers on products and locations stay as they are.
create or replace function public.guard_approved_on_insert()
returns trigger
language plpgsql
as $$
begin
  if current_user in ('authenticated', 'anon') then
    new.approved := false;
    new.approved_by := null;
    new.approved_at := null;
  end if;
  return new;
end;
$$;
