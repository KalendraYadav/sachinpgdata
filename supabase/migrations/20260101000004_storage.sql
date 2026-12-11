-- Private bucket: 15 MB limit, images only
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('pg-owner-uploads', 'pg-owner-uploads', false, 15728640,
        array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Path layout: {owner_id}/{property_id}/rooms/{room_id}/{file}
--              {owner_id}/{property_id}/amenities/{amenity_id}/{file}
create or replace function public.owner_can_access_path(p_name text)
returns boolean language sql stable security definer set search_path = public, storage as $$
  select
    (storage.foldername(p_name))[1] = auth.uid()::text
    and exists (select 1 from public.properties p
                 where p.id::text = (storage.foldername(p_name))[2] and p.owner_id = auth.uid())
    and (
      ((storage.foldername(p_name))[3] = 'rooms' and exists (
         select 1 from public.rooms r
          where r.id::text = (storage.foldername(p_name))[4]
            and r.property_id::text = (storage.foldername(p_name))[2]))
      or
      ((storage.foldername(p_name))[3] = 'amenities' and exists (
         select 1 from public.property_amenities a
          where a.id::text = (storage.foldername(p_name))[4]
            and a.property_id::text = (storage.foldername(p_name))[2]))
    );
$$;
revoke all on function public.owner_can_access_path(text) from public;
grant execute on function public.owner_can_access_path(text) to authenticated;

create policy "owner read own uploads" on storage.objects for select to authenticated
  using (bucket_id = 'pg-owner-uploads' and public.owner_can_access_path(name));
create policy "owner insert own uploads" on storage.objects for insert to authenticated
  with check (bucket_id = 'pg-owner-uploads' and public.owner_can_access_path(name));
create policy "owner update own uploads" on storage.objects for update to authenticated
  using (bucket_id = 'pg-owner-uploads' and public.owner_can_access_path(name))
  with check (bucket_id = 'pg-owner-uploads' and public.owner_can_access_path(name));
create policy "owner delete own uploads" on storage.objects for delete to authenticated
  using (bucket_id = 'pg-owner-uploads' and public.owner_can_access_path(name));

create policy "admin read all uploads" on storage.objects for select to authenticated
  using (bucket_id = 'pg-owner-uploads' and public.is_admin());
