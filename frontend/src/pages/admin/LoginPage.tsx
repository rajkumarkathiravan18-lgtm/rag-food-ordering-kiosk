import { useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { AnimatedInput } from '../../components/ui/AnimatedInput';
import { GradientButton } from '../../components/ui/GradientButton';
import { useAuth } from '../../context/AuthContext';
import { errorInfo } from '../../services/api';
import { authService } from '../../services/auth';
import { AuthShell } from './AuthShell';

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from;
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!email || !password) { setError('Enter your email and password.'); return; }
    setBusy(true);
    try {
      const user = await login(email.trim(), password);
      navigate(from ?? (user.role === 'staff' && user.store_id ? `/stores/${user.store_id}/orders` : '/dashboard'), { replace: true });
    } catch (err) {
      const info = errorInfo(err);
      setError(info.status === 401 || info.status === 400 ? 'Email or password is incorrect.' : info.detail);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell title="Sign in" subtitle="Manage your stores, menu, kiosks and orders.">
      <form className="grid gap-4" onSubmit={submit} noValidate>
        {error && <p className="warn" role="alert">{error}</p>}
        <AnimatedInput label="Email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        <AnimatedInput label="Password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        <GradientButton type="submit" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</GradientButton>
      </form>
      <div className="or">or</div>
      <a className="btn ghost" href={authService.googleUrl}>Continue with Google</a>
      <p className="text-center text-sm text-muted">New here? <Link to="/register" className="font-bold text-ink">Create an account</Link></p>
    </AuthShell>
  );
}
