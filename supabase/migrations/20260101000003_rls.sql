-- Row Level Security on every table
alter table public.profiles enable row level security;
alter table public.properties enable row level security;
alter table public.rooms enable row level security;
alter table public.property_amenities enable row level security;
alter table public.media enable row level security;
alter table public.submission_reviews enable row level security;
alter table public.notifications enable row level security;
alter table public.property_revisions enable row level security;
alter table public.storage_cleanup_queue enable row level security;  -- no policies: service role only

-- profiles
create policy profiles_select_own on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_admin());
create policy profiles_update_own on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

-- properties
create policy properties_owner_select on public.properties for select to authenticated
  using (owner_id = auth.uid());
create policy properties_admin_select on public.properties for select to authenticated
  using (public.is_admin());
create policy properties_owner_insert on public.properties for insert to authenticated
  with check (owner_id = auth.uid() and status = 'draft');
create policy properties_owner_update on public.properties for update to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy properties_owner_delete on public.properties for delete to authenticated
  using (owner_id = auth.uid() and status in ('draft', 'in_progress'));

-- rooms
create policy rooms_owner_all on public.rooms for all to authenticated
  using (exists (select 1 from public.properties p where p.id = rooms.property_id and p.owner_id = auth.uid()))
  with check (exists (select 1 from public.properties p where p.id = rooms.property_id and p.owner_id = auth.uid()));
create policy rooms_admin_select on public.rooms for select to authenticated using (public.is_admin());

-- amenities
create policy amenities_owner_all on public.property_amenities for all to authenticated
  using (exists (select 1 from public.properties p where p.id = property_amenities.property_id and p.owner_id = auth.uid()))
  with check (exists (select 1 from public.properties p where p.id = property_amenities.property_id and p.owner_id = auth.uid()));
create policy amenities_admin_select on public.property_amenities for select to authenticated using (public.is_admin());

-- media
create policy media_owner_all on public.media for all to authenticated
  using (exists (select 1 from public.properties p where p.id = media.property_id and p.owner_id = auth.uid()))
  with check (exists (select 1 from public.properties p where p.id = media.property_id and p.owner_id = auth.uid()));
create policy media_admin_select on public.media for select to authenticated using (public.is_admin());

-- submission reviews: owner reads their own property's reviews; writes only via RPC
create policy reviews_owner_select on public.submission_reviews for select to authenticated
  using (exists (select 1 from public.properties p where p.id = submission_reviews.property_id and p.owner_id = auth.uid()));
create policy reviews_admin_select on public.submission_reviews for select to authenticated using (public.is_admin());

-- notifications: read + mark-read own; inserts only via security definer functions
create policy notifications_select_own on public.notifications for select to authenticated
  using (user_id = auth.uid());
create policy notifications_update_own on public.notifications for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- revisions: read-only
create policy revisions_owner_select on public.property_revisions for select to authenticated
  using (exists (select 1 from public.properties p where p.id = property_revisions.property_id and p.owner_id = auth.uid()));
create policy revisions_admin_select on public.property_revisions for select to authenticated using (public.is_admin());

-- table privileges: nothing for anon
revoke all on all tables in schema public from anon;
revoke all on public.storage_cleanup_queue from authenticated;
grant select, insert, update, delete on public.properties, public.rooms, public.property_amenities, public.media to authenticated;
grant select, update on public.profiles, public.notifications to authenticated;
grant select on public.submission_reviews, public.property_revisions, public.property_summary to authenticated;
