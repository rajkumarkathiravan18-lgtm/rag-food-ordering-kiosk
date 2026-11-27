import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Loading } from '../../components/ui/States';
import { useAuth } from '../../context/AuthContext';
import { AuthShell } from './AuthShell';

/** Google callback lands here with #access_token=..&refresh_token=.. */
export function OAuthPage() {
  const { loginWithTokens } = useAuth();
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  const done = useRef(false);

  useEffect(() => {
    if (done.current) return;
    done.current = true;
    const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    const access = hash.get('access_token');
    const refresh = hash.get('refresh_token');
    window.history.replaceState(null, '', window.location.pathname);
    if (!access || !refresh) { setError(hash.get('error') ?? 'Google sign-in did not return a session.'); return; }
    loginWithTokens(access, refresh)
      .then((u) => navigate(u.role === 'staff' && u.store_id ? `/stores/${u.store_id}/orders` : '/dashboard', { replace: true }))
      .catch(() => setError('We could not finish signing you in. Please try again.'));
  }, [loginWithTokens, navigate]);

  return (
    <AuthShell title="Signing you in" subtitle="Finishing Google sign-in.">
      {error ? <><p className="warn" role="alert">{error}</p><Link to="/login" className="btn ghost">Back to sign in</Link></> : <Loading />}
    </AuthShell>
  );
}
