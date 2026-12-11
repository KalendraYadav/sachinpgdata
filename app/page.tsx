import { PublicHeader } from '@/components/collection/PublicHeader';
import { LandingClient } from '@/components/collection/LandingClient';

export default function HomePage() {
  return (
    <div className="min-h-dvh">
      <PublicHeader />
      <main className="mx-auto max-w-4xl px-4 py-6">
        <LandingClient />
      </main>
    </div>
  );
}
