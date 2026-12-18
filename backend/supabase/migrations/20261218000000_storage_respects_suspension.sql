-- Supabase Storage is reached straight from the browser with the person's
-- own session, so the API's checks (requireAuth refuses suspended accounts,
-- requireAdmin refuses admins a CEO hasn't approved) never run there.
-- Until now:
--   * public.is_admin() said yes to any admin or ceo, including a suspended
--     one or an admin still waiting for a CEO's approval, so they could
--     replace or delete any venue's photos and the email images;
--   * the owner-folder policies only matched the folder to auth.uid(), so a
--     suspended owner could still replace or delete their venue's photos.
-- Suspending also bans the login in Supabase Auth (loginBlock.service.ts),
-- but an access token already handed out keeps working until it expires.
-- These policies close that gap.
--
-- Safe to run more than once.

create or replace function public.is_admin()
returns boolean as $$
  select exists (
    select 1 from public.users
    where id = auth.uid()
      and not suspended
      and (role = 'ceo' or (role = 'admin' and admin_approved_at is not null))
  );
$$ language sql security definer set search_path = public stable;

-- Security definer for the same reason as is_admin(): public.users has RLS
-- with no policy that lets the caller read their own row here.
create or replace function public.is_active_user()
returns boolean as $$
  select exists (select 1 from public.users where id = auth.uid() and not suspended);
$$ language sql security definer set search_path = public stable;

drop policy if exists "Owners can upload their own venue photos" on storage.objects;
drop policy if exists "Owners can update their own venue photos" on storage.objects;
drop policy if exists "Owners can delete their own venue photos" on storage.objects;

create policy "Owners can upload their own venue photos"
on storage.objects for insert
to authenticated
with check (
  bucket_id = 'venue-photos'
  and (storage.foldername(name))[1] = auth.uid()::text
  and public.is_active_user()
);

create policy "Owners can update their own venue photos"
on storage.objects for update
to authenticated
using (
  bucket_id = 'venue-photos'
  and (storage.foldername(name))[1] = auth.uid()::text
  and public.is_active_user()
);

create policy "Owners can delete their own venue photos"
on storage.objects for delete
to authenticated
using (
  bucket_id = 'venue-photos'
  and (storage.foldername(name))[1] = auth.uid()::text
  and public.is_active_user()
);
