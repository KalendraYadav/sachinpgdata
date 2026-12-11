-- Helper functions, triggers and RPCs

-- is_admin(): SECURITY DEFINER so it can be used inside RLS policies without recursion
create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin');
$$;
revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to authenticated;

-- updated_at ----------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;

create trigger profiles_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();
create trigger rooms_updated_at before update on public.rooms
  for each row execute function public.set_updated_at();
create trigger amenities_updated_at before update on public.property_amenities
  for each row execute function public.set_updated_at();

-- profiles: auto-create on auth signup. Role is ALWAYS 'owner' here -------
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, full_name, phone, role)
  values (new.id, new.email,
          coalesce(new.raw_user_meta_data ->> 'full_name', ''),
          coalesce(new.raw_user_meta_data ->> 'phone', ''),
          'owner')
  on conflict (id) do nothing;
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- profiles: nobody can change a role through the API (only SQL / service role)
create or replace function public.guard_profile_role()
returns trigger language plpgsql as $$
begin
  if new.role is distinct from old.role and auth.uid() is not null then
    raise exception 'Role cannot be changed through the application';
  end if;
  if new.id is distinct from old.id then
    raise exception 'Profile id is immutable';
  end if;
  return new;
end $$;
create trigger profiles_guard_role before update on public.profiles
  for each row execute function public.guard_profile_role();

-- properties: version bump, updated_at, and status guard ---------------
create or replace function public.properties_before_update()
returns trigger language plpgsql as $$
declare v_rpc boolean := coalesce(current_setting('app.status_rpc', true), '') = '1';
begin
  new.updated_at = now();
  new.version = old.version + 1;

  if auth.uid() is not null and not v_rpc and not public.is_admin() then
    if new.owner_id is distinct from old.owner_id then
      raise exception 'Property owner cannot be changed';
    end if;
    if (new.submitted_at, new.approved_at, new.review_feedback)
       is distinct from (old.submitted_at, old.approved_at, old.review_feedback) then
      raise exception 'Review fields are managed by the system';
    end if;
    if new.status is distinct from old.status then
      -- owners may only toggle between draft and in_progress directly
      if not (old.status in ('draft', 'in_progress') and new.status in ('draft', 'in_progress')) then
        raise exception 'Status change not permitted; use submit or review actions';
      end if;
    end if;
  end if;
  return new;
end $$;
create trigger properties_before_update before update on public.properties
  for each row execute function public.properties_before_update();

-- media: validate path + object existence, auto order & primary --------
create or replace function public.media_before_insert()
returns trigger language plpgsql security definer set search_path = public, storage as $$
declare v_owner uuid; v_prefix text;
begin
  select owner_id into v_owner from public.properties where id = new.property_id;
  if v_owner is null then raise exception 'Unknown property'; end if;

  if new.room_id is not null then
    v_prefix := v_owner::text || '/' || new.property_id::text || '/rooms/' || new.room_id::text || '/';
  else
    v_prefix := v_owner::text || '/' || new.property_id::text || '/amenities/' || new.amenity_id::text || '/';
  end if;

  if left(new.storage_path, length(v_prefix)) <> v_prefix then
    raise exception 'Storage path does not match property/room/amenity';
  end if;

  -- metadata may only be stored AFTER storage confirmed the object exists
  if not exists (select 1 from storage.objects o
                 where o.bucket_id = 'pg-owner-uploads' and o.name = new.storage_path) then
    raise exception 'Uploaded file not found in storage';
  end if;

  select coalesce(max(display_order) + 1, 0) into new.display_order
    from public.media
   where (new.room_id is not null and room_id = new.room_id)
      or (new.amenity_id is not null and amenity_id = new.amenity_id);

  new.is_primary := not exists (
    select 1 from public.media
     where (new.room_id is not null and room_id = new.room_id)
        or (new.amenity_id is not null and amenity_id = new.amenity_id));
  return new;
end $$;
create trigger media_before_insert before insert on public.media
  for each row execute function public.media_before_insert();

-- media: path is immutable once stored
create or replace function public.media_guard_update()
returns trigger language plpgsql as $$
begin
  if (new.storage_path, new.property_id, new.room_id, new.amenity_id)
     is distinct from (old.storage_path, old.property_id, old.room_id, old.amenity_id) then
    raise exception 'Media location is immutable';
  end if;
  return new;
end $$;
create trigger media_guard_update before update on public.media
  for each row execute function public.media_guard_update();

-- media: after delete -> queue the file for removal, promote a new primary
create or replace function public.media_after_delete()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.storage_cleanup_queue (storage_path, reason)
  values (old.storage_path, 'media row deleted') on conflict do nothing;

  if old.is_primary then
    update public.media set is_primary = true
     where id = (select id from public.media
                  where (old.room_id is not null and room_id = old.room_id)
                     or (old.amenity_id is not null and amenity_id = old.amenity_id)
                  order by display_order, created_at limit 1);
  end if;
  return old;
end $$;
create trigger media_after_delete after delete on public.media
  for each row execute function public.media_after_delete();

-- RPC: atomic primary image -------------------------------------------
create or replace function public.set_primary_media(p_media_id uuid)
returns void language plpgsql security invoker set search_path = public as $$
declare m public.media;
begin
  select * into m from public.media where id = p_media_id;   -- RLS applies
  if not found then raise exception 'Photo not found'; end if;
  update public.media set is_primary = false
   where is_primary and ((m.room_id is not null and room_id = m.room_id)
                      or (m.amenity_id is not null and amenity_id = m.amenity_id));
  update public.media set is_primary = true where id = p_media_id;
end $$;

-- RPC: reorder (array order = new display order) -----------------------
create or replace function public.reorder_media(p_ids uuid[])
returns void language sql security invoker set search_path = public as $$
  update public.media m set display_order = t.ord
    from unnest(p_ids) with ordinality as t(id, ord)
   where m.id = t.id;
$$;

-- RPC: submit property (owner) -----------------------------------------
create or replace function public.submit_property(p_property_id uuid)
returns public.property_status language plpgsql security definer set search_path = public as $$
declare p public.properties; v_rooms int; v_missing text[] := '{}'; v_admin record;
begin
  select * into p from public.properties where id = p_property_id;
  if not found or p.owner_id is distinct from auth.uid() then
    raise exception 'Property not found';
  end if;
  if p.status not in ('draft', 'in_progress', 'changes_requested') then
    raise exception 'This property has already been submitted';
  end if;

  if btrim(p.property_name) = '' then v_missing := array_append(v_missing, 'property name'); end if;
  if btrim(p.address) = '' then v_missing := array_append(v_missing, 'address'); end if;
  if btrim(p.city) = '' then v_missing := array_append(v_missing, 'city'); end if;
  if btrim(p.state) = '' then v_missing := array_append(v_missing, 'state'); end if;
  if p.pincode = '' then v_missing := array_append(v_missing, 'PIN code'); end if;
  if btrim(p.description) = '' then v_missing := array_append(v_missing, 'description'); end if;
  if btrim(p.contact_name) = '' then v_missing := array_append(v_missing, 'contact name'); end if;
  if btrim(p.contact_phone) = '' then v_missing := array_append(v_missing, 'contact number'); end if;
  select count(*) into v_rooms from public.rooms where property_id = p.id and is_active;
  if v_rooms = 0 then v_missing := array_append(v_missing, 'at least one room'); end if;
  if array_length(v_missing, 1) > 0 then
    raise exception 'Missing required information: %', array_to_string(v_missing, ', ');
  end if;

  perform set_config('app.status_rpc', '1', true);
  update public.properties set status = 'submitted', submitted_at = now() where id = p.id;

  insert into public.property_revisions (property_id, changed_by, event, detail)
  values (p.id, auth.uid(), 'submitted', jsonb_build_object('from', p.status));
  insert into public.notifications (user_id, property_id, kind, message)
  values (p.owner_id, p.id, 'submitted', p.property_name || ' was submitted for review.');
  for v_admin in select id from public.profiles where role = 'admin' loop
    insert into public.notifications (user_id, property_id, kind, message)
    values (v_admin.id, p.id, 'submitted', p.property_name || ' is ready for review.');
  end loop;
  return 'submitted';
end $$;
revoke all on function public.submit_property(uuid) from public;
grant execute on function public.submit_property(uuid) to authenticated;

-- RPC: admin review actions ---------------------------------------------
create or replace function public.admin_review_property(p_property_id uuid, p_action text, p_feedback text default null)
returns public.property_status language plpgsql security definer set search_path = public as $$
declare p public.properties; v_new public.property_status; v_msg text;
begin
  if not public.is_admin() then raise exception 'Not authorised'; end if;
  select * into p from public.properties where id = p_property_id;
  if not found then raise exception 'Property not found'; end if;

  if p_action = 'start_review' then
    if p.status <> 'submitted' then raise exception 'Only submitted properties can be reviewed'; end if;
    v_new := 'under_review'; v_msg := p.property_name || ' is now under review.';
  elsif p_action = 'request_changes' then
    if p.status not in ('submitted', 'under_review') then raise exception 'Property is not awaiting review'; end if;
    if p_feedback is null or btrim(p_feedback) = '' then raise exception 'Correction instructions are required'; end if;
    v_new := 'changes_requested'; v_msg := 'Changes requested for ' || p.property_name || '.';
  elsif p_action = 'approve' then
    if p.status not in ('submitted', 'under_review') then raise exception 'Property is not awaiting review'; end if;
    v_new := 'approved'; v_msg := p.property_name || ' was approved.';
  elsif p_action = 'reject' then
    if p.status not in ('submitted', 'under_review') then raise exception 'Property is not awaiting review'; end if;
    if p_feedback is null or btrim(p_feedback) = '' then raise exception 'A rejection reason is required'; end if;
    v_new := 'rejected'; v_msg := p.property_name || ' was rejected.';
  else
    raise exception 'Unknown action';
  end if;

  perform set_config('app.status_rpc', '1', true);
  update public.properties
     set status = v_new,
         review_feedback = case when p_action in ('request_changes', 'reject') then btrim(p_feedback)
                                when p_action = 'approve' then null else review_feedback end,
         approved_at = case when v_new = 'approved' then now() else null end
   where id = p.id;

  insert into public.submission_reviews (property_id, admin_id, status, feedback)
  values (p.id, auth.uid(), v_new, nullif(btrim(coalesce(p_feedback, '')), ''));
  insert into public.property_revisions (property_id, changed_by, event, detail)
  values (p.id, auth.uid(), 'review_' || p_action, jsonb_build_object('from', p.status, 'to', v_new));
  insert into public.notifications (user_id, property_id, kind, message)
  values (p.owner_id, p.id, v_new::text, v_msg);
  return v_new;
end $$;
revoke all on function public.admin_review_property(uuid, text, text) from public;
grant execute on function public.admin_review_property(uuid, text, text) to authenticated;

-- summary view (security_invoker => RLS of the caller applies) ---------
create or replace view public.property_summary with (security_invoker = true) as
select p.*,
  (select count(*) from public.rooms r where r.property_id = p.id and r.is_active) as room_count,
  (select count(*) from public.media m where m.property_id = p.id) as photo_count,
  (select count(*) from public.property_amenities a where a.property_id = p.id) as amenity_count,
  greatest(p.updated_at,
    coalesce((select max(updated_at) from public.rooms r where r.property_id = p.id), p.updated_at),
    coalesce((select max(updated_at) from public.property_amenities a where a.property_id = p.id), p.updated_at),
    coalesce((select max(created_at) from public.media m where m.property_id = p.id), p.updated_at)
  ) as last_updated_at
from public.properties p;
