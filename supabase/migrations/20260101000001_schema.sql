-- Maa Jagdamba PG Owner Portal — core schema
create extension if not exists pgcrypto;

create type public.user_role as enum ('owner', 'admin');
create type public.property_status as enum
  ('draft', 'in_progress', 'submitted', 'under_review', 'changes_requested', 'approved', 'rejected');
create type public.availability_status as enum ('available', 'occupied', 'temporarily_unavailable');
create type public.furnishing_status as enum ('furnished', 'semi_furnished', 'unfurnished');
create type public.amenity_category as enum ('appliances', 'facilities', 'common_areas', 'custom');

-- profiles ------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text,
  email text,
  phone text,
  role public.user_role not null default 'owner',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- properties ----------------------------------------------------------
create table public.properties (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete restrict,
  property_name text not null check (char_length(btrim(property_name)) between 1 and 150),
  address text not null default '',
  city text not null default '',
  state text not null default '',
  pincode text not null default '' check (pincode = '' or pincode ~ '^[1-9][0-9]{5}$'),
  latitude numeric(9,6) check (latitude between -90 and 90),
  longitude numeric(9,6) check (longitude between -180 and 180),
  google_maps_url text,
  description text not null default '',
  contact_name text not null default '',
  contact_phone text not null default '',
  nearby_landmarks text,
  additional_information jsonb not null default '{}'::jsonb,
  status public.property_status not null default 'draft',
  review_feedback text,            -- latest correction instructions / rejection reason shown to owner
  version integer not null default 1,  -- optimistic concurrency token
  submitted_at timestamptz,
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index properties_owner_idx on public.properties (owner_id);
create index properties_status_idx on public.properties (status);

-- rooms ---------------------------------------------------------------
create table public.rooms (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.properties (id) on delete cascade,
  room_number text not null check (char_length(btrim(room_number)) between 1 and 40),
  room_type text not null check (char_length(btrim(room_type)) between 1 and 60),
  monthly_rent numeric(10,2) not null check (monthly_rent >= 0),
  currency char(3) not null default 'INR' check (currency = 'INR'),
  beds smallint check (beds is null or beds between 0 and 50),
  max_occupancy smallint check (max_occupancy is null or max_occupancy between 0 and 50),
  availability_status public.availability_status not null default 'available',
  attached_bathroom boolean,
  furnishing_status public.furnishing_status,
  air_conditioning boolean,
  balcony boolean,
  floor_number smallint check (floor_number is null or floor_number between -5 and 200),
  description text,
  additional_facilities text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- room numbers are unique within ONE property only
  constraint rooms_unique_number_per_property unique (property_id, room_number),
  -- lets media reference (room, property) together so they can never disagree
  constraint rooms_id_property_unique unique (id, property_id)
);
create index rooms_property_idx on public.rooms (property_id);

-- amenities -----------------------------------------------------------
create table public.property_amenities (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.properties (id) on delete cascade,
  amenity_name text not null check (char_length(btrim(amenity_name)) between 1 and 100),
  category public.amenity_category not null default 'custom',
  is_available boolean not null default true,
  description text,
  quantity integer check (quantity is null or quantity >= 0),
  additional_notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint amenities_unique_name_per_property unique (property_id, amenity_name),
  constraint amenities_id_property_unique unique (id, property_id)
);
create index amenities_property_idx on public.property_amenities (property_id);

-- media ---------------------------------------------------------------
create table public.media (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.properties (id) on delete cascade,
  room_id uuid,
  amenity_id uuid,
  storage_path text not null unique,
  original_filename text not null,
  mime_type text not null check (mime_type in ('image/jpeg', 'image/png', 'image/webp')),
  file_size bigint not null check (file_size > 0),
  display_order integer not null default 0,
  is_primary boolean not null default false,
  created_at timestamptz not null default now(),
  -- belongs to exactly one of room / amenity
  constraint media_one_parent check ((room_id is not null) <> (amenity_id is not null)),
  -- composite FKs: the room/amenity MUST belong to the same property as the media row
  constraint media_room_fk foreign key (room_id, property_id)
    references public.rooms (id, property_id) on delete cascade,
  constraint media_amenity_fk foreign key (amenity_id, property_id)
    references public.property_amenities (id, property_id) on delete cascade
);
create index media_property_idx on public.media (property_id);
create index media_room_idx on public.media (room_id, display_order) where room_id is not null;
create index media_amenity_idx on public.media (amenity_id, display_order) where amenity_id is not null;
create unique index media_one_primary_per_room on public.media (room_id) where is_primary and room_id is not null;
create unique index media_one_primary_per_amenity on public.media (amenity_id) where is_primary and amenity_id is not null;

-- submission_reviews --------------------------------------------------
create table public.submission_reviews (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.properties (id) on delete cascade,
  admin_id uuid references public.profiles (id) on delete set null,
  status public.property_status not null,
  feedback text,
  created_at timestamptz not null default now()
);
create index reviews_property_idx on public.submission_reviews (property_id, created_at desc);

-- notifications (in-app) ---------------------------------------------
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  property_id uuid references public.properties (id) on delete cascade,
  kind text not null,
  message text not null,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_user_idx on public.notifications (user_id, created_at desc);

-- property_revisions (lightweight history) ---------------------------
create table public.property_revisions (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.properties (id) on delete cascade,
  changed_by uuid references public.profiles (id) on delete set null,
  event text not null,
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index revisions_property_idx on public.property_revisions (property_id, created_at desc);

-- reconciliation queue: storage objects that failed to be removed -----
create table public.storage_cleanup_queue (
  id uuid primary key default gen_random_uuid(),
  storage_path text not null unique,
  reason text,
  created_at timestamptz not null default now()
);
