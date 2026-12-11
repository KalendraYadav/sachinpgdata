import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { requireAdminApi } from '@/lib/admin-auth';
import { isStorageConfigured } from '@/lib/env';
import {
  NotFoundError,
  ValidationError,
  deletePgBuildingAdmin,
} from '@/lib/services/collection-storage';
import { uuidSchema } from '@/lib/validations/collection';

const deleteBodySchema = z.object({
  confirmName: z.string().trim().min(1, 'Type the exact PG name to confirm deletion.'),
});

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const denied = await requireAdminApi();
  if (denied) return denied;

  if (!isStorageConfigured()) {
    return NextResponse.json({ error: 'Storage is not configured on the server.' }, { status: 503 });
  }

  const { id } = await params;
  if (!uuidSchema.safeParse(id).success) {
    return NextResponse.json({ error: 'Invalid building identifier.' }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
  }

  const parsed = deleteBodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Confirmation name is required.' },
      { status: 400 },
    );
  }

  try {
    const result = await deletePgBuildingAdmin(id, parsed.data.confirmName);
    return NextResponse.json({ ok: true, deletedMediaCount: result.deletedMediaCount });
  } catch (err) {
    if (err instanceof NotFoundError) {
      return NextResponse.json({ error: err.message }, { status: 404 });
    }
    if (err instanceof ValidationError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Could not delete building.' },
      { status: 500 },
    );
  }
}
