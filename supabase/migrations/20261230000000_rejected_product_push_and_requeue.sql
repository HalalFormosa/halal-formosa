-- Two gaps found on 2026-12-30: none of 21 rejected and archived products ever came back with new photos.
-- 1. A rejection only made an in-app notice, which most submitters never opened. It now becomes a phone push.
-- 2. The app clears is_rejected when a submitter sends the product again, but an archived one stayed archived,
--    so it never returned to the review queue.
-- Deploy the updated send-order-push function BEFORE applying this migration.

drop trigger if exists trg_push_order_notification on public.notifications;
create trigger trg_push_order_notification
  after insert on public.notifications
  for each row
  when (new.type like 'store\_%' or new.type = 'product_rejected')
  execute function public.mp_push_order_notification();

create or replace function public.requeue_resubmitted_product()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.is_archived := false;
  return new;
end;
$$;

revoke all on function public.requeue_resubmitted_product() from public, anon, authenticated;

-- Only the submitter's own resubmission: an admin clearing a rejection keeps the product where they put it.
drop trigger if exists trg_requeue_resubmitted_product on public.products;
create trigger trg_requeue_resubmitted_product
  before update on public.products
  for each row
  when (old.is_archived and old.is_rejected and new.is_rejected is not true and new.approved is not true
        and new.added_by = auth.uid())
  execute function public.requeue_resubmitted_product();
