import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { GlassCard } from '../../components/ui/GlassCard';
import { MeshBackground } from '../../components/layout/MeshBackground';
import { PageWrapper } from '../../components/layout/PageWrapper';

export function AuthShell({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  return (
    <div className="grid min-h-screen place-items-center px-4 py-10">
      <MeshBackground />
      <PageWrapper className="w-full max-w-md">
        <Link to="/" className="logo justify-center text-ink no-underline" aria-label="Crunchbox">
          <i aria-hidden="true" />Crunchbox
        </Link>
        <GlassCard hover={false} className="grid gap-5 p-6 sm:p-8">
          <div className="grid gap-1">
            <h1 className="font-display text-3xl font-extrabold">{title}</h1>
            <p className="text-muted">{subtitle}</p>
          </div>
          {children}
        </GlassCard>
      </PageWrapper>
    </div>
  );
}
