import Link from 'next/link';
import { ChevronRight, ShieldCheck } from 'lucide-react';
import { AdminLogoutButton } from '@/components/admin/AdminExtractionPanel';

export interface BreadcrumbItem {
  label: string;
  href?: string;
}

export function AdminHeader({ breadcrumbs = [] }: { breadcrumbs?: BreadcrumbItem[] }) {
  return (
    <header className="border-b border-neutral-200 bg-white">
      <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3">
        <Link href="/admin" className="inline-flex items-center gap-2 text-lg font-bold text-brand-700">
          <ShieldCheck className="size-5 shrink-0" aria-hidden />
          <span>Maa Jagdamba PG</span>
          <span className="rounded bg-neutral-800 px-1.5 py-0.5 text-xs font-semibold text-white">Admin</span>
        </Link>
        <div className="flex items-center gap-3">
          <Link href="/" className="text-sm font-medium text-neutral-600 hover:text-neutral-900">
            Public Form
          </Link>
          <AdminLogoutButton />
        </div>
      </div>
      {breadcrumbs.length > 0 && (
        <nav aria-label="Breadcrumb" className="border-t border-neutral-100 bg-neutral-50/70">
          <ol className="mx-auto flex max-w-5xl flex-wrap items-center gap-1.5 px-4 py-2 text-sm text-neutral-600">
            {breadcrumbs.map((crumb, idx) => (
              <li key={`${crumb.label}-${idx}`} className="inline-flex items-center gap-1.5">
                {idx > 0 && <ChevronRight className="size-3.5 text-neutral-400" aria-hidden />}
                {crumb.href ? (
                  <Link href={crumb.href} className="font-medium text-brand-700 hover:underline">
                    {crumb.label}
                  </Link>
                ) : (
                  <span className="font-semibold text-neutral-900">{crumb.label}</span>
                )}
              </li>
            ))}
          </ol>
        </nav>
      )}
    </header>
  );
}
