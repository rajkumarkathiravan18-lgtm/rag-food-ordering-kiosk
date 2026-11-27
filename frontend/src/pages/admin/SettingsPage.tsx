import { useState } from 'react';
import { PageWrapper } from '../../components/layout/PageWrapper';
import { GlassCard } from '../../components/ui/GlassCard';
import { applyTheme, readTheme, type Theme } from '../../lib/theme';
import { API_BASE } from '../../services/api';

const THEMES: [Theme, string][] = [['system', 'Match device'], ['light', 'Light'], ['dark', 'Dark']];

export function SettingsPage() {
  const [theme, setTheme] = useState<Theme>(readTheme);
  const [large, setLarge] = useState(() => document.documentElement.classList.contains('lg'));
  return (
    <PageWrapper title="Settings" subtitle="Preferences for this browser.">
      <GlassCard className="grid max-w-xl gap-5">
        <div className="grid gap-2">
          <span className="eyebrow" id="themeLbl">Appearance</span>
          <div className="seg" role="radiogroup" aria-labelledby="themeLbl">
            {THEMES.map(([t, l]) => (
              <button key={t} type="button" role="radio" aria-checked={theme === t} onClick={() => { applyTheme(t); setTheme(t); }}>{l}</button>
            ))}
          </div>
        </div>
        <div className="grid gap-2">
          <span className="eyebrow">Text size</span>
          <div className="chips">
            <button type="button" className="chip" aria-pressed={large} onClick={() => setLarge(document.documentElement.classList.toggle('lg'))}>Larger text</button>
          </div>
        </div>
        <div className="grid gap-1">
          <span className="eyebrow">API</span>
          <code className="num break-all text-sm">{API_BASE}</code>
        </div>
      </GlassCard>
    </PageWrapper>
  );
}
