import { NextResponse, type NextRequest } from 'next/server';
import { requireAdminApi } from '@/lib/admin-auth';
import {
  exportAllToJson,
  exportPgToJson,
  exportRoomToJson,
  pgDetailsCsv,
  roomsDetailsCsv,
} from '@/lib/services/collection-export';
import {
  listAllSubmissionsAdmin,
  readPgManifest,
  stripSecretFields,
} from '@/lib/services/collection-storage';
import { safeName } from '@/lib/utils';
import { uuidSchema } from '@/lib/validations/collection';

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const denied = await requireAdminApi();
  if (denied) return denied;

  const { id } = await params;
  const roomId = req.nextUrl.searchParams.get('roomId');
  if (id !== 'all' && !uuidSchema.safeParse(id).success) {
    return NextResponse.json({ error: 'Invalid PG id.' }, { status: 400 });
  }
  if (roomId && !uuidSchema.safeParse(roomId).success) {
    return NextResponse.json({ error: 'Invalid room id.' }, { status: 400 });
  }

  const format = req.nextUrl.searchParams.get('format') ?? 'json';
  const table = req.nextUrl.searchParams.get('table') ?? 'rooms';

  const items =
    id === 'all'
      ? await listAllSubmissionsAdmin()
      : await (async () => {
          const m = await readPgManifest(id);
          return m ? [stripSecretFields(m)] : [];
        })();

  if (items.length === 0) {
    return NextResponse.json({ error: 'No submissions found.' }, { status: 404 });
  }

  if (roomId && id !== 'all') {
    const pg = items[0];
    const room = pg.rooms.find((r) => r.id === roomId);
    if (!room) {
      return NextResponse.json({ error: 'Room not found.' }, { status: 404 });
    }
    const roomName = `${safeName(pg.pgName, 'pg')}-Room-${safeName(room.roomNumber, 'room')}`;
    return new NextResponse(exportRoomToJson(pg, room), {
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': `attachment; filename="${roomName}.json"`,
        'Cache-Control': 'no-store',
      },
    });
  }

  const base = id === 'all' ? 'maa-jagdamba-complete-collection' : safeName(items[0].pgName, 'pg-building');

  if (format === 'csv') {
    const csv = table === 'pg' ? pgDetailsCsv(items) : roomsDetailsCsv(items);
    return new NextResponse(`\uFEFF${csv}`, {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="${base}-${table === 'pg' ? 'building-details' : 'rooms-details'}.csv"`,
        'Cache-Control': 'no-store',
      },
    });
  }

  const jsonBody = id === 'all' ? exportAllToJson(items) : exportPgToJson(items[0]);
  return new NextResponse(jsonBody, {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': `attachment; filename="${base}.json"`,
      'Cache-Control': 'no-store',
    },
  });
}
