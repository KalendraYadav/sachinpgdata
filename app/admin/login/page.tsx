import { redirect } from 'next/navigation';
import type { Metadata } from 'next';
import { AdminLoginForm } from '@/components/admin/AdminLoginForm';
import { isAdminAuthConfigured, isAdminAuthenticated } from '@/lib/admin-auth';

export const metadata: Metadata = { title: 'Admin Sign In' };
export const dynamic = 'force-dynamic';

export default async function AdminLoginPage() {
  if (await isAdminAuthenticated()) {
    redirect('/admin');
  }
  const configured = isAdminAuthConfigured();

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center px-4 py-8">
      <div className="mb-6 text-center">
        <p className="text-2xl font-bold text-brand-700">Maa Jagdamba PG</p>
        <p className="text-sm font-medium text-neutral-600">Internal Team Admin Panel</p>
      </div>
      <div className="rounded-xl border border-neutral-200 bg-white p-5 shadow-sm">
        <h1 className="mb-4 text-lg font-bold text-neutral-900">Sign in to Admin</h1>
        <AdminLoginForm configured={configured} />
      </div>
    </main>
  );
}
