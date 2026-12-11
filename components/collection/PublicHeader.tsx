import Link from 'next/link';
import { Building2 } from 'lucide-react';

export function PublicHeader() {
  return (
    <header className="border-b border-neutral-200 bg-white">
      <div className="mx-auto flex max-w-4xl items-center justify-between gap-3 px-4 py-3">
        <Link href="/" className="inline-flex items-center gap-2 text-lg font-bold text-brand-700">
          <Building2 className="size-5 shrink-0" aria-hidden />
          <span>Maa Jagdamba PG</span>
        </Link>
        <span className="text-xs font-medium text-neutral-500">Information Portal</span>
      </div>
    </header>
  );
}
