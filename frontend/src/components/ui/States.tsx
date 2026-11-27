import type { ReactNode } from 'react';
import { errorMessage } from '../../services/api';

export function Loading({ label = 'Loading…' }: { label?: string }) {
  return <p className="loading-msg py-6" aria-busy="true"><span className="dots" aria-hidden="true"><i /><i /><i /></span>{label}</p>;
}

export function ErrorNote({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  return (
    <div className="warn flex flex-wrap items-center justify-between gap-2" role="alert">
      <span>{errorMessage(error)}</span>
      {onRetry && <button type="button" className="btn link !min-h-0 !text-chili" onClick={onRetry}>Retry</button>}
    </div>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return <div className="card empty"><b className="text-ink">{title}</b>{children}</div>;
}
