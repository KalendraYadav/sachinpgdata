import { MIME_EXT, formatDate, safeName } from '@/lib/utils';
import { computePgProgress, formatRent } from '@/lib/validations/collection';
import type { PgRoom, PublicPgSubmission } from '@/types/collection';

/** CSV cell with quoting and spreadsheet-formula neutralisation. */
export function csvCell(value: unknown): string {
  let s = value === null || value === undefined ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(headers: string[], rows: unknown[][]): string {
  return [headers, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

export function exportPgToJson(pg: PublicPgSubmission): string {
  return JSON.stringify(pg, null, 2);
}

export function exportRoomToJson(pg: PublicPgSubmission, room: PgRoom): string {
  return JSON.stringify(
    {
      pgId: pg.id,
      pgName: pg.pgName,
      pgCategory: pg.pgCategory ?? null,
      buildingName: pg.buildingName,
      room,
    },
    null,
    2,
  );
}

export function exportAllToJson(pgs: PublicPgSubmission[]): string {
  const totalMainBuildingPhotographs = pgs.reduce((s, p) => s + (p.buildingPhotos?.length ?? 0), 0);
  const totalRoomPhotographs = pgs.reduce((s, p) => s + p.rooms.reduce((rs, r) => rs + r.photos.length, 0), 0);
  return JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      totalBuildings: pgs.length,
      totalRooms: pgs.reduce((s, p) => s + p.rooms.length, 0),
      totalMainBuildingPhotographs,
      totalRoomPhotographs,
      totalPhotographs: totalMainBuildingPhotographs + totalRoomPhotographs,
      totalVideos: pgs.reduce((s, p) => s + p.rooms.reduce((rs, r) => rs + (r.video ? 1 : 0), 0), 0),
      buildings: pgs,
    },
    null,
    2,
  );
}

export function pgDetailsCsv(pgs: PublicPgSubmission[]): string {
  const headers = [
    'pg_id',
    'pg_name',
    'pg_category',
    'building_name',
    'address',
    'location_method',
    'gps_accuracy_meters',
    'latitude',
    'longitude',
    'formatted_address',
    'place_id',
    'google_maps_url',
    'common_facilities',
    'main_building_photo_count',
    'main_building_photo_filenames',
    'main_building_photo_paths',
    'room_count',
    'progress_percent',
    'status',
    'created_at',
    'updated_at',
    'submitted_at',
  ];
  const rows = pgs.map((p) => {
    const buildingPhotos = p.buildingPhotos ?? [];
    return [
      p.id,
      p.pgName,
      p.pgCategory ?? '',
      p.buildingName,
      p.address,
      p.location.method ?? '',
      p.location.accuracyMeters ?? '',
      p.location.latitude,
      p.location.longitude,
      p.location.formattedAddress,
      p.location.placeId,
      p.location.googleMapsUrl,
      p.commonFacilities.join('; '),
      buildingPhotos.length,
      buildingPhotos.map((m) => m.originalFilename).join('; '),
      buildingPhotos.map((m) => m.storagePath).join('; '),
      p.rooms.length,
      computePgProgress(p),
      p.status,
      p.createdAt,
      p.updatedAt,
      p.submittedAt,
    ];
  });
  return toCsv(headers, rows);
}

export function roomsDetailsCsv(pgs: PublicPgSubmission[]): string {
  const headers = [
    'pg_id',
    'pg_name',
    'building_name',
    'room_id',
    'room_number',
    'occupancy',
    'monthly_rent',
    'currency',
    'rent_range',
    'manual_rent_inr',
    'attached_washroom',
    'ac',
    'table_and_chair',
    'bed',
    'almirah',
    'cooler',
    'fan',
    'photo_count',
    'photo_paths',
    'has_video',
    'video_path',
    'video_duration_sec',
  ];
  const rows = pgs.flatMap((p) =>
    p.rooms.map((r) => [
      p.id,
      p.pgName,
      p.buildingName,
      r.id,
      r.roomNumber,
      r.occupancy,
      formatRent(r.monthlyRent),
      r.monthlyRent.currency,
      r.monthlyRent.range,
      r.monthlyRent.manualAmount,
      r.facilities.attachedWashroom,
      r.facilities.ac ?? 'Not provided',
      r.facilities.tableAndChair,
      r.facilities.bed,
      r.facilities.almirah,
      r.facilities.cooler,
      r.facilities.fan,
      r.photos.length,
      r.photos.map((m) => m.storagePath).join('; '),
      Boolean(r.video),
      r.video?.storagePath ?? '',
      r.video?.durationSec ?? '',
    ]),
  );
  return toCsv(headers, rows);
}

export function formatPgCopyText(pg: PublicPgSubmission): string {
  const maps =
    pg.location.googleMapsUrl ||
    (pg.location.latitude !== null && pg.location.longitude !== null
      ? `https://www.google.com/maps/search/?api=1&query=${pg.location.latitude},${pg.location.longitude}`
      : 'Not provided');
  return [
    `PG Name: ${pg.pgName}`,
    `PG Category: ${pg.pgCategory ?? 'Not provided'}`,
    `Building / Location: ${pg.buildingName}`,
    `Address: ${pg.address || pg.location.formattedAddress || 'Not provided'}`,
    pg.location.formattedAddress ? `Map Address: ${pg.location.formattedAddress}` : null,
    `Location Method: ${pg.location.method === 'gps' ? 'GPS' : pg.location.method === 'manual' ? 'Manual' : 'Not provided'}`,
    pg.location.accuracyMeters !== null && pg.location.accuracyMeters !== undefined
      ? `GPS Accuracy: ±${Math.round(pg.location.accuracyMeters)} m`
      : null,
    pg.location.latitude !== null && pg.location.longitude !== null
      ? `Coordinates: ${pg.location.latitude}, ${pg.location.longitude}`
      : 'Coordinates: Not provided',
    `Google Maps Link: ${maps}`,
    `Common Facilities: ${pg.commonFacilities.length ? pg.commonFacilities.join(', ') : 'None listed'}`,
    `Main Building Photos: ${(pg.buildingPhotos ?? []).length} uploaded${(pg.buildingPhotos ?? []).length ? ` (${(pg.buildingPhotos ?? []).map((p) => p.originalFilename).join(', ')})` : ''}`,
    `Total Rooms: ${pg.rooms.length}`,
    `Status: ${pg.status === 'submitted' ? 'Submitted' : 'Draft'}`,
    `Created: ${formatDate(pg.createdAt, true)}`,
    `Updated: ${formatDate(pg.updatedAt, true)}`,
  ]
    .filter(Boolean)
    .join('\n');
}

export function formatBuildingPhotosCopyText(pg: PublicPgSubmission): string {
  const photos = pg.buildingPhotos ?? [];
  if (photos.length === 0) {
    return `${pg.pgName} (${pg.buildingName || 'Building'}): No main building photographs uploaded.`;
  }
  return [
    `PG Name: ${pg.pgName}`,
    `Building / Location: ${pg.buildingName || 'Not provided'}`,
    `Main Building Photographs (${photos.length}):`,
    ...photos.map(
      (p, idx) =>
        `  ${idx + 1}. ${p.originalFilename} (${p.mimeType}, ${p.fileSize} bytes) — ${p.storagePath}`,
    ),
  ].join('\n');
}

export function formatRoomCopyText(room: PgRoom, context?: { pgName?: string; buildingName?: string }): string {
  return [
    context?.pgName ? `PG Name: ${context.pgName}` : null,
    context?.buildingName ? `Building / Location: ${context.buildingName}` : null,
    `Room Number: ${room.roomNumber}`,
    `Occupancy: ${room.occupancy}`,
    `Monthly Rent: ${formatRent(room.monthlyRent)} (${room.monthlyRent.currency})`,
    `Attached Washroom: ${room.facilities.attachedWashroom}`,
    `AC: ${room.facilities.ac ?? 'Not provided'}`,
    `Table and Chair: ${room.facilities.tableAndChair}`,
    `Bed: ${room.facilities.bed}`,
    `Almirah: ${room.facilities.almirah}`,
    `Cooler: ${room.facilities.cooler}`,
    `Fan: ${room.facilities.fan}`,
    `Photographs: ${room.photos.length}`,
    `Video: ${room.video ? `Uploaded (${room.video.durationSec ? `${Math.round(room.video.durationSec)}s` : 'original'})` : 'No video uploaded'}`,
  ]
    .filter(Boolean)
    .join('\n');
}

export function formatAllRoomsCopyText(pg: PublicPgSubmission): string {
  if (pg.rooms.length === 0) return `${pg.pgName}: No rooms added yet.`;
  return pg.rooms.map((r) => formatRoomCopyText(r, { pgName: pg.pgName, buildingName: pg.buildingName })).join('\n\n---\n\n');
}

export function formatFullSummaryText(pg: PublicPgSubmission): string {
  return `${formatPgCopyText(pg)}\n\n=== ROOMS (${pg.rooms.length}) ===\n\n${formatAllRoomsCopyText(pg)}`;
}

export interface ZipManifestSpec {
  zipFilename: string;
  textFiles: { path: string; content: string }[];
  mediaItems: { path: string; storagePath: string; size: number }[];
}

function extFromItem(mimeType: string, originalFilename: string, fallback: string): string {
  if (MIME_EXT[mimeType]) return MIME_EXT[mimeType];
  const m = originalFilename.toLowerCase().match(/\.([a-z0-9]{2,5})$/);
  return m?.[1] ?? fallback;
}

function appendBuildingPhotosToZip(
  photosDir: string,
  pg: PublicPgSubmission,
  mediaItems: ZipManifestSpec['mediaItems'],
) {
  (pg.buildingPhotos ?? []).forEach((photo, idx) => {
    const ext = extFromItem(photo.mimeType, photo.originalFilename, 'jpg');
    mediaItems.push({
      path: `${photosDir}/Photo-${idx + 1}.${ext}`,
      storagePath: photo.storagePath,
      size: photo.fileSize,
    });
  });
}

function appendBuildingToZip(
  baseDir: string,
  pg: PublicPgSubmission,
  textFiles: ZipManifestSpec['textFiles'],
  mediaItems: ZipManifestSpec['mediaItems'],
) {
  textFiles.push({ path: `${baseDir}/Building-Details.json`, content: exportPgToJson(pg) });
  textFiles.push({ path: `${baseDir}/Building-Details.csv`, content: `\uFEFF${pgDetailsCsv([pg])}` });
  textFiles.push({ path: `${baseDir}/Rooms-Details.csv`, content: `\uFEFF${roomsDetailsCsv([pg])}` });
  appendBuildingPhotosToZip(`${baseDir}/Main-Building-Photos`, pg, mediaItems);

  for (const room of pg.rooms) {
    const roomDir = `${baseDir}/Room-${safeName(room.roomNumber, room.id.slice(0, 6))}`;
    textFiles.push({ path: `${roomDir}/Room-Details.json`, content: exportRoomToJson(pg, room) });
    room.photos.forEach((photo, idx) => {
      const ext = extFromItem(photo.mimeType, photo.originalFilename, 'jpg');
      mediaItems.push({
        path: `${roomDir}/Photo-${idx + 1}.${ext}`,
        storagePath: photo.storagePath,
        size: photo.fileSize,
      });
    });
    if (room.video) {
      const ext = extFromItem(room.video.mimeType, room.video.originalFilename, 'mp4');
      mediaItems.push({
        path: `${roomDir}/Room-Video.${ext}`,
        storagePath: room.video.storagePath,
        size: room.video.fileSize,
      });
    }
  }
}

export function buildBuildingPhotosZipSpec(pg: PublicPgSubmission): ZipManifestSpec {
  const buildingSlug = safeName(pg.pgName, 'Maa-Jagdamba-PG');
  const photosDir = 'Main-Building-Photos';
  const textFiles: ZipManifestSpec['textFiles'] = [
    { path: `${photosDir}/Building-Details.json`, content: exportPgToJson(pg) },
  ];
  const mediaItems: ZipManifestSpec['mediaItems'] = [];
  appendBuildingPhotosToZip(photosDir, pg, mediaItems);
  return { zipFilename: `Building-${buildingSlug}-Main-Photos.zip`, textFiles, mediaItems };
}

export function buildPgZipSpec(pg: PublicPgSubmission): ZipManifestSpec {
  const root = `Building-${safeName(pg.pgName, 'Maa-Jagdamba-PG')}`;
  const textFiles: ZipManifestSpec['textFiles'] = [];
  const mediaItems: ZipManifestSpec['mediaItems'] = [];
  appendBuildingToZip(root, pg, textFiles, mediaItems);
  return { zipFilename: `${root}.zip`, textFiles, mediaItems };
}

export function buildRoomZipSpec(
  pg: PublicPgSubmission,
  room: PgRoom,
  opts: { photosOnly?: boolean } = {},
): ZipManifestSpec {
  const roomDir = `Room-${safeName(room.roomNumber, room.id.slice(0, 6))}`;
  const textFiles: ZipManifestSpec['textFiles'] = [
    { path: `${roomDir}/Room-Details.json`, content: exportRoomToJson(pg, room) },
  ];
  const mediaItems: ZipManifestSpec['mediaItems'] = [];
  room.photos.forEach((photo, idx) => {
    const ext = extFromItem(photo.mimeType, photo.originalFilename, 'jpg');
    mediaItems.push({
      path: `${roomDir}/Photo-${idx + 1}.${ext}`,
      storagePath: photo.storagePath,
      size: photo.fileSize,
    });
  });
  if (!opts.photosOnly && room.video) {
    const ext = extFromItem(room.video.mimeType, room.video.originalFilename, 'mp4');
    mediaItems.push({
      path: `${roomDir}/Room-Video.${ext}`,
      storagePath: room.video.storagePath,
      size: room.video.fileSize,
    });
  }
  const suffix = opts.photosOnly ? '-Photos' : '';
  return { zipFilename: `${safeName(pg.pgName, 'PG')}-${roomDir}${suffix}.zip`, textFiles, mediaItems };
}

export function buildAllZipSpec(pgs: PublicPgSubmission[]): ZipManifestSpec {
  const root = 'Maa-Jagdamba-PG-Collection';
  const textFiles: ZipManifestSpec['textFiles'] = [
    { path: `${root}/Complete-Collection-Summary.json`, content: exportAllToJson(pgs) },
    { path: `${root}/All-Buildings.csv`, content: `\uFEFF${pgDetailsCsv(pgs)}` },
    { path: `${root}/All-Rooms.csv`, content: `\uFEFF${roomsDetailsCsv(pgs)}` },
  ];
  const mediaItems: ZipManifestSpec['mediaItems'] = [];
  pgs.forEach((pg, idx) => {
    const pgDir = `${root}/Building-${String(idx + 1).padStart(2, '0')}-${safeName(pg.pgName, 'PG')}`;
    appendBuildingToZip(pgDir, pg, textFiles, mediaItems);
  });
  return { zipFilename: `${root}.zip`, textFiles, mediaItems };
}
