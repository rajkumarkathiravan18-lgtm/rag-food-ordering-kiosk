import { useEffect, useRef, useState } from 'react';
import { BackButton } from '../../components/kiosk/BackButton';
import { Modal } from '../../components/kiosk/Modal';
import { TrayCard } from '../../components/kiosk/TrayCard';
import { useKiosk } from '../../context/KioskContext';
import type { Step } from '../../context/kioskReducer';
import { useFocusOnMount } from '../../hooks/useFocusOnMount';
import { useKioskNav } from '../../hooks/useKioskNav';
import { useRunPlan } from '../../hooks/useRunPlan';
import { goalText, guardrailsOf, piiRedacted, PII_LINE } from '../../lib/kiosk';
import { rs } from '../../lib/utils';
import { kioskService } from '../../services/kiosk';
import type { Tray } from '../../types';

export function TraysPage() {
  const { state, dispatch, showToast } = useKiosk();
  const { go, pathFor } = useKioskNav();
  const runPlan = useRunPlan();
  const h = useRef<HTMLHeadingElement>(null);
  const [pending, setPending] = useState<{ tray: Tray; index: number } | null>(null);
  useFocusOnMount(h);

  const { plan, planStatus, budget, people, veg, goal, kcalCap } = state;

  // Opening the trays screen without a plan (e.g. a reload) asks the server for one with the current answers.
  useEffect(() => {
    if (!plan && planStatus === 'idle') void runPlan(null, { navigate: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const change = (step: Step) => { dispatch({ type: 'setStep', step }); go('plan'); };

  const apply = (tray: Tray, index: number, mode: 'replace' | 'add') => {
    setPending(null);
    dispatch({ type: 'applyTray', lines: tray.lines, mode, planId: plan?.plan_id ?? null });
    if (plan) kioskService.choose(plan.plan_id, index).catch(() => undefined);
    go('review');
    showToast(`${tray.title} added. Change anything you like.`, { path: pathFor('review') });
  };
  const choose = (tray: Tray, index: number) => {
    if (!state.cart.length) apply(tray, index, 'replace');
    else setPending({ tray, index });
  };

  const chips: [string, Step][] = [
    [rs(budget), 1],
    [`${people} ${people === 1 ? 'person' : 'people'} · ${veg} veg`, 2],
    [goalText(goal, kcalCap), 3],
  ];
  const loading = planStatus === 'loading' || (!plan && planStatus === 'idle');
  const anyRecommended = plan?.trays.some((t) => t.recommended) ?? false;

  return (
    <section className="view" aria-labelledby="tH">
      <div className="grid gap-2.5">
        <BackButton />
        <h1 id="tH" ref={h} tabIndex={-1} className="h-page">Your trays</h1>
        <div className="summary">
          {chips.map(([txt, step]) => (
            <button key={step} type="button" className="sumchip" aria-label={`${txt}. Change`} onClick={() => change(step)}>
              <span>{txt}</span><small>Change</small>
            </button>
          ))}
        </div>
      </div>
      <div className="grid gap-2.5">
        {loading && (
          <div className="loading-msg"><span className="dots" aria-hidden="true"><i /><i /><i /></span><span>Building 3 trays that fit your budget…</span></div>
        )}
        {planStatus === 'error' && (
          <div className="note" role="alert">
            <b>NOTE</b>
            <span>{state.planError} <button type="button" className="btn link" onClick={() => void runPlan(null, { navigate: false })}>Try again</button></span>
          </div>
        )}
        {plan && !loading && plan.note && (
          <div className="note"><b>{plan.source === 'ai' ? 'AI' : 'TIP'}</b><span>{plan.note}</span></div>
        )}
        {plan && !loading && piiRedacted(guardrailsOf(plan)) && <p className="jev-line !mt-0" data-testid="pii-line">{PII_LINE}</p>}
        {plan && !loading && plan.tight_budget && (
          <div className="note">
            <b>NOTE</b>
            <span>
              {`${rs(budget)} is tight for ${people} people${goal !== 'any' ? ' with this food goal' : ''}. Items marked ! aren't fully covered. `}
              <button type="button" className="btn link" onClick={() => change(1)}>Change budget</button>
            </span>
          </div>
        )}
      </div>
      <div className="trays" aria-live="polite" aria-busy={loading}>
        {loading
          ? [0, 1, 2].map((i) => <div key={i} className="skel" data-testid="tray-skeleton" />)
          : plan?.trays.map((t, i) => (
              <TrayCard
                key={`${plan.plan_id}-${i}`}
                tray={t}
                recommended={anyRecommended ? t.recommended : i === 0}
                budget={budget}
                goal={goal}
                kcalCap={kcalCap}
                onChoose={() => choose(t, i)}
              />
            ))}
      </div>
      <p className="hint text-center">
        Not quite right? <button type="button" className="btn link" onClick={() => go('menu')}>Build your own from the menu</button>
      </p>
      {pending && (
        <Modal
          title="You already have items in your order"
          body="Do you want to replace them with this tray, or add the tray on top?"
          onClose={() => setPending(null)}
          actions={[
            { label: 'Cancel', variant: 'ghost', onClick: () => setPending(null) },
            { label: 'Add to order', onClick: () => apply(pending.tray, pending.index, 'add') },
            { label: 'Replace', variant: 'primary', onClick: () => apply(pending.tray, pending.index, 'replace') },
          ]}
        />
      )}
    </section>
  );
}
