-- Non-destructive additive private bucket for PG collection manifests and media.
-- Legacy migrations 1..6 (tables/auth/pg-owner-uploads) are left intact without dropping existing objects.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'pg-collection',
  'pg-collection',
  false,
  52428800,
  array[
    'application/json',
    'image/jpeg',
    'image/png',
    'image/webp',
    'video/mp4',
    'video/quicktime',
    'video/webm'
  ]
)
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;
