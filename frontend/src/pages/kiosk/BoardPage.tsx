import { useQuery } from '@tanstack/react-query';
import { useParams } from 'react-router-dom';
import { boardService } from '../../services/kiosk';

/** Counter TV: public, polls every 5 s. */
export function BoardPage() {
  const { slug = '' } = useParams();
  const q = useQuery({
    queryKey: ['board', slug],
    queryFn: () => boardService.get(slug),
    refetchInterval: 5000,
    refetchIntervalInBackground: true,
  });
  const preparing = q.data?.preparing ?? [];
  const ready = q.data?.ready ?? [];
  return (
    <div className="kiosk-root min-h-screen">
      <header className="bar">
        <div className="wrap">
          <span className="logo"><i aria-hidden="true" />Crunchbox</span>
          <span className="ml-auto font-bold">Order status</span>
        </div>
      </header>
      <main className="wrap kiosk-main !pb-10">
        {q.isError && <p className="warn mb-4" role="alert">Can’t reach the kitchen right now. Retrying…</p>}
        <div className="board">
          <section className="card board-col" aria-labelledby="bPrep">
            <h2 id="bPrep" className="text-3xl">Preparing</h2>
            <div className="board-tokens" aria-live="polite">
              {preparing.length ? preparing.map((t) => <span key={t} className="num">{t}</span>) : <p className="hint">No orders in the kitchen.</p>}
            </div>
          </section>
          <section className="card board-col ready" aria-labelledby="bReady">
            <h2 id="bReady" className="text-3xl text-leaf">Ready to collect</h2>
            <div className="board-tokens" aria-live="polite">
              {ready.length ? ready.map((t) => <span key={t} className="num">{t}</span>) : <p className="hint">Nothing waiting yet.</p>}
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
