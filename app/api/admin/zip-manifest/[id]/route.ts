import { NextResponse, type NextRequest } from 'next/server';
import { requireAdminApi } from '@/lib/admin-auth';
import {
  buildAllZipSpec,
  buildBuildingPhotosZipSpec,
  buildPgZipSpec,
  buildRoomZipSpec,
} from '@/lib/services/collection-export';
import {
  createSignedMediaBatchUrls,
  listAllSubmissionsAdmin,
  readPgManifest,
  stripSecretFields,
} from '@/lib/services/collection-storage';
import { uuidSchema } from '@/lib/validations/collection';

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const denied = await requireAdminApi();
  if (denied) return denied;

  const { id } = await params;
  const roomId = req.nextUrl.searchParams.get('roomId');
  const scope = req.nextUrl.searchParams.get('scope');
  const photosOnly = req.nextUrl.searchParams.get('photosOnly') === '1';
  if (id !== 'all' && !uuidSchema.safeParse(id).success) {
    return NextResponse.json({ error: 'Invalid PG id.' }, { status: 400 });
  }
  if (roomId && !uuidSchema.safeParse(roomId).success) {
    return NextResponse.json({ error: 'Invalid room id.' }, { status: 400 });
  }

  let spec;
  if (id === 'all') {
    const all = await listAllSubmissionsAdmin();
    if (all.length === 0) return NextResponse.json({ error: 'No submissions found.' }, { status: 404 });
    spec = buildAllZipSpec(all);
  } else {
    const manifest = await readPgManifest(id);
    if (!manifest) return NextResponse.json({ error: 'PG submission not found.' }, { status: 404 });
    const pg = stripSecretFields(manifest);
    if (roomId) {
      const room = pg.rooms.find((r) => r.id === roomId);
      if (!room) return NextResponse.json({ error: 'Room not found.' }, { status: 404 });
      spec = buildRoomZipSpec(pg, room, { photosOnly });
    } else if (scope === 'building') {
      spec = buildBuildingPhotosZipSpec(pg);
    } else {
      spec = buildPgZipSpec(pg);
    }
  }

  const signed = await createSignedMediaBatchUrls(spec.mediaItems);
  return NextResponse.json(
    {
      zipFilename: spec.zipFilename,
      textFiles: spec.textFiles,
      media: signed.files,
      missing: signed.missing,
    },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
