import { Link } from 'react-router-dom';
import { PageWrapper } from '../../components/layout/PageWrapper';
import { AnimatedList } from '../../components/ui/AnimatedList';
import { GlassCard } from '../../components/ui/GlassCard';
import { Empty, ErrorNote, Loading } from '../../components/ui/States';
import { useStores } from '../../hooks/useAdmin';

export function StoresPage() {
  const q = useStores();
  return (
    <PageWrapper title="Stores" actions={<Link to="/stores/new" className="btn primary">+ New store</Link>}>
      {q.isPending && <Loading />}
      {q.isError && <ErrorNote error={q.error} onRetry={() => q.refetch()} />}
      {q.data && q.data.length === 0 && (
        <Empty title="No stores yet"><span>Create a store, load the demo menu, add a kiosk and you are live.</span></Empty>
      )}
      {q.data && q.data.length > 0 && (
        <AnimatedList className="sm:grid-cols-2 lg:grid-cols-3">
          {q.data.map((s) => (
            <Link key={s.id} to={`/stores/${s.id}`} className="block h-full text-ink no-underline">
              <GlassCard className="grid h-full gap-2">
                <span className="eyebrow">/k/{s.slug}</span>
                <h2 className="text-2xl">{s.name}</h2>
                <p className="text-sm text-muted">{`GST ${Math.round(s.gst_rate * 1000) / 10}% · idle reset ${s.idle_reset_seconds}s`}</p>
                <span className="mt-auto font-bold">Manage →</span>
              </GlassCard>
            </Link>
          ))}
        </AnimatedList>
      )}
    </PageWrapper>
  );
}
