-- Marketplace chat: each side can archive a chat (nothing is deleted), a chat archives itself when its
-- last order is completed, and people can send pictures kept in a private bucket.

alter table public.store_chat_conversations
  add column if not exists buyer_archived_at timestamptz,
  add column if not exists store_archived_at timestamptz;

-- Each side may only archive its own copy.
create or replace function public.guard_store_chat_archive()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user in ('anon', 'authenticated')
     and ((new.buyer_archived_at is distinct from old.buyer_archived_at and auth.uid() is distinct from old.buyer_id)
       or (new.store_archived_at is distinct from old.store_archived_at and auth.uid() is distinct from old.store_user_id)) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_guard_store_chat_archive on public.store_chat_conversations;
create trigger trg_guard_store_chat_archive
  before update on public.store_chat_conversations
  for each row execute function public.guard_store_chat_archive();

-- A new message brings an archived chat back for both sides.
create or replace function public.mp_unarchive_on_message()
returns trigger
language plpgsql security definer
set search_path = public
as $$
begin
  update public.store_chat_conversations
     set buyer_archived_at = null, store_archived_at = null
   where id = new.conversation_id and (buyer_archived_at is not null or store_archived_at is not null);
  return null;
end;
$$;

revoke all on function public.mp_unarchive_on_message() from public, anon, authenticated;

drop trigger if exists trg_mp_unarchive_on_message on public.store_chat_messages;
create trigger trg_mp_unarchive_on_message
  after insert on public.store_chat_messages
  for each row execute function public.mp_unarchive_on_message();

-- Deferred to the end of the transaction, so the "Order received" card is posted before the chat is archived.
create or replace function public.mp_archive_completed_chat()
returns trigger
language plpgsql security definer
set search_path = public
as $$
begin
  if new.conversation_id is not null and not exists (
       select 1 from public.store_orders o
        where o.conversation_id = new.conversation_id
          and o.status not in ('completed', 'cancelled', 'rejected')) then
    update public.store_chat_conversations
       set buyer_archived_at = now(), store_archived_at = now()
     where id = new.conversation_id;
  end if;
  return null;
end;
$$;

revoke all on function public.mp_archive_completed_chat() from public, anon, authenticated;

drop trigger if exists trg_mp_archive_completed_chat on public.store_orders;
create constraint trigger trg_mp_archive_completed_chat
  after update on public.store_orders
  deferrable initially deferred
  for each row
  when (new.status = 'completed' and old.status is distinct from 'completed')
  execute function public.mp_archive_completed_chat();

-- Pictures: private, JPEG only, 1 MB (the app shrinks them to about 200 KB before upload).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('chat-images', 'chat-images', false, 1048576, array['image/jpeg'])
on conflict (id) do nothing;

-- Each person can send at most 3 pictures in a chat, so a chat holds 6. They are counted in a function
-- because a policy on storage.objects can't read storage.objects itself. The app uses the same number.
create or replace function public.mp_chat_picture_count(p_folder text)
returns integer
language sql stable security definer
set search_path = ''
as $$
  select count(*)::int from storage.objects o
   where o.bucket_id = 'chat-images' and o.name like p_folder || '/%';
$$;

revoke all on function public.mp_chat_picture_count(text) from public, anon;
grant execute on function public.mp_chat_picture_count(text) to authenticated;

-- Path: <conversation id>/<sender id>/<file>. Only the two people in the chat (and admins) reach it.
drop policy if exists "chat_images_participants_read" on storage.objects;
create policy "chat_images_participants_read" on storage.objects
  for select to authenticated
  using (bucket_id = 'chat-images' and (
    exists (select 1 from public.store_chat_conversations c
             where c.id::text = (storage.foldername(name))[1]
               and auth.uid() in (c.buyer_id, c.store_user_id))
    or exists (select 1 from public.user_roles r where r.user_id = auth.uid() and r.role = 'admin')));

drop policy if exists "chat_images_participants_add" on storage.objects;
create policy "chat_images_participants_add" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'chat-images'
    and not public.mp_is_guest()
    and (storage.foldername(name))[2] = auth.uid()::text
    and public.mp_chat_picture_count((storage.foldername(name))[1] || '/' || auth.uid()::text) < 3
    and exists (select 1 from public.store_chat_conversations c
                 where c.id::text = (storage.foldername(name))[1]
                   and auth.uid() in (c.buyer_id, c.store_user_id)));

-- A message may only point at a picture its sender uploaded for that chat, never at an outside link.
drop policy if exists "people_send_text_only" on public.store_chat_messages;
create policy "people_send_text_only" on public.store_chat_messages
  as restrictive for insert to anon, authenticated
  with check (kind = 'text' and payload is null and order_id is null
    and (image_url is null or image_url like conversation_id::text || '/' || auth.uid()::text || '/%'));
