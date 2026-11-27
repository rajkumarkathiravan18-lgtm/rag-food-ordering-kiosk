import type { KnowledgeSource, Relevance, RelevanceScore } from '../../types';
import { Badge } from '../ui/Badge';

interface Props {
  relevance: Relevance | undefined;
  itemName: (id: number) => string | undefined;
  sources: KnowledgeSource[];
  /** Show the red Blocked banner here (the Knowledge page shows it above the answer instead). */
  showBanner?: boolean;
}

const f2 = (n: number | null | undefined) => (n == null ? '—' : n.toFixed(2));

/** Bar of p in [0,1] with the τ cut-off marked. SVG, so no inline styles. */
function ScoreBar({ p, tau, kept }: { p: number; tau: number; kept: boolean }) {
  const w = Math.max(0, Math.min(1, p)) * 100;
  const t = Math.max(0, Math.min(1, tau)) * 100;
  return (
    <svg viewBox="0 0 100 12" preserveAspectRatio="none" className="h-3 w-full" aria-hidden="true">
      <rect x="0" y="2" width="100" height="8" rx="4" className="fill-sunk" />
      <rect x="0" y="2" width={Math.max(0.5, w)} height="8" rx="4" className={kept ? 'fill-leaf' : 'fill-muted/50'} />
      <line x1={t} x2={t} y1="0" y2="12" className="stroke-ink" strokeWidth="0.8" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

function describe(s: RelevanceScore, itemName: Props['itemName'], sources: KnowledgeSource[]) {
  if (s.kind === 'item') return { title: itemName(s.id) ?? `Menu item #${s.id}`, snippet: null };
  const src = sources.find((x) => x.chunk_id === s.id);
  return src ? { title: src.title, snippet: src.snippet } : { title: `Knowledge passage #${s.id}`, snippet: null };
}

/** Admin view of Jev's calibrated relevance scores, like the Rag_with_Jev_AI Streamlit app. */
export function RelevanceView({ relevance: r, itemName, sources, showBanner = true }: Props) {
  if (!r || r.provider === 'none') {
    return <p className="hint" data-testid="jev-off">Jev not configured — add TYPESAFE_API_KEY to filter results by relevance.</p>;
  }
  return (
    <div className="grid gap-3" data-testid="jev-scores">
      {r.blocked && showBanner && <BlockedBanner />}
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-base">Jev score for each candidate</h3>
        <span className="num text-xs text-muted">{`${r.model ?? 'jev'} · τ ${f2(r.tau)} (kept when p ≥ τ)`}</span>
      </div>
      {r.scores.length ? (
        <ul className="m-0 grid list-none gap-2 p-0">
          {r.scores.map((s) => {
            const d = describe(s, itemName, sources);
            return (
              <li key={`${s.kind}-${s.id}`} className="grid gap-1 rounded-xl border border-line p-3" aria-label={`${s.label} ${d.title}: ${f2(s.p)}, ${s.kept ? 'kept' : 'dropped'}`}>
                <div className="flex flex-wrap items-center gap-2">
                  <code className="num rounded-md bg-ink px-1.5 py-0.5 text-xs text-bg">{s.label}</code>
                  <b className="min-w-0 flex-1 text-sm">{d.title}</b>
                  <span className="num text-sm">{f2(s.p)}</span>
                  <Badge tone={s.kept ? 'good' : 'neutral'}>{s.kept ? 'Kept' : 'Dropped'}</Badge>
                </div>
                {d.snippet && <p className="text-xs text-muted">{d.snippet}</p>}
                <ScoreBar p={s.p} tau={r.tau} kept={s.kept} />
              </li>
            );
          })}
        </ul>
      ) : <p className="hint">Jev had no candidates to score.</p>}
      <p className="num text-sm font-bold" data-testid="gates">{`Answerable: ${f2(r.answerable)} | Injection: ${f2(r.injection)}`}</p>
    </div>
  );
}

export function relevanceFilterLine(r: { provider: 'jev' | 'none'; model: string | null; tau: number } | undefined): string | null {
  if (!r) return null;
  return r.provider === 'jev' ? `Relevance filter: Jev (${r.model ?? 'jev-latest'}, τ ${r.tau})` : 'Relevance filter: off';
}

export function BlockedBanner() {
  return (
    <div className="rounded-xl bg-chili px-4 py-3 font-bold text-bg" role="alert">
      Blocked — the safety gate stopped this question, so no answer was generated.
    </div>
  );
}
