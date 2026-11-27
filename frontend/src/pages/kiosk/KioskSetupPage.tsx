import { useState, type FormEvent } from 'react';

interface Props { slug: string; error?: string | null; onSave: (key: string) => void; }

export const KEY_PATTERN = /^\d+\.\S{8,}$/;

export function KioskSetupPage({ slug, error, onSave }: Props) {
  const [value, setValue] = useState('');
  const [touched, setTouched] = useState(false);
  const trimmed = value.trim();
  const invalid = touched && !KEY_PATTERN.test(trimmed);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (!KEY_PATTERN.test(trimmed)) return;
    onSave(trimmed);
  };

  return (
    <div className="kiosk-root min-h-screen">
      <header className="bar">
        <div className="wrap">
          <span className="logo"><i aria-hidden="true" />Crunchbox</span>
        </div>
      </header>
      <main className="wrap kiosk-main">
        <section className="view max-w-[620px]" aria-labelledby="setupH">
          <div className="home-hero">
            <span className="eyebrow">Kiosk for “{slug}”</span>
            <h1 id="setupH" className="h-page">Set up this kiosk</h1>
            <p className="lede">Enter the device key from the Crunchbox admin (Stores → your store → Kiosks). It is saved on this screen only.</p>
          </div>
          {error && <p className="warn" role="alert">{error}</p>}
          <form className="card say" onSubmit={submit} noValidate>
            <div className="field">
              <label htmlFor="deviceKey">Device key</label>
              <input
                id="deviceKey"
                className="input num"
                value={value}
                onChange={(e) => setValue(e.target.value)}
                onBlur={() => setTouched(true)}
                placeholder="12.xxxxxxxxxxxxxxxx"
                autoComplete="off"
                spellCheck={false}
                aria-invalid={invalid}
                aria-describedby="keyHint"
              />
              <span id="keyHint" className={invalid ? 'err' : 'hint'}>
                {invalid ? 'That doesn’t look like a device key. It looks like 12.abc… (kiosk number, dot, secret).' : 'Format: kiosk number, a dot, then the secret.'}
              </span>
            </div>
            <div className="say-row">
              <span className="hint">You can also open the kiosk link from the admin, which fills this in.</span>
              <button type="submit" className="btn primary">Save and start</button>
            </div>
          </form>
        </section>
      </main>
    </div>
  );
}
