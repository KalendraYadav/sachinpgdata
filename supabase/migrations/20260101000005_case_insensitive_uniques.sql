-- "a1" and "A1 " must count as the same room within one PG (additive; does not alter earlier migrations)
create unique index rooms_unique_number_ci on public.rooms (property_id, lower(btrim(room_number)));
create unique index amenities_unique_name_ci on public.property_amenities (property_id, lower(btrim(amenity_name)));
