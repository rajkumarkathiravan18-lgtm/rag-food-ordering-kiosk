import { cn } from '../../lib/utils';

export interface HBar { label: string; value: number; display: string; emphasis?: boolean; }

/** Labelled horizontal bars (one hue, magnitude only) drawn in SVG, so widths need no inline style. */
export function HBars({ bars, ariaLabel }: { bars: HBar[]; ariaLabel: string }) {
  const max = Math.max(1, ...bars.map((b) => b.value));
  return (
    <div className="grid gap-3" role="list" aria-label={ariaLabel}>
      {bars.map((b) => (
        <div key={b.label} role="listitem" className="grid gap-1">
          <div className="flex justify-between gap-2 text-sm">
            <span className="font-bold">{b.label}</span>
            <span className="num">{b.display}</span>
          </div>
          <svg viewBox="0 0 100 10" preserveAspectRatio="none" className="h-3 w-full" aria-hidden="true">
            <rect x="0" y="0" width="100" height="10" rx="4" className="fill-sunk" />
            <rect x="0" y="0" width={Math.max(0.5, (b.value / max) * 100)} height="10" rx="4" className={cn(b.emphasis ? 'fill-saffron' : 'fill-muted/60')} />
          </svg>
        </div>
      ))}
    </div>
  );
}
