import { cn } from '../../lib/utils';

interface TrackProps { value: number; max: number; over?: boolean; tone?: 'ink' | 'leaf'; label?: string; className?: string; }

/** Progress bar on a native <progress>, so its width needs no inline style. */
export function Track({ value, max, over, tone = 'ink', label, className }: TrackProps) {
  const safeMax = max > 0 ? max : 1;
  return (
    <progress
      className={cn('track', over && 'over', tone === 'leaf' && 'leaf', className)}
      value={Math.max(0, Math.min(value, safeMax))}
      max={safeMax}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    />
  );
}
