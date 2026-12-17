-- Run once in the existing project. Does not change Blog Desk or Auth settings.
begin;
create table if not exists public.food_map_places (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 80),
  review text not null check (char_length(trim(review)) between 1 and 180),
  address text not null default '' check (char_length(address)<=180),
  category text not null check (category in ('한식','일식','중식','양식','카페·디저트','술집','그 외')),
  visited date check (visited between '1900-01-01' and '9999-12-31'),
  latitude double precision not null check (latitude between -85 and 85),
  longitude double precision not null check (longitude between -180 and 180),
  photos text[] not null check (cardinality(photos) between 1 and 4 and array_position(photos, null) is null),
  updated timestamptz not null default now(),
  version uuid not null default gen_random_uuid()
);
-- Existing dates are intentionally retained, but new records don't require one.
alter table public.food_map_places alter column visited drop not null;
create index if not exists food_map_places_owner_updated on public.food_map_places (user_id, updated desc, id);
alter table public.food_map_places enable row level security;
revoke all on public.food_map_places from public, anon, authenticated;
grant select, insert, update, delete on public.food_map_places to authenticated;
drop policy if exists food_map_places_own on public.food_map_places;
create policy food_map_places_own on public.food_map_places for all to authenticated
  using ((select auth.uid())=user_id) with check ((select auth.uid())=user_id);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('mandeok-food-map','mandeok-food-map',false,1100000,array['image/jpeg'])
on conflict(id) do update set public=false,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;
drop policy if exists food_map_photo_owner_read on storage.objects;
drop policy if exists food_map_photo_owner_insert on storage.objects;
drop policy if exists food_map_photo_owner_delete on storage.objects;
create policy food_map_photo_owner_read on storage.objects for select to authenticated
  using (bucket_id='mandeok-food-map' and (storage.foldername(name))[1]=(select auth.uid())::text);
create policy food_map_photo_owner_insert on storage.objects for insert to authenticated
  with check (bucket_id='mandeok-food-map' and (storage.foldername(name))[1]=(select auth.uid())::text);
create policy food_map_photo_owner_delete on storage.objects for delete to authenticated
  using (bucket_id='mandeok-food-map' and (storage.foldername(name))[1]=(select auth.uid())::text);
-- Restrictive guard: a broad policy already present on storage.objects must not
-- make this private bucket readable/writable by another account. Other buckets are unaffected.
drop policy if exists food_map_photo_private_guard on storage.objects;
create policy food_map_photo_private_guard on storage.objects as restrictive for all to anon, authenticated
  using (bucket_id<>'mandeok-food-map' or (storage.foldername(name))[1]=(select auth.uid())::text)
  with check (bucket_id<>'mandeok-food-map' or (storage.foldername(name))[1]=(select auth.uid())::text);
commit;
