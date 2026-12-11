-- RLS / integrity tests. Runs as superuser, impersonating users via role + jwt sub.
create function public.t_login(u uuid) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', u::text, true); execute 'set local role authenticated'; end $$;
create function public.t_logout() returns void language plpgsql as $$
begin execute 'reset role'; perform set_config('request.jwt.claim.sub', '', true); end $$;
create function public.t_fail(label text, q text) returns void language plpgsql as $$
begin
  begin execute q; exception when others then raise notice 'PASS (blocked): %  [%]', label, left(sqlerrm, 70); return; end;
  raise exception 'FAIL (should have been blocked): %', label;
end $$;
create function public.t_count(label text, q text, expected bigint) returns void language plpgsql as $$
declare n bigint;
begin execute 'select count(*) from (' || q || ') x' into n;
  if n <> expected then raise exception 'FAIL: % expected % got %', label, expected, n; end if;
  raise notice 'PASS: % (=%)', label, n; end $$;

-- fixtures ---------------------------------------------------------------
do $$
declare a uuid := gen_random_uuid(); b uuid := gen_random_uuid(); adm uuid := gen_random_uuid();
begin
  insert into auth.users (id, email) values (a, 'a@x.com'), (b, 'b@x.com'), (adm, 'admin@x.com');
  update public.profiles set role = 'admin' where id = adm;  -- setup path (no jwt) is allowed
  perform set_config('t.a', a::text, false); perform set_config('t.b', b::text, false); perform set_config('t.adm', adm::text, false);
  if (select count(*) from public.profiles) <> 3 then raise exception 'profiles not auto-created'; end if;
  raise notice 'PASS: profiles auto-created; admin promoted via setup path';
end $$;

-- owners create their own data ---------------------------------------------
do $$
declare a uuid := current_setting('t.a')::uuid; b uuid := current_setting('t.b')::uuid;
        pa uuid; pb uuid; ra uuid; rb uuid; aa uuid;
begin
  perform t_login(a);
  insert into properties (owner_id, property_name) values (a, 'PG One') returning id into pa;
  insert into rooms (property_id, room_number, room_type, monthly_rent) values (pa, '101', 'Double', 7500) returning id into ra;
  insert into property_amenities (property_id, amenity_name, category) values (pa, 'Washing machine', 'appliances') returning id into aa;
  perform t_logout();
  perform t_login(b);
  insert into properties (owner_id, property_name) values (b, 'PG Two') returning id into pb;
  insert into rooms (property_id, room_number, room_type, monthly_rent) values (pb, '101', 'Single', 9000) returning id into rb;  -- same number, other PG: OK
  perform t_logout();
  perform set_config('t.pa', pa::text, false); perform set_config('t.pb', pb::text, false);
  perform set_config('t.ra', ra::text, false); perform set_config('t.rb', rb::text, false); perform set_config('t.aa', aa::text, false);
  raise notice 'PASS: same room number allowed in different PGs';
end $$;

-- table isolation -------------------------------------------------------------
do $$
declare a uuid := current_setting('t.a')::uuid; pa text := current_setting('t.pa'); pb text := current_setting('t.pb');
        rb text := current_setting('t.rb');
begin
  perform t_login(a);
  perform t_count('A sees only own properties', 'select 1 from properties', 1);
  perform t_count('A cannot read B property by id', format('select 1 from properties where id=%L', pb), 0);
  perform t_count('A cannot read B rooms', 'select 1 from rooms where room_number=''101'' and property_id=' || quote_literal(pb), 0);
  perform t_fail('A inserts room into B property', format('insert into rooms (property_id, room_number, room_type, monthly_rent) values (%L,''102'',''x'',1)', pb));
  perform t_fail('A inserts amenity into B property', format('insert into property_amenities (property_id, amenity_name) values (%L,''Wifi'')', pb));
  perform t_fail('A creates property for B', format('insert into properties (owner_id, property_name) values (%L,''x'')', current_setting('t.b')));
  perform t_logout();
  perform t_login(a);
  -- UPDATE/DELETE on another owner's rows silently affect 0 rows; verify data unchanged
  update properties set property_name = 'HACKED' where id = pb::uuid;
  delete from rooms where id = rb::uuid;
  perform t_logout();
  if (select property_name from properties where id = pb::uuid) <> 'PG Two' then raise exception 'FAIL: B property modified by A'; end if;
  if not exists (select 1 from rooms where id = rb::uuid) then raise exception 'FAIL: B room deleted by A'; end if;
  raise notice 'PASS: A cannot update/delete B rows';
end $$;

-- constraints --------------------------------------------------------------------
do $$
declare a uuid := current_setting('t.a')::uuid; pa text := current_setting('t.pa');
begin
  perform t_login(a);
  perform t_fail('duplicate room number in same PG', format('insert into rooms (property_id, room_number, room_type, monthly_rent) values (%L,''101'',''Single'',5000)', pa));
  perform t_fail('negative rent', format('insert into rooms (property_id, room_number, room_type, monthly_rent) values (%L,''102'',''Single'',-1)', pa));
  perform t_fail('non-INR currency', format('insert into rooms (property_id, room_number, room_type, monthly_rent, currency) values (%L,''103'',''Single'',1,''USD'')', pa));
  perform t_logout();
end $$;

-- storage policies ------------------------------------------------------------------
do $$
declare a uuid := current_setting('t.a')::uuid; b uuid := current_setting('t.b')::uuid; adm uuid := current_setting('t.adm')::uuid;
        pa text := current_setting('t.pa'); pb text := current_setting('t.pb');
        ra text := current_setting('t.ra'); rb text := current_setting('t.rb'); aa text := current_setting('t.aa');
begin
  perform t_login(a);
  execute format('insert into storage.objects (bucket_id,name) values (''pg-owner-uploads'', %L)', a||'/'||pa||'/rooms/'||ra||'/one.jpg');
  execute format('insert into storage.objects (bucket_id,name) values (''pg-owner-uploads'', %L)', a||'/'||pa||'/rooms/'||ra||'/two.jpg');
  execute format('insert into storage.objects (bucket_id,name) values (''pg-owner-uploads'', %L)', a||'/'||pa||'/amenities/'||aa||'/wm.jpg');
  raise notice 'PASS: A uploads to own room/amenity paths';
  perform t_fail('A uploads into B property path', format('insert into storage.objects (bucket_id,name) values (''pg-owner-uploads'', %L)', a||'/'||pb||'/rooms/'||rb||'/x.jpg'));
  perform t_fail('A uploads under B owner folder', format('insert into storage.objects (bucket_id,name) values (''pg-owner-uploads'', %L)', b||'/'||pb||'/rooms/'||rb||'/x.jpg'));
  perform t_fail('A uploads to own property but B room id', format('insert into storage.objects (bucket_id,name) values (''pg-owner-uploads'', %L)', a||'/'||pa||'/rooms/'||rb||'/x.jpg'));
  perform t_fail('A uploads to unknown folder type', format('insert into storage.objects (bucket_id,name) values (''pg-owner-uploads'', %L)', a||'/'||pa||'/misc/'||ra||'/x.jpg'));
  perform t_logout();

  perform t_login(b);
  perform t_count('B cannot read A files', 'select 1 from storage.objects', 0);
  perform t_logout();
  perform t_login(adm);
  perform t_count('Admin can read all files', 'select 1 from storage.objects', 3);
  delete from storage.objects;  -- no admin delete policy: must remove nothing
  perform t_count('Admin delete removes nothing', 'select 1 from storage.objects', 3);
  perform t_logout();
exception when others then perform t_logout(); raise;
end $$;

-- media integrity ----------------------------------------------------------------------
do $$
declare a uuid := current_setting('t.a')::uuid; b uuid := current_setting('t.b')::uuid;
        pa text := current_setting('t.pa'); pb text := current_setting('t.pb');
        ra text := current_setting('t.ra'); rb text := current_setting('t.rb'); aa text := current_setting('t.aa');
        m1 uuid; m2 uuid;
begin
  perform t_login(a);
  insert into media (property_id, room_id, storage_path, original_filename, mime_type, file_size)
    values (pa::uuid, ra::uuid, a||'/'||pa||'/rooms/'||ra||'/one.jpg', 'IMG_1.jpg', 'image/jpeg', 1000) returning id into m1;
  insert into media (property_id, room_id, storage_path, original_filename, mime_type, file_size)
    values (pa::uuid, ra::uuid, a||'/'||pa||'/rooms/'||ra||'/two.jpg', 'IMG_2.jpg', 'image/jpeg', 2000) returning id into m2;
  insert into media (property_id, amenity_id, storage_path, original_filename, mime_type, file_size)
    values (pa::uuid, aa::uuid, a||'/'||pa||'/amenities/'||aa||'/wm.jpg', 'wm.jpg', 'image/jpeg', 3000);
  if not (select is_primary from media where id = m1) or (select is_primary from media where id = m2) then
    raise exception 'FAIL: first photo should be primary only'; end if;
  raise notice 'PASS: first photo auto-primary, second not';

  perform t_fail('metadata for file not in storage', format('insert into media (property_id, room_id, storage_path, original_filename, mime_type, file_size) values (%L,%L,%L,''x.jpg'',''image/jpeg'',1)', pa, ra, a||'/'||pa||'/rooms/'||ra||'/ghost.jpg'));
  perform t_fail('path pointing at other room', format('insert into media (property_id, room_id, storage_path, original_filename, mime_type, file_size) values (%L,%L,%L,''x.jpg'',''image/jpeg'',1)', pa, ra, a||'/'||pa||'/amenities/'||aa||'/wm.jpg'));
  perform t_logout();
  insert into storage.objects (bucket_id,name) values ('pg-owner-uploads', a||'/'||pa||'/rooms/'||rb||'/x.jpg');
  perform t_login(a);
  perform t_fail('room from PG2 attached to PG1 media', format('insert into media (property_id, room_id, storage_path, original_filename, mime_type, file_size) values (%L,%L,%L,''x.jpg'',''image/jpeg'',1)', pa, rb, a||'/'||pa||'/rooms/'||rb||'/x.jpg'));
  perform t_fail('media with both room and amenity', format('insert into media (property_id, room_id, amenity_id, storage_path, original_filename, mime_type, file_size) values (%L,%L,%L,''p'',''x.jpg'',''image/jpeg'',1)', pa, ra, aa));
  perform t_fail('unsupported mime type', format('insert into media (property_id, room_id, storage_path, original_filename, mime_type, file_size) values (%L,%L,%L,''x.gif'',''image/gif'',1)', pa, ra, a||'/'||pa||'/rooms/'||ra||'/one.jpg'));
  perform t_fail('change storage_path of existing media', format('update media set storage_path=%L where id=%L', 'other', m1));

  perform set_primary_media(m2);
  if not (select is_primary from media where id = m2) or (select is_primary from media where id = m1) then
    raise exception 'FAIL: set_primary_media'; end if;
  raise notice 'PASS: set_primary_media is atomic (exactly one primary)';
  perform reorder_media(array[m2, m1]);
  if (select display_order from media where id = m2) >= (select display_order from media where id = m1) then
    raise exception 'FAIL: reorder'; end if;
  raise notice 'PASS: reorder_media';
  perform t_logout();

  perform t_login(b);
  perform t_count('B cannot see A media', 'select 1 from media', 0);
  perform t_fail('B sets A photo primary', format('select set_primary_media(%L)', m1));
  perform t_logout();

  -- deleting the primary promotes another and queues the file for cleanup
  perform t_login(a);
  delete from media where id = m2;
  perform t_logout();
  if not (select is_primary from media where id = m1) then raise exception 'FAIL: primary not promoted'; end if;
  if not exists (select 1 from storage_cleanup_queue where storage_path = a||'/'||pa||'/rooms/'||ra||'/two.jpg') then
    raise exception 'FAIL: deleted file not queued for storage cleanup'; end if;
  raise notice 'PASS: primary promoted + storage cleanup queued';
  perform t_login(a);
  perform t_fail('owner reads cleanup queue', 'select * from storage_cleanup_queue');
  perform t_logout();
exception when others then perform t_logout(); raise;
end $$;

-- status workflow ---------------------------------------------------------------------------
do $$
declare a uuid := current_setting('t.a')::uuid; b uuid := current_setting('t.b')::uuid; adm uuid := current_setting('t.adm')::uuid;
        pa text := current_setting('t.pa'); pb text := current_setting('t.pb');
begin
  perform t_login(a);
  perform t_fail('owner sets approved directly', format('update properties set status=''approved'' where id=%L', pa));
  perform t_fail('owner sets submitted directly', format('update properties set status=''submitted'' where id=%L', pa));
  perform t_fail('owner writes review_feedback', format('update properties set review_feedback=''all good'' where id=%L', pa));
  perform t_fail('submit with missing info', format('select submit_property(%L)', pa));
  update properties set status = 'in_progress' where id = pa::uuid;
  raise notice 'PASS: owner may toggle draft/in_progress';
  update properties set address='12 MG Road', city='Pune', state='Maharashtra', pincode='411001',
         description='Clean PG near metro', contact_name='Ramesh', contact_phone='9876543210' where id = pa::uuid;
  perform t_fail('bad pincode', format('update properties set pincode=''12'' where id=%L', pa));
  perform t_logout();
  perform t_login(b);
  perform t_fail('B submits A property (as B)', format('select submit_property(%L)', pa));
  perform t_logout();
  perform t_login(a);
  perform submit_property(pa::uuid);
  if (select status from properties where id = pa::uuid) <> 'submitted' then raise exception 'FAIL: submit'; end if;
  raise notice 'PASS: complete property submitted';
  perform t_fail('resubmit already-submitted', format('select submit_property(%L)', pa));
  perform t_fail('owner calls admin review', format('select admin_review_property(%L,''approve'')', pa));
  perform t_logout();

  perform t_login(adm);
  perform t_count('admin sees all properties', 'select 1 from properties', 2);
  perform t_count('admin sees all rooms', 'select 1 from rooms', 2);
  perform t_fail('request changes without feedback', format('select admin_review_property(%L,''request_changes'','''')', pa));
  perform admin_review_property(pa::uuid, 'start_review');
  perform admin_review_property(pa::uuid, 'request_changes', 'Add photos of Room 101 bathroom');
  perform t_fail('admin inserts room directly', format('insert into rooms (property_id, room_number, room_type, monthly_rent) values (%L,''X'',''x'',1)', pa));
  perform t_logout();

  perform t_login(a);
  if (select review_feedback from properties where id = pa::uuid) <> 'Add photos of Room 101 bathroom' then raise exception 'FAIL: feedback not visible to owner'; end if;
  perform t_count('owner has changes_requested notification', 'select 1 from notifications where kind=''changes_requested''', 1);
  raise notice 'PASS: owner sees exact correction instructions';
  update rooms set monthly_rent = 8000 where property_id = pa::uuid;   -- editing allowed after review
  perform submit_property(pa::uuid);                                     -- resubmit allowed
  perform t_logout();

  perform t_login(adm);
  perform admin_review_property(pa::uuid, 'approve');
  perform t_logout();
  if (select status from properties where id = pa::uuid) <> 'approved' or (select approved_at from properties where id = pa::uuid) is null
    then raise exception 'FAIL: approve'; end if;
  if (select count(*) from submission_reviews where property_id = pa::uuid) < 3 then raise exception 'FAIL: reviews not logged'; end if;
  raise notice 'PASS: edit -> resubmit -> approve, review history logged';
exception when others then perform t_logout(); raise;
end $$;

-- role escalation / anon / notifications ----------------------------------------------------------
do $$
declare a uuid := current_setting('t.a')::uuid; b uuid := current_setting('t.b')::uuid;
begin
  perform t_login(a);
  perform t_fail('owner escalates to admin', format('update profiles set role=''admin'' where id=%L', a));
  perform t_count('owner sees only own profile', 'select 1 from profiles', 1);
  perform t_fail('owner forges notification', format('insert into notifications (user_id, kind, message) values (%L,''x'',''x'')', a));
  perform t_logout();
  execute 'set local role anon';
  perform t_fail('anon reads properties', 'select * from properties');
  perform t_fail('anon calls submit', 'select submit_property(gen_random_uuid())');
  perform t_logout();
exception when others then perform t_logout(); raise;
end $$;

-- case-insensitive uniqueness (migration 5)
do $$
declare a uuid := current_setting('t.a')::uuid; pa text := current_setting('t.pa');
begin
  perform t_login(a);
  perform t_fail('room "101 " duplicates "101"', format('insert into rooms (property_id, room_number, room_type, monthly_rent) values (%L,''101 '',''x'',1)', pa));
  insert into rooms (property_id, room_number, room_type, monthly_rent) values (pa::uuid, 'a1', 'x', 1);
  perform t_fail('room "A1" duplicates "a1"', format('insert into rooms (property_id, room_number, room_type, monthly_rent) values (%L,''A1'',''x'',1)', pa));
  perform t_fail('amenity case-insensitive duplicate', format('insert into property_amenities (property_id, amenity_name) values (%L,''WASHING MACHINE'')', pa));
  perform t_logout();
exception when others then perform t_logout(); raise;
end $$;
