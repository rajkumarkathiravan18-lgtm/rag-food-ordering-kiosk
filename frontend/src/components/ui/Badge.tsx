import type { ReactNode } from 'react';
import { cn } from '../../lib/utils';

const TONES = {
  neutral: 'bg-sunk text-muted',
  good: 'bg-leaf-soft text-leaf',
  warn: 'bg-saffron-soft text-ink',
  bad: 'bg-chili/10 text-chili',
};

export function Badge({ tone = 'neutral', children }: { tone?: keyof typeof TONES; children: ReactNode }) {
  return <span className={cn('inline-flex items-center rounded-lg px-2 py-0.5 text-xs font-bold', TONES[tone])}>{children}</span>;
}
