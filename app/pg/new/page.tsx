import Link from 'next/link';
import type { Metadata } from 'next';
import { ArrowLeft } from 'lucide-react';
import { PublicHeader } from '@/components/collection/PublicHeader';
import { PgForm } from '@/components/collection/PgForm';

export const metadata: Metadata = { title: 'Add New PG' };

export default function NewPgPage() {
  return (
    <div className="min-h-dvh">
      <PublicHeader />
      <main className="mx-auto max-w-3xl space-y-5 px-4 py-6">
        <div>
          <Link href="/" className="inline-flex items-center gap-1 text-sm font-medium text-neutral-600 hover:text-neutral-900">
            <ArrowLeft className="size-4" aria-hidden />
            Back to portal home
          </Link>
          <h1 className="mt-2 text-2xl font-bold text-neutral-900">Add New PG</h1>
        </div>
        <PgForm mode="create" />
      </main>
    </div>
  );
}
