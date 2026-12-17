-- Only for projects that ran the previous food-map.sql.
-- Preserve historical dates and all other fields. New entries need no visit date.
begin;
alter table public.food_map_places alter column visited drop not null;
create index if not exists food_map_places_owner_updated on public.food_map_places (user_id, updated desc, id);
commit;
