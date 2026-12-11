import type { Metadata } from 'next';
import { AdminDashboardClient } from '@/components/admin/AdminDashboardClient';
import { FileDownloadLink, ZipDownloadButton } from '@/components/admin/AdminExtractionPanel';
import { AdminHeader } from '@/components/admin/AdminHeader';
import { Alert, Card, PageHeader } from '@/components/ui/misc';
import { requireAdminPage } from '@/lib/admin-auth';
import { isStorageConfigured } from '@/lib/env';
import { listAllSubmissionsAdmin } from '@/lib/services/collection-storage';

export const metadata: Metadata = { title: 'Admin Dashboard' };
export const dynamic = 'force-dynamic';

export default async function AdminDashboardPage() {
  await requireAdminPage();

  const storageOk = isStorageConfigured();
  const submissions = storageOk ? await listAllSubmissionsAdmin().catch(() => []) : [];

  const totalPgs = submissions.length;
  const totalRooms = submissions.reduce((sum, p) => sum + p.rooms.length, 0);
  const totalPhotos = submissions.reduce(
    (sum, p) => sum + (p.buildingPhotos?.length ?? 0) + p.rooms.reduce((rSum, r) => rSum + r.photos.length, 0),
    0,
  );
  const totalVideos = submissions.reduce(
    (sum, p) => sum + p.rooms.reduce((rSum, r) => rSum + (r.video ? 1 : 0), 0),
    0,
  );

  return (
    <div className="min-h-dvh">
      <AdminHeader breadcrumbs={[{ label: 'Admin Dashboard' }]} />

      <main className="mx-auto max-w-5xl space-y-6 px-4 py-6">
        <PageHeader
          title="PG Collection Overview"
          subtitle="Inspect submitted PG buildings, room directories, and extract original media."
        />

        {!storageOk && (
          <Alert tone="warn" title="Supabase Storage not configured">
            Set <code>NEXT_PUBLIC_SUPABASE_URL</code> and <code>SUPABASE_SERVICE_ROLE_KEY</code> in <code>.env.local</code>.
          </Alert>
        )}

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            ['Total PG Buildings', totalPgs],
            ['Total Rooms', totalRooms],
            ['Total Photographs', totalPhotos],
            ['Total Videos', totalVideos],
          ].map(([label, val]) => (
            <Card key={String(label)} className="p-4 text-center">
              <p className="text-3xl font-bold text-neutral-900">{val}</p>
              <p className="mt-1 text-sm text-neutral-600">{label}</p>
            </Card>
          ))}
        </div>

        {submissions.length > 0 && (
          <Card className="space-y-3">
            <div>
              <h2 className="text-base font-bold text-neutral-900">Complete Collection Export</h2>
              <p className="text-sm text-neutral-600">
                Download every building, room, photo, and video organized in folders.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <FileDownloadLink href="/api/admin/export/all?format=json">Complete Collection (JSON)</FileDownloadLink>
              <FileDownloadLink href="/api/admin/export/all?format=csv&table=pg">All Buildings (CSV)</FileDownloadLink>
              <FileDownloadLink href="/api/admin/export/all?format=csv&table=rooms">All Rooms (CSV)</FileDownloadLink>
              <ZipDownloadButton target="all" label="Download Complete Collection ZIP" />
            </div>
          </Card>
        )}

        <AdminDashboardClient submissions={submissions} />
      </main>
    </div>
  );
}
