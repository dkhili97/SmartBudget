import { MessageCircle, RefreshCw, Sparkles } from 'lucide-react';
import { useMemo, useState } from 'react';
import { GROUP_ORDER, GROUPS } from '../core/defaults';
import { computeMonth, monthHistory } from '../core/engine';
import { monthLabel } from '../core/format';
import { localInsights } from '../core/insights';
import { aiReady, monthReview, reviewFingerprint } from '../services/ai';
import { setAiReview } from '../state/actions';
import { openSheet, toast, useData, useUi } from '../state/store';
import { Bar, Button, Donut, Money, SectionTitle, useFmt } from '../ui/kit';
import { InsightCard } from './Home';

export function Insights() {
  const d = useData();
  const { month } = useUi();
  const f = useFmt();
  const m = computeMonth(d, month);
  const hist = useMemo(() => monthHistory(d, month, 6), [d, month]);
  const insights = useMemo(() => localInsights(d, month, (n) => f(n)), [d, month]);
  const top = [...m.envelopes].filter((r) => r.spent > 0 && r.env.group !== 'savings').sort((a, b) => b.spent - a.spent).slice(0, 6);
  const maxTop = top[0]?.spent || 1;

  return (
    <div className="space-y-3 pt-1">
      {m.health && <HealthCard />}

      <AiReviewCard />

      <button type="button" onClick={() => openSheet({ kind: 'assistant' })} className="card pressable flex w-full items-center gap-3 p-4 text-left">
        <span className="grid h-11 w-11 place-items-center rounded-2xl bg-accent-soft text-accent">
          <MessageCircle className="h-5 w-5" />
        </span>
        <div className="flex-1">
          <div className="font-semibold">Poser une question</div>
          <div className="text-[13px] text-muted">« Puis-je acheter un téléphone à 900 ? »</div>
        </div>
      </button>

      <SectionTitle>Répartition du mois</SectionTitle>
      <div className="card flex items-center gap-5 p-5">
        <Donut size={128} stroke={16} segments={GROUP_ORDER.map((g) => ({ value: m.groups.find((x) => x.group === g)!.spent, color: GROUPS[g].color }))}>
          <div>
            <div className="text-[11px] text-muted">Total</div>
            <Money value={m.consumption + m.saved} compact className="text-sm font-semibold" />
          </div>
        </Donut>
        <div className="flex-1 space-y-2.5">
          {m.groups.map((g) => {
            const total = m.consumption + m.saved;
            const share = total > 0 ? g.spent / total : 0;
            return (
              <div key={g.group}>
                <div className="flex items-center justify-between text-sm">
                  <span className="flex items-center gap-2">
                    <span className="h-2.5 w-2.5 rounded-full" style={{ background: GROUPS[g.group].color }} />
                    {GROUPS[g.group].label}
                  </span>
                  <span className="num font-semibold">{Math.round(share * 100)} %</span>
                </div>
                <div className="text-[12px] text-muted">
                  <Money value={g.spent} /> · cible {m.plan.ratios[g.group]} %
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <SectionTitle>6 derniers mois</SectionTitle>
      <TrendChart hist={hist} />

      {m.phase !== 'future' && m.dailyCumulative.length > 0 && (
        <>
          <SectionTitle>Rythme du mois</SectionTitle>
          <PaceChart cumulative={m.dailyCumulative} budget={m.envelopes.filter((r) => r.env.group !== 'savings').reduce((s, r) => s + r.budget, 0)} upTo={m.dayIndex} />
        </>
      )}

      {top.length > 0 && (
        <>
          <SectionTitle>Où va l’argent</SectionTitle>
          <div className="card space-y-3 p-4">
            {top.map((r) => (
              <button key={r.env.id} type="button" className="block w-full text-left" onClick={() => openSheet({ kind: 'envelope-detail', envelopeId: r.env.id })}>
                <div className="mb-1 flex justify-between text-sm">
                  <span className="truncate">
                    {r.env.icon} {r.env.name}
                  </span>
                  <Money value={r.spent} className="font-semibold" />
                </div>
                <Bar value={r.spent / maxTop} color={`var(--${r.env.group})`} height={6} />
              </button>
            ))}
          </div>
        </>
      )}

      {insights.length > 0 && (
        <>
          <SectionTitle>Observations</SectionTitle>
          <div className="space-y-2">
            {insights.map((i) => (
              <InsightCard key={i.id} insight={i} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function HealthCard() {
  const d = useData();
  const { month } = useUi();
  const m = computeMonth(d, month);
  const h = m.health!;
  const color = h.score >= 80 ? 'var(--good)' : h.score >= 62 ? 'var(--savings)' : h.score >= 42 ? 'var(--warn)' : 'var(--bad)';
  const parts = [
    { label: 'Respect des enveloppes', v: h.parts.adherence, max: 40 },
    { label: 'Épargne', v: h.parts.savings, max: 25 },
    { label: 'Rythme de dépense', v: h.parts.pace, max: 20 },
    { label: 'Réserve de sécurité', v: h.parts.buffer, max: 15 },
  ];
  return (
    <section className="card p-5">
      <div className="flex items-center gap-5">
        <Donut size={104} stroke={11} segments={[{ value: h.score, color }, { value: 100 - h.score, color: 'transparent' }]}>
          <div>
            <div className="title text-3xl leading-none">{h.score}</div>
            <div className="text-[11px] text-muted">/ 100</div>
          </div>
        </Donut>
        <div className="flex-1">
          <div className="text-sm text-muted">Santé financière</div>
          <div className="title text-2xl" style={{ color }}>
            {h.label}
          </div>
          <div className="mt-1 text-[13px] text-ink-2">
            Taux d’épargne {Math.round(m.savingsRate * 100)} %{m.pace !== null && m.phase === 'current' ? ` · rythme ${Math.round(m.pace * 100)} %` : ''}
          </div>
        </div>
      </div>
      <div className="mt-4 space-y-2.5">
        {parts.map((p) => (
          <div key={p.label}>
            <div className="mb-1 flex justify-between text-[13px]">
              <span className="text-ink-2">{p.label}</span>
              <span className="num font-semibold">
                {p.v}/{p.max}
              </span>
            </div>
            <Bar value={p.v / p.max} color={color} height={5} />
          </div>
        ))}
      </div>
    </section>
  );
}

function AiReviewCard() {
  const d = useData();
  const { month } = useUi();
  const [busy, setBusy] = useState(false);
  const cached = d.aiReviews[month];
  const fp = reviewFingerprint(d, month);
  const stale = cached && cached.key !== fp;
  const ready = aiReady(d);

  const run = async () => {
    setBusy(true);
    try {
      const review = await monthReview(d, month);
      setAiReview(month, { key: fp, at: new Date().toISOString(), review });
    } catch (e: any) {
      toast(e?.message || 'Bilan IA impossible', { tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  if (!ready)
    return (
      <section className="card flex items-center gap-3 p-4">
        <span className="grid h-11 w-11 place-items-center rounded-2xl bg-accent-soft text-accent">
          <Sparkles className="h-5 w-5" />
        </span>
        <div className="flex-1">
          <div className="font-semibold">Bilan IA du mois</div>
          <div className="text-[13px] text-muted">Ajoutez votre clé Gemini gratuite pour l’activer.</div>
        </div>
        <Button variant="soft" onClick={() => openSheet({ kind: 'settings', page: 'ai' })}>
          Activer
        </Button>
      </section>
    );

  return (
    <section className="card p-5">
      <div className="flex items-center gap-2">
        <Sparkles className="h-5 w-5 text-accent" />
        <div className="title flex-1 text-[17px]">Bilan IA · {monthLabel(month)}</div>
        {cached && (
          <button type="button" aria-label="Régénérer" onClick={run} disabled={busy} className={`text-muted ${busy ? 'anim-spin' : ''}`}>
            <RefreshCw className="h-4 w-4" />
          </button>
        )}
      </div>
      {cached ? (
        <div className="mt-3 space-y-3 text-[14px]">
          <div className="title text-lg">{cached.review.headline}</div>
          <p className="text-ink-2">{cached.review.summary}</p>
          <ReviewList title="Points forts" items={cached.review.wins} color="var(--good)" />
          <ReviewList title="À surveiller" items={cached.review.watch} color="var(--warn)" />
          <ReviewList title="Actions conseillées" items={cached.review.tips} color="var(--accent)" />
          {stale && (
            <button type="button" onClick={run} className="text-[13px] font-semibold text-accent">
              Vos données ont changé — mettre à jour le bilan
            </button>
          )}
        </div>
      ) : (
        <>
          <p className="mt-2 text-sm text-ink-2">Un résumé clair de votre mois avec 3 actions concrètes, calculé sur vos vrais chiffres.</p>
          <Button variant="primary" full className="mt-3" loading={busy} onClick={run}>
            Générer le bilan
          </Button>
        </>
      )}
    </section>
  );
}

function ReviewList({ title, items, color }: { title: string; items: string[]; color: string }) {
  if (!items?.length) return null;
  return (
    <div>
      <div className="mb-1 text-[13px] font-semibold" style={{ color }}>
        {title}
      </div>
      <ul className="space-y-1">
        {items.map((t, i) => (
          <li key={i} className="flex gap-2">
            <span className="mt-[0.55em] h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: color }} />
            <span>{t}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function TrendChart({ hist }: { hist: ReturnType<typeof monthHistory> }) {
  const f = useFmt();
  const max = Math.max(1, ...hist.map((h) => Math.max(h.base, h.consumption + h.saved)));
  const H = 140;
  return (
    <div className="card p-4">
      <div className="flex h-[170px] items-end gap-2">
        {hist.map((h) => {
          const spentH = (h.consumption / max) * H;
          const savedH = (Math.max(0, h.saved) / max) * H;
          const incH = (h.base / max) * H;
          return (
            <div key={h.ym} className="flex flex-1 flex-col items-center gap-1" title={`${monthLabel(h.ym)} : revenu ${f(h.base)}, dépensé ${f(h.consumption)}, épargné ${f(h.saved)}`}>
              <div className="relative flex w-full items-end justify-center" style={{ height: H }}>
                <div className="absolute bottom-0 w-full rounded-lg border border-dashed border-line" style={{ height: incH }} />
                <div className="relative flex w-3/5 flex-col justify-end overflow-hidden rounded-md">
                  <div style={{ height: savedH, background: 'var(--savings)' }} />
                  <div style={{ height: spentH, background: 'var(--wants)' }} />
                </div>
              </div>
              <div className="text-[11px] font-medium text-muted">{monthLabel(h.ym, true)}</div>
            </div>
          );
        })}
      </div>
      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-muted">
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm" style={{ background: 'var(--wants)' }} /> Dépensé
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm" style={{ background: 'var(--savings)' }} /> Épargné
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm border border-dashed border-muted" /> Revenu
        </span>
      </div>
    </div>
  );
}

function PaceChart({ cumulative, budget, upTo }: { cumulative: number[]; budget: number; upTo: number }) {
  const W = 320;
  const H = 120;
  const n = cumulative.length;
  const shown = cumulative.slice(0, Math.max(1, upTo));
  const max = Math.max(budget, ...shown, 1);
  const x = (i: number) => (i / Math.max(1, n - 1)) * W;
  const y = (v: number) => H - (v / max) * H;
  const path = shown.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  const last = shown[shown.length - 1] || 0;
  return (
    <div className="card p-4">
      <svg viewBox={`0 0 ${W} ${H + 4}`} className="h-36 w-full" preserveAspectRatio="none" role="img" aria-label="Dépenses cumulées comparées au rythme prévu">
        <line x1={0} y1={y(0)} x2={W} y2={y(budget)} stroke="var(--muted)" strokeDasharray="4 4" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
        <line x1={0} y1={y(budget)} x2={W} y2={y(budget)} stroke="var(--line)" strokeWidth="1" vectorEffect="non-scaling-stroke" />
        <path d={path} fill="none" stroke={last > (budget * upTo) / n * 1.1 ? 'var(--warn)' : 'var(--accent)'} strokeWidth="2.5" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
      </svg>
      <div className="mt-2 flex justify-between text-[12px] text-muted">
        <span>— Dépenses cumulées</span>
        <span>- - Rythme prévu jusqu’à <Money value={budget} /></span>
      </div>
    </div>
  );
}
