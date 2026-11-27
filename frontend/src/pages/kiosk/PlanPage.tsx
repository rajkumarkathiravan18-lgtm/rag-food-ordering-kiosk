import { useLocation } from 'react-router-dom';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { useKiosk } from '../../context/KioskContext';
import type { Step } from '../../context/kioskReducer';
import { useKioskNav } from '../../hooks/useKioskNav';
import { useRunPlan } from '../../hooks/useRunPlan';
import { BUDGET_CHIPS, EXAMPLES } from '../../lib/kiosk';
import { cn, rs } from '../../lib/utils';
import type { Goal } from '../../types';

const STEP_NAMES = ['Spend', 'People', 'Food goal'];
const GOALS: { g: Goal; title: string; sub: string }[] = [
  { g: 'any', title: 'No preference', sub: 'Best taste and value' },
  { g: 'protein', title: 'High protein', sub: 'Grilled picks, protein lassi. 35 g+ each' },
  { g: 'calorie', title: 'Lighter meal', sub: 'Stay under a calorie limit per person' },
];

export function PlanPage() {
  const { state, dispatch, config, showToast } = useKiosk();
  const { go } = useKioskNav();
  const runPlan = useRunPlan();
  const { step, budget, people, veg, goal, kcalCap, spice } = state;
  const gstPct = Math.round(config.store.gst_rate * 1000) / 10;

  const [budgetText, setBudgetText] = useState(String(budget));
  const [picked, setPicked] = useState<number | null>(null);
  const budgetRef = useRef<HTMLInputElement>(null);
  const textRef = useRef<HTMLTextAreaElement>(null);
  const headings = useRef<(HTMLHeadingElement | null)[]>([]);
  const focusStep = useRef(false);

  useEffect(() => {
    if (document.activeElement !== budgetRef.current) setBudgetText(String(budget));
  }, [budget]);

  // Opened from the start screen's search bar: put the cursor in the "just tell us" box.
  const location = useLocation();
  const wantsText = (location.state as { focusText?: boolean } | null)?.focusText === true;
  useEffect(() => {
    if (!wantsText) return;
    textRef.current?.scrollIntoView?.({ block: 'center' });
    textRef.current?.focus({ preventScroll: true });
  }, [wantsText]);

  useEffect(() => {
    if (!focusStep.current) return;
    focusStep.current = false;
    headings.current[step - 1]?.focus({ preventScroll: true });
  }, [step]);

  const bad = !(budget >= 200);
  const perHead = budget / people;

  const toStep = (s: Step) => {
    focusStep.current = true;
    dispatch({ type: 'setStep', step: s });
    window.scrollTo(0, 0);
  };
  const next = () => {
    if (step === 1 && bad) return;
    if (step < 3) toStep((step + 1) as Step);
    else void runPlan(null);
  };
  const back = () => {
    if (step > 1) toStep((step - 1) as Step);
    else go('home');
  };
  const say = () => {
    const t = state.planText.trim();
    if (!t) {
      textRef.current?.focus();
      showToast('Type your budget and group, or tap an example.');
      return;
    }
    void runPlan(t);
  };
  const onTextKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); say(); }
  };

  return (
    <section className="view" aria-labelledby="planH">
      <div className="planner">
        <div>
          <div className="eyebrow" data-testid="step-label">{`Step ${step} of 3 · ${STEP_NAMES[step - 1]}`}</div>
          <div className="progress mt-2" aria-hidden="true">
            {[1, 2, 3].map((k) => <i key={k} className={cn(k <= step && 'on')} />)}
          </div>
        </div>

        {step === 1 && (
          <div className="q">
            <h1 id="planH" tabIndex={-1} ref={(el) => { headings.current[0] = el; }}>How much would you like to spend?</h1>
            <p className="lede">Including GST. We&apos;ll make every rupee count.</p>
            <div className="mt-[18px] grid gap-3">
              <label className="sr" htmlFor="budget">Budget in rupees</label>
              <div className="money">
                <span aria-hidden="true">₹</span>
                <input
                  id="budget"
                  ref={budgetRef}
                  type="number"
                  inputMode="numeric"
                  min={200}
                  max={200000}
                  step={50}
                  value={budgetText}
                  onChange={(e) => { setBudgetText(e.target.value); dispatch({ type: 'setBudget', budget: +e.target.value || 0 }); }}
                  onKeyDown={(e) => { if (e.key === 'Enter') next(); }}
                />
              </div>
              <div className="chips">
                {BUDGET_CHIPS.map((v) => (
                  <button key={v} type="button" className="chip" aria-pressed={budget === v} onClick={() => { dispatch({ type: 'setBudget', budget: v }); setBudgetText(String(v)); }}>
                    {'₹' + v.toLocaleString('en-IN')}
                  </button>
                ))}
              </div>
              <p className={cn('hint', bad && 'bad')}>
                {bad ? 'Please enter at least ₹200.' : `Includes ${gstPct}% GST. That's about ${rs(budget / (1 + config.store.gst_rate))} worth of food.`}
              </p>
            </div>
            <div className="or mt-[26px]">or just tell us</div>
            <div className="card say mt-[14px]">
              <label htmlFor="q" className="eyebrow">Type it the way you&apos;d say it at the counter</label>
              <textarea
                id="q"
                ref={textRef}
                placeholder="Example: ₹1200, 4 of us, one is veg"
                value={state.planText}
                onChange={(e) => dispatch({ type: 'setPlanText', text: e.target.value })}
                onKeyDown={onTextKey}
              />
              <span className="hint" id="exLbl"><b>Not sure what to write?</b> Tap an example to use it, then change anything.</span>
              <div className="examples" role="group" aria-labelledby="exLbl">
                {EXAMPLES.map((x, i) => (
                  <button
                    key={x.who}
                    type="button"
                    className="ex"
                    aria-pressed={picked === i}
                    onClick={() => { dispatch({ type: 'setPlanText', text: x.text }); setPicked(i); textRef.current?.focus(); }}
                  >
                    <b>{x.who}</b>
                    <span>{`“${x.text}”`}</span>
                    <small>{picked === i ? '✓ Added above. Edit it or tap Plan it for me' : 'Tap to use'}</small>
                  </button>
                ))}
              </div>
              <div className="say-row">
                <span className="hint">We&apos;ll read the budget, people, veg count and goal from it.</span>
                <button type="button" className="btn primary" onClick={say}>Plan it for me</button>
              </div>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="q">
            <h1 id="planH" tabIndex={-1} ref={(el) => { headings.current[1] = el; }}>Who&apos;s eating?</h1>
            <p className="lede">So every person gets a main and a drink.</p>
            <div className="mt-[18px] grid gap-3">
              <div className="card counter">
                <div className="lbl"><b id="pLbl">People</b><span>Including you</span></div>
                <div className="stepper">
                  <button type="button" aria-label="One less person" disabled={people <= 1} onClick={() => dispatch({ type: 'setPeople', people: people - 1 })}>−</button>
                  <output aria-labelledby="pLbl" aria-live="polite">{people}</output>
                  <button type="button" aria-label="One more person" disabled={people >= 60} onClick={() => dispatch({ type: 'setPeople', people: people + 1 })}>+</button>
                </div>
              </div>
              <div className="card counter">
                <div className="lbl"><b id="vLbl">Vegetarians</b><span>They&apos;ll get veg mains only</span></div>
                <div className="stepper">
                  <button type="button" aria-label="One less vegetarian" disabled={veg <= 0} onClick={() => dispatch({ type: 'setVeg', veg: veg - 1 })}>−</button>
                  <output aria-labelledby="vLbl" aria-live="polite">{veg}</output>
                  <button type="button" aria-label="One more vegetarian" disabled={veg >= people} onClick={() => dispatch({ type: 'setVeg', veg: veg + 1 })}>+</button>
                </div>
              </div>
              <div className="chips">
                <button type="button" className="chip" aria-pressed={veg === people} onClick={() => dispatch({ type: 'setVeg', veg: people })}>Everyone is veg</button>
                <button type="button" className="chip" aria-pressed={veg === 0} onClick={() => dispatch({ type: 'setVeg', veg: 0 })}>Nobody is veg</button>
              </div>
              <p className="hint">
                {`${rs(perHead)} per person. ${perHead < 150 ? "That's tight. We'll focus on value combos." : perHead > 600 ? "That's generous. We won't make you spend it all." : 'A comfortable meal each.'}`}
              </p>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="q">
            <h1 id="planH" tabIndex={-1} ref={(el) => { headings.current[2] = el; }}>Any food goal?</h1>
            <p className="lede">Optional. We&apos;ll pick items to match.</p>
            <div className="goals mt-[18px]" role="radiogroup" aria-label="Food goal">
              {GOALS.map((x) => (
                <button key={x.g} type="button" className="goal" role="radio" aria-checked={goal === x.g} onClick={() => dispatch({ type: 'setGoal', goal: x.g })}>
                  <b>{x.title}</b><span>{x.sub}</span>
                </button>
              ))}
            </div>
            {goal === 'calorie' && (
              <div className="card counter mt-3">
                <div className="lbl"><b id="kLbl">Max calories per person</b><span>Food and drink together</span></div>
                <div className="stepper">
                  <button type="button" aria-label="50 fewer calories" onClick={() => dispatch({ type: 'setKcal', kcalCap: kcalCap - 50 })}>−</button>
                  <output aria-labelledby="kLbl">{kcalCap}</output>
                  <button type="button" aria-label="50 more calories" onClick={() => dispatch({ type: 'setKcal', kcalCap: kcalCap + 50 })}>+</button>
                </div>
              </div>
            )}
            <div className="mt-[18px]">
              <span className="eyebrow">Spice</span>
              <div className="chips mt-2">
                <button type="button" className="chip" aria-pressed={spice === 'love'} onClick={() => dispatch({ type: 'toggleSpice', spice: 'love' })}>Love spicy</button>
                <button type="button" className="chip" aria-pressed={spice === 'avoid'} onClick={() => dispatch({ type: 'toggleSpice', spice: 'avoid' })}>Not spicy</button>
              </div>
            </div>
          </div>
        )}

        <div className="plan-nav">
          <button type="button" className="btn ghost" onClick={back}>{step === 1 ? '← Start' : '← Back'}</button>
          <button type="button" className="btn primary" disabled={step === 1 && bad} onClick={next}>{step < 3 ? 'Next →' : 'Show my trays'}</button>
        </div>
      </div>
    </section>
  );
}
