import { GUARDRAIL_LABEL, GUARDRAIL_TONE, type GuardrailTone } from '../../lib/kiosk';
import { cn } from '../../lib/utils';
import type { Guardrails } from '../../types';

const TONE: Record<GuardrailTone, string> = {
  bad: 'bg-chili text-bg',
  warn: 'bg-saffron text-saffron-ink',
  neutral: 'bg-sunk text-ink',
};

/** "Guardrails" row for the admin preview: one plain-language pill per input/output flag. */
export function GuardrailPills({ guardrails: g }: { guardrails: Guardrails }) {
  const flags = [...g.input.map((f) => ({ f, where: 'question' })), ...g.output.map((f) => ({ f, where: 'answer' }))];
  return (
    <div className="flex flex-wrap items-center gap-2" data-testid="guardrails">
      <span className="eyebrow">Guardrails</span>
      <ul className="m-0 flex list-none flex-wrap gap-1.5 p-0" aria-label="Guardrail checks">
        {flags.length ? flags.map(({ f, where }) => (
          <li key={`${where}-${f}`} className={cn('rounded-lg px-2.5 py-1 text-xs font-bold', TONE[GUARDRAIL_TONE[f] ?? 'neutral'])} title={`On the ${where}`}>
            {GUARDRAIL_LABEL[f] ?? f}
          </li>
        )) : <li className={cn('rounded-lg px-2.5 py-1 text-xs font-bold', TONE.neutral)}>{GUARDRAIL_LABEL.none}</li>}
      </ul>
    </div>
  );
}
