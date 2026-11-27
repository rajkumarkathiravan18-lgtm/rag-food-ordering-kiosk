import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AnimatedInput } from '../../components/ui/AnimatedInput';
import { GradientButton } from '../../components/ui/GradientButton';
import { useAuth } from '../../context/AuthContext';
import { errorMessage } from '../../services/api';
import { AuthShell } from './AuthShell';

export function RegisterPage() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ full_name: '', email: '', password: '' });
  const [errors, setErrors] = useState<Partial<Record<keyof typeof form, string>>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const errs: typeof errors = {};
    if (!form.full_name.trim()) errs.full_name = 'Tell us your name.';
    if (!/^\S+@\S+\.\S+$/.test(form.email)) errs.email = 'Enter a valid email.';
    if (form.password.length < 8) errs.password = 'Use at least 8 characters.';
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setBusy(true);
    setError(null);
    try {
      await register({ ...form, email: form.email.trim(), full_name: form.full_name.trim() });
      navigate('/stores/new', { replace: true });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value });

  return (
    <AuthShell title="Create your account" subtitle="Set up your first store and kiosk in a few minutes.">
      <form className="grid gap-4" onSubmit={submit} noValidate>
        {error && <p className="warn" role="alert">{error}</p>}
        <AnimatedInput label="Your name" autoComplete="name" value={form.full_name} onChange={set('full_name')} error={errors.full_name} />
        <AnimatedInput label="Email" type="email" autoComplete="email" value={form.email} onChange={set('email')} error={errors.email} />
        <AnimatedInput label="Password" type="password" autoComplete="new-password" value={form.password} onChange={set('password')} error={errors.password} hint="At least 8 characters." />
        <GradientButton type="submit" disabled={busy}>{busy ? 'Creating…' : 'Create account'}</GradientButton>
      </form>
      <p className="text-center text-sm text-muted">Already have an account? <Link to="/login" className="font-bold text-ink">Sign in</Link></p>
    </AuthShell>
  );
}
