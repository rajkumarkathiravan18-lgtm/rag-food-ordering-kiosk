import { motion, useReducedMotion } from 'framer-motion';
import { useEffect, useRef, type ReactNode } from 'react';
import type { MenuSearchState } from '../../hooks/useMenuSearch';
import { guardrailsOf, piiRedacted, PII_LINE, filterChips } from '../../lib/kiosk';
import { KnowledgeSources } from './KnowledgeSources';
import { cn } from '../../lib/utils';
import type { Allergen, SearchFilters, SearchResult } from '../../types';

interface Props {
  search: Exclude<MenuSearchState, { status: 'idle' }>;
  results: SearchResult[];
  renderResult: (r: SearchResult) => ReactNode;
  onSuggestion: (q: string) => void;
  onRetry: () => void;
  onBack: () => void;
}

const FREE_FROM: Record<Allergen, string> = {
  milk: 'dairy', egg: 'egg', gluten: 'gluten', nuts: 'nuts', peanuts: 'peanuts',
  soy: 'soy', sesame: 'sesame', mustard: 'mustard', onion_garlic: 'onion or garlic',
};

/**
 * Says what the cards are. With an allergen or Jain filter the cards are the items that are
 * FREE of it, so "which items have nuts?" must not read as a list of items containing nuts.
 */
export function resultsHeading(filters: SearchFilters, query: string): string {
  if (filters.jain) return 'Jain-friendly picks';
  const words = filters.exclude_allergens.map((a) => FREE_FROM[a]);
  if (words.length) {
    const list = words.length > 1 ? `${words.slice(0, -1).join(', ')} or ${words[words.length - 1]}` : words[0];
    return `Picks without ${list}`;
  }
  return `Best matches for “${query}”`;
}

/** AI menu search answer: badge + answer, filter chips, reasoned results, "Try:" chips, back to the full menu. */
export function AnswerPanel({ search, results, renderResult, onSuggestion, onRetry, onBack }: Props) {
  const reduce = useReducedMotion();
  const h = useRef<HTMLHeadingElement>(null);
  const data = search.status === 'done' ? search.data : null;
  const sources = data?.sources ?? [];
  const answerOnly = !!data && data.results.length === 0 && sources.length > 0;
  const rel = data?.relevance;
  // Jev's gates (blocked / not found) come back as a normal answer: no duplicate "couldn't find" heading.
  const guards = guardrailsOf(data);
  const gated = !!data && (guards.blocked || (!!rel && (rel.blocked || (rel.provider === 'jev' && data.results.length === 0 && sources.length === 0))));

  useEffect(() => {
    if (data) h.current?.focus({ preventScroll: true });
  }, [data]);

  const back = <button type="button" className="btn ghost justify-self-start" onClick={onBack}>Back to full menu</button>;

  return (
    <div className="answer-wrap" aria-live="polite" aria-busy={search.status === 'loading'} data-testid="answer-panel">
      {search.status === 'loading' && (
        <p className="loading-msg"><span className="dots" aria-hidden="true"><i /><i /><i /></span><span>Finding the best matches…</span></p>
      )}
      {search.status === 'error' && (
        <div className="grid gap-3">
          <div className="note" role="alert">
            <b>NOTE</b>
            <span>{search.message} <button type="button" className="btn link" onClick={onRetry}>Try again</button></span>
          </div>
          {back}
        </div>
      )}
      {data && (
        <motion.section
          className="answer"
          aria-labelledby="ansH"
          initial={reduce ? false : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: reduce ? 0 : 0.18 }}
        >
          <h2 id="ansH" ref={h} tabIndex={-1}>
            {data.results.length ? resultsHeading(data.filters, search.query) : answerOnly ? `About “${search.query}”` : gated ? 'Our answer' : "We couldn't find that on today's menu."}
          </h2>
          {data.answer && (
            <div className="note"><b>{data.source === 'ai' ? 'AI' : 'TIP'}</b><span>{data.answer}</span></div>
          )}
          {rel?.provider === 'jev' && <p className="jev-line">Checked for relevance by Jev</p>}
          {piiRedacted(guards) && <p className="jev-line" data-testid="pii-line">{PII_LINE}</p>}
          <KnowledgeSources sources={sources} />
          {!answerOnly && !gated && (() => {
            const chips = filterChips(data.filters);
            return chips.length > 0 ? (
              <ul className="fchips" aria-label="What we looked for">
                {chips.map((c) => <li key={c.label} className={cn('fchip', c.relaxed && 'relaxed')}>{c.label}</li>)}
              </ul>
            ) : null;
          })()}
          {data.results.length > 0 && (
            results.length > 0
              ? <div className="menu-grid">{results.map(renderResult)}</div>
              : <p className="hint">These matches are hidden by Veg only or High protein. Turn a filter off to see them.</p>
          )}
          {data.suggestions.length > 0 && (
            <div className="try">
              <span className="eyebrow">Try:</span>
              <div className="chips">
                {data.suggestions.map((s) => <button key={s} type="button" className="chip" onClick={() => onSuggestion(s)}>{s}</button>)}
              </div>
            </div>
          )}
          {back}
        </motion.section>
      )}
    </div>
  );
}
