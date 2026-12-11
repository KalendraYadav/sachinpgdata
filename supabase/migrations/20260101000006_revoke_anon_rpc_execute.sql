-- Least-privilege hardening: revoke PUBLIC and anon EXECUTE on application RPCs.
-- Trigger functions and Supabase-managed storage.objects grants are intentionally untouched.

revoke all on function public.is_admin() from public, anon;
revoke all on function public.owner_can_access_path(text) from public, anon;
revoke all on function public.submit_property(uuid) from public, anon;
revoke all on function public.admin_review_property(uuid, text, text) from public, anon;
revoke all on function public.set_primary_media(uuid) from public, anon;
revoke all on function public.reorder_media(uuid[]) from public, anon;

grant execute on function public.is_admin() to authenticated, service_role;
grant execute on function public.owner_can_access_path(text) to authenticated, service_role;
grant execute on function public.submit_property(uuid) to authenticated, service_role;
grant execute on function public.admin_review_property(uuid, text, text) to authenticated, service_role;
grant execute on function public.set_primary_media(uuid) to authenticated, service_role;
grant execute on function public.reorder_media(uuid[]) to authenticated, service_role;
