import { useId } from 'react';
import { KB_KIND_LABEL } from '../../lib/kiosk';
import type { KnowledgeSource } from '../../types';

/** "From our info": the store knowledge the answer was based on. */
export function KnowledgeSources({ sources, title = 'From our info' }: { sources: KnowledgeSource[]; title?: string }) {
  const id = useId();
  if (!sources.length) return null;
  return (
    <section className="sources" aria-labelledby={id} data-testid="sources">
      <h3 id={id} className="eyebrow">{title}</h3>
      <ul>
        {sources.map((s) => (
          <li key={s.chunk_id} className="card source">
            <span className="kind">{KB_KIND_LABEL[s.kind] ?? 'Info'}</span>
            <b>{s.title}</b>
            <p>{s.snippet}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
