import { useNavigate } from 'react-router-dom';
import { PageWrapper } from '../../components/layout/PageWrapper';
import { GlassCard } from '../../components/ui/GlassCard';
import { GradientButton } from '../../components/ui/GradientButton';
import { useAuth } from '../../context/AuthContext';

export function ProfilePage() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  if (!user) return null;
  const rows: [string, string][] = [
    ['Name', user.full_name ?? '—'],
    ['Email', user.email],
    ['Role', user.role === 'owner' ? 'Owner' : 'Staff'],
    ['Store', user.store_id ? `#${user.store_id}` : 'All my stores'],
    ['Member since', new Date(user.created_at).toLocaleDateString('en-IN', { dateStyle: 'medium' })],
  ];
  return (
    <PageWrapper title="Profile">
      <GlassCard className="grid max-w-xl gap-4">
        <dl className="grid gap-3">
          {rows.map(([k, v]) => (
            <div key={k} className="flex justify-between gap-4 border-b border-line pb-2 last:border-0">
              <dt className="text-muted">{k}</dt><dd className="m-0 font-bold">{v}</dd>
            </div>
          ))}
        </dl>
        <GradientButton variant="ghost" onClick={async () => { await logout(); navigate('/login'); }}>Sign out</GradientButton>
      </GlassCard>
    </PageWrapper>
  );
}
