-- In the line below, replace the placeholder with your existing Supabase Auth
-- login email (Authentication > Users). Then run the full file, once.
-- This publishes this account's saved gastronomy records + attached photos.
-- It does not change Blog Desk tables, authentication settings, or passwords.
begin;
create table if not exists public.food_map_editors (
  user_id uuid primary key references auth.users(id) on delete cascade
);
alter table public.food_map_editors enable row level security;
revoke all on public.food_map_editors from public, anon, authenticated;
do $$
declare
  editor_email text := '여기에_기존_Supabase_로그인_이메일';
  editor_uid uuid;
begin
  select id into strict editor_uid from auth.users where lower(email)=lower(trim(editor_email));
  insert into public.food_map_editors(user_id) values (editor_uid) on conflict do nothing;
exception
  when no_data_found then raise exception '기존 로그인 이메일을 editor_email에 정확히 입력해 주세요.';
  when too_many_rows then raise exception '이메일이 중복돼요. Authentication > Users에서 계정을 확인해 주세요.';
end $$;

-- Old records retain their dates, but this layout no longer asks for one.
alter table public.food_map_places alter column visited drop not null;
create index if not exists food_map_places_owner_updated on public.food_map_places(user_id,updated desc,id);
create index if not exists food_map_places_photos_gin on public.food_map_places using gin(photos);

create or replace function public.is_food_map_editor()
returns boolean language sql stable security definer set search_path=''
as $$ select exists(select 1 from public.food_map_editors as e where e.user_id=auth.uid()) $$;
revoke all on function public.is_food_map_editor() from public, anon, authenticated;
grant execute on function public.is_food_map_editor() to anon, authenticated;

create or replace function public.read_food_map()
returns table (id uuid,name text,review text,address text,category text,latitude double precision,longitude double precision,photos text[],updated timestamptz)
language sql stable security definer set search_path=''
as $$
  select p.id,p.name,p.review,p.address,p.category,p.latitude,p.longitude,p.photos,p.updated
  from public.food_map_places as p
  join public.food_map_editors as e on e.user_id=p.user_id
$$;
revoke all on function public.read_food_map() from public, anon, authenticated;
grant execute on function public.read_food_map() to anon, authenticated;

-- The table itself stays private; anonymous visitors only receive the projection above.
drop policy if exists food_map_places_own on public.food_map_places;
drop policy if exists food_map_places_editor_own on public.food_map_places;
drop policy if exists food_map_places_editor_guard on public.food_map_places;
create policy food_map_places_editor_own on public.food_map_places for all to authenticated
  using ((select auth.uid())=user_id and (select public.is_food_map_editor()))
  with check ((select auth.uid())=user_id and (select public.is_food_map_editor()));
create policy food_map_places_editor_guard on public.food_map_places as restrictive for all to anon, authenticated
  using ((select auth.uid())=user_id and (select public.is_food_map_editor()))
  with check ((select auth.uid())=user_id and (select public.is_food_map_editor()));

create or replace function public.is_food_map_public_photo(p_path text)
returns boolean language sql stable security definer set search_path=''
as $$
  select exists (
    select 1 from public.food_map_places p
    join public.food_map_editors e on e.user_id=p.user_id
    where p.photos @> array[p_path]::text[]
      and split_part(p_path,'/',1)=p.user_id::text
      and split_part(p_path,'/',2)=p.id::text
  )
$$;
revoke all on function public.is_food_map_public_photo(text) from public, anon, authenticated;
grant execute on function public.is_food_map_public_photo(text) to anon, authenticated;

-- The bucket is not public: anonymous read only for photos linked to a visible record.
-- Staging and unlinked files stay private, and future revised permissions don't affect other buckets.
drop policy if exists food_map_photo_owner_read on storage.objects;
drop policy if exists food_map_photo_owner_insert on storage.objects;
drop policy if exists food_map_photo_owner_delete on storage.objects;
drop policy if exists food_map_photo_private_guard on storage.objects;
drop policy if exists food_map_photo_read on storage.objects;
drop policy if exists food_map_photo_insert on storage.objects;
drop policy if exists food_map_photo_delete on storage.objects;
drop policy if exists food_map_photo_read_guard on storage.objects;
drop policy if exists food_map_photo_insert_guard on storage.objects;
drop policy if exists food_map_photo_delete_guard on storage.objects;
drop policy if exists food_map_photo_update_guard on storage.objects;
create policy food_map_photo_read on storage.objects for select to anon, authenticated
  using (bucket_id='mandeok-food-map' and (
    ((storage.foldername(name))[1]=(select auth.uid())::text and (select public.is_food_map_editor()))
    or public.is_food_map_public_photo(name)
  ));
create policy food_map_photo_read_guard on storage.objects as restrictive for select to anon, authenticated
  using (bucket_id<>'mandeok-food-map' or (
    ((storage.foldername(name))[1]=(select auth.uid())::text and (select public.is_food_map_editor()))
    or public.is_food_map_public_photo(name)
  ));
create policy food_map_photo_insert on storage.objects for insert to authenticated
  with check (bucket_id='mandeok-food-map' and (storage.foldername(name))[1]=(select auth.uid())::text and (select public.is_food_map_editor()));
create policy food_map_photo_insert_guard on storage.objects as restrictive for insert to anon, authenticated
  with check (bucket_id<>'mandeok-food-map' or ((storage.foldername(name))[1]=(select auth.uid())::text and (select public.is_food_map_editor())));
create policy food_map_photo_delete on storage.objects for delete to authenticated
  using (bucket_id='mandeok-food-map' and (storage.foldername(name))[1]=(select auth.uid())::text and (select public.is_food_map_editor()));
create policy food_map_photo_delete_guard on storage.objects as restrictive for delete to anon, authenticated
  using (bucket_id<>'mandeok-food-map' or ((storage.foldername(name))[1]=(select auth.uid())::text and (select public.is_food_map_editor())));
create policy food_map_photo_update_guard on storage.objects as restrictive for update to anon, authenticated
  using (bucket_id<>'mandeok-food-map') with check (bucket_id<>'mandeok-food-map');
commit;
