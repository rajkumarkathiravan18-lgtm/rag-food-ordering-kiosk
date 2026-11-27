import type { KioskCreated } from '../../types';
import { CopyButton } from './CopyButton';

/** The device key is shown exactly once, with the ready-made kiosk link. */
export function KeyReveal({ kiosk, slug, onDone }: { kiosk: KioskCreated; slug: string; onDone: () => void }) {
  const url = `${window.location.origin}/k/${slug}?key=${encodeURIComponent(kiosk.device_key)}`;
  return (
    <div className="grid gap-3 rounded-kiosk border-2 border-saffron bg-saffron-soft p-4" role="alert">
      <b>{`Device key for “${kiosk.name}”. Copy it now — it won’t be shown again.`}</b>
      <div className="flex flex-wrap items-center gap-2">
        <code className="num min-w-0 flex-1 break-all rounded-lg bg-surface px-3 py-2 text-sm" data-testid="device-key">{kiosk.device_key}</code>
        <CopyButton text={kiosk.device_key} label="Copy key" />
      </div>
      <span className="text-sm text-muted">Open this link on the kiosk screen to set it up in one step:</span>
      <div className="flex flex-wrap items-center gap-2">
        <code className="num min-w-0 flex-1 break-all rounded-lg bg-surface px-3 py-2 text-sm">{url}</code>
        <CopyButton text={url} label="Copy link" />
      </div>
      <button type="button" className="btn sm justify-self-start" onClick={onDone}>I’ve saved it</button>
    </div>
  );
}
