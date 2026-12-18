import { Loader2, X } from 'lucide-react';
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { formatMoney } from '../core/format';
import { closeSheet, useData } from '../state/store';

// ---------------------------------------------------------------------------
// Money
// ---------------------------------------------------------------------------

export function useFmt() {
  const d = useData();
  const { currency, hideAmounts } = d.settings;
  return (n: number, opts: { compact?: boolean; sign?: boolean; reveal?: boolean } = {}) =>
    hideAmounts && !opts.reveal ? '•••' : formatMoney(n, currency, opts);
}

export function Money({ value, className = '', sign, compact, tone }: { value: number; className?: string; sign?: boolean; compact?: boolean; tone?: 'auto' }) {
  const f = useFmt();
  const color = tone === 'auto' ? (value < -0.0005 ? 'text-bad' : '') : '';
  return <span className={`num ${color} ${className}`}>{f(value, { sign, compact })}</span>;
}

// ---------------------------------------------------------------------------
// Buttons
// ---------------------------------------------------------------------------

type BtnVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'soft';

export function Button({
  children,
  onClick,
  variant = 'secondary',
  className = '',
  disabled,
  loading,
  type = 'button',
  icon,
  full,
}: {
  children?: ReactNode;
  onClick?: () => void;
  variant?: BtnVariant;
  className?: string;
  disabled?: boolean;
  loading?: boolean;
  type?: 'button' | 'submit';
  icon?: ReactNode;
  full?: boolean;
}) {
  const styles: Record<BtnVariant, string> = {
    primary: 'bg-accent text-on-accent font-semibold',
    secondary: 'bg-surface-2 text-ink font-medium',
    soft: 'bg-accent-soft text-accent font-semibold',
    ghost: 'bg-transparent text-ink-2 font-medium',
    danger: 'bg-bad-soft text-bad font-semibold',
  };
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled || loading}
      className={`pressable inline-flex min-h-11 items-center justify-center gap-2 rounded-2xl px-4 py-2.5 text-[15px] disabled:opacity-45 ${styles[variant]} ${full ? 'w-full' : ''} ${className}`}
    >
      {loading ? <Loader2 className="anim-spin h-4 w-4" /> : icon}
      {children}
    </button>
  );
}

export function IconButton({ children, onClick, label, className = '' }: { children: ReactNode; onClick?: () => void; label: string; className?: string }) {
  return (
    <button type="button" aria-label={label} title={label} onClick={onClick} className={`pressable grid h-10 w-10 place-items-center rounded-full text-ink-2 hover:bg-surface-2 ${className}`}>
      {children}
    </button>
  );
}

export function Spinner({ className = 'h-5 w-5' }: { className?: string }) {
  return <Loader2 className={`anim-spin text-muted ${className}`} />;
}

// ---------------------------------------------------------------------------
// Bottom sheet
// ---------------------------------------------------------------------------

export function Sheet({ title, children, footer, onClose = closeSheet, tall }: { title?: ReactNode; children: ReactNode; footer?: ReactNode; onClose?: () => void; tall?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current?.querySelector<HTMLElement>('[data-autofocus]');
    if (el) setTimeout(() => el.focus(), 260);
  }, []);
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center" role="dialog" aria-modal="true">
      <div className="anim-fade absolute inset-0 bg-[var(--scrim)]" onClick={onClose} />
      <div
        ref={ref}
        className={`anim-sheet relative flex w-full max-w-xl flex-col rounded-t-[26px] bg-surface shadow-[var(--shadow)] ${tall ? 'h-[92dvh]' : 'max-h-[92dvh]'}`}
        style={{ paddingBottom: 'var(--safe-bottom)' }}
      >
        <div className="flex items-center gap-2 px-5 pb-2 pt-3">
          <div className="absolute left-1/2 top-2 h-1 w-10 -translate-x-1/2 rounded-full bg-line" />
          <div className="title min-w-0 flex-1 pt-2 text-lg">{title}</div>
          <IconButton label="Fermer" onClick={onClose} className="mt-1 -mr-2">
            <X className="h-5 w-5" />
          </IconButton>
        </div>
        <div className="scroll-area flex-1 px-5 pb-4">{children}</div>
        {footer && <div className="border-t border-line px-5 py-3">{footer}</div>}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Form controls
// ---------------------------------------------------------------------------

export function Label({ children, hint }: { children: ReactNode; hint?: ReactNode }) {
  return (
    <div className="mb-1.5 mt-4 flex items-baseline justify-between gap-2 text-[13px] font-semibold text-ink-2">
      <span>{children}</span>
      {hint && <span className="font-normal text-muted">{hint}</span>}
    </div>
  );
}

export function parseAmount(s: string): number {
  const v = parseFloat(String(s).replace(/\s/g, '').replace(',', '.'));
  return isFinite(v) ? v : 0;
}

/** Amount input that accepts commas, simple maths (12+3,5) and keeps a numeric keyboard. */
export function AmountInput({ value, onChange, autoFocus, big, placeholder = '0' }: { value: string; onChange: (v: string) => void; autoFocus?: boolean; big?: boolean; placeholder?: string }) {
  const d = useData();
  return (
    <div className={`flex items-center gap-2 rounded-2xl bg-surface-2 px-4 ${big ? 'py-3' : 'py-2'}`}>
      <input
        data-autofocus={autoFocus ? '' : undefined}
        autoFocus={autoFocus}
        inputMode="decimal"
        enterKeyHint="done"
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value.replace(/[^0-9.,+\-*/ ]/g, ''))}
        onBlur={() => {
          if (/[+\-*/]/.test(value.slice(1))) {
            const r = evalMath(value);
            if (r !== null) onChange(String(r).replace('.', ','));
          }
        }}
        className={`num w-full min-w-0 bg-transparent font-semibold outline-none ${big ? 'text-4xl' : 'text-xl'}`}
      />
      <span className="text-muted">{d.settings.currency}</span>
    </div>
  );
}

export function evalMath(expr: string): number | null {
  const clean = expr.replace(/,/g, '.').replace(/\s/g, '');
  if (!/^[0-9.+\-*/]+$/.test(clean)) return null;
  try {
    const tokens = clean.match(/(\d+\.?\d*|\.\d+|[+\-*/])/g) || [];
    // two-pass: * / then + -
    const stack: (number | string)[] = [];
    for (const t of tokens) {
      const prev = stack[stack.length - 1];
      if (typeof prev === 'string' && (prev === '*' || prev === '/') && !isNaN(Number(t))) {
        stack.pop();
        const a = stack.pop() as number;
        stack.push(prev === '*' ? a * Number(t) : a / Number(t));
      } else stack.push(isNaN(Number(t)) ? t : Number(t));
    }
    let acc = Number(stack[0]) || 0;
    for (let i = 1; i < stack.length; i += 2) {
      const op = stack[i];
      const v = Number(stack[i + 1]) || 0;
      acc = op === '+' ? acc + v : op === '-' ? acc - v : acc;
    }
    return Math.round(acc * 1000) / 1000;
  } catch {
    return null;
  }
}

export function TextInput(props: React.InputHTMLAttributes<HTMLInputElement> & { autoFocusSheet?: boolean }) {
  const { autoFocusSheet, className = '', ...rest } = props;
  return <input {...rest} data-autofocus={autoFocusSheet ? '' : undefined} className={`field ${className}`} />;
}

export function Select({ value, onChange, children, className = '' }: { value: string; onChange: (v: string) => void; children: ReactNode; className?: string }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} className={`field appearance-none ${className}`}>
      {children}
    </select>
  );
}

export function Toggle({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: ReactNode; hint?: ReactNode }) {
  return (
    <button type="button" onClick={() => onChange(!checked)} className="flex w-full items-center gap-3 py-3 text-left" role="switch" aria-checked={checked}>
      <div className="min-w-0 flex-1">
        <div className="font-medium">{label}</div>
        {hint && <div className="text-[13px] text-muted">{hint}</div>}
      </div>
      <span className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${checked ? 'bg-accent' : 'bg-line'}`}>
        <span className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-transform ${checked ? 'translate-x-6' : 'translate-x-1'}`} />
      </span>
    </button>
  );
}

export function Segmented<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: Array<{ value: T; label: ReactNode }> }) {
  return (
    <div className="flex rounded-2xl bg-surface-2 p-1">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => onChange(o.value)}
          className={`flex-1 rounded-xl px-2 py-2 text-sm font-semibold transition-colors ${value === o.value ? 'bg-surface text-ink shadow-sm' : 'text-muted'}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Data display
// ---------------------------------------------------------------------------

export function Bar({ value, color = 'var(--accent)', marker, height = 8, over }: { value: number; color?: string; marker?: number; height?: number; over?: boolean }) {
  const w = Math.max(0, Math.min(1, value));
  return (
    <div className="relative w-full overflow-hidden rounded-full bg-surface-2" style={{ height }}>
      <div className="h-full rounded-full transition-[width] duration-500" style={{ width: `${w * 100}%`, background: over ? 'var(--bad)' : color }} />
      {marker !== undefined && marker > 0 && marker < 1 && (
        <div className="absolute top-0 h-full w-0.5 bg-ink/40" style={{ left: `${marker * 100}%` }} title="Rythme prévu à ce jour" />
      )}
    </div>
  );
}

export function Donut({ segments, size = 120, stroke = 14, children }: { segments: Array<{ value: number; color: string }>; size?: number; stroke?: number; children?: ReactNode }) {
  const total = segments.reduce((s, x) => s + Math.max(0, x.value), 0);
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  let offset = 0;
  return (
    <div className="relative grid place-items-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--surface-2)" strokeWidth={stroke} />
        {total > 0 &&
          segments.map((s, i) => {
            const len = (Math.max(0, s.value) / total) * c;
            const el = (
              <circle
                key={i}
                cx={size / 2}
                cy={size / 2}
                r={r}
                fill="none"
                stroke={s.color}
                strokeWidth={stroke}
                strokeDasharray={`${Math.max(0, len - 2)} ${c}`}
                strokeDashoffset={-offset}
              />
            );
            offset += len;
            return el;
          })}
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center">{children}</div>
    </div>
  );
}

export function Empty({ icon, title, body, action }: { icon: ReactNode; title: string; body?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center px-6 py-10 text-center">
      <div className="mb-3 grid h-14 w-14 place-items-center rounded-2xl bg-surface-2 text-2xl text-muted">{icon}</div>
      <div className="title text-base">{title}</div>
      {body && <p className="mt-1 max-w-xs text-sm text-muted">{body}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-2 mt-6 flex items-center justify-between px-1">
      <h2 className="title text-[17px]">{children}</h2>
      {action}
    </div>
  );
}

export function Chip({ children, active, onClick, color }: { children: ReactNode; active?: boolean; onClick?: () => void; color?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`pressable inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-medium ${active ? 'border-transparent bg-ink text-bg' : 'border-line bg-surface text-ink-2'}`}
    >
      {color && <span className="h-2 w-2 rounded-full" style={{ background: color }} />}
      {children}
    </button>
  );
}

// ---------------------------------------------------------------------------
// Confirm dialog (promise based)
// ---------------------------------------------------------------------------

interface ConfirmReq {
  title: string;
  body?: string;
  confirm?: string;
  danger?: boolean;
  resolve: (v: boolean) => void;
}
let confirmReq: ConfirmReq | null = null;
const confirmListeners = new Set<() => void>();

export function confirmDialog(o: Omit<ConfirmReq, 'resolve'>): Promise<boolean> {
  return new Promise((resolve) => {
    confirmReq = { ...o, resolve };
    confirmListeners.forEach((l) => l());
  });
}

export function ConfirmHost() {
  const req = useSyncExternalStore(
    (l) => {
      confirmListeners.add(l);
      return () => confirmListeners.delete(l);
    },
    () => confirmReq,
  );
  if (!req) return null;
  const done = (v: boolean) => {
    req.resolve(v);
    confirmReq = null;
    confirmListeners.forEach((l) => l());
  };
  return (
    <div className="fixed inset-0 z-[70] grid place-items-center p-6" role="alertdialog" aria-modal="true">
      <div className="anim-fade absolute inset-0 bg-[var(--scrim)]" onClick={() => done(false)} />
      <div className="anim-rise relative w-full max-w-sm rounded-3xl bg-surface p-5 shadow-[var(--shadow)]">
        <div className="title text-lg">{req.title}</div>
        {req.body && <p className="mt-2 text-sm text-ink-2">{req.body}</p>}
        <div className="mt-5 flex gap-2">
          <Button full onClick={() => done(false)}>
            Annuler
          </Button>
          <Button full variant={req.danger ? 'danger' : 'primary'} onClick={() => done(true)}>
            {req.confirm || 'Confirmer'}
          </Button>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Light markdown (bold, bullets, italics) for AI answers and release notes
// ---------------------------------------------------------------------------

export function RichText({ text, className = '' }: { text: string; className?: string }) {
  const lines = text.split(/\r?\n/);
  const inline = (s: string, key: number) => {
    const parts = s.split(/(\*\*[^*]+\*\*|_[^_]+_|`[^`]+`)/g);
    return (
      <span key={key}>
        {parts.map((p, i) =>
          p.startsWith('**') ? (
            <strong key={i} className="font-semibold">
              {p.slice(2, -2)}
            </strong>
          ) : p.startsWith('_') && p.endsWith('_') && p.length > 2 ? (
            <em key={i} className="text-muted">
              {p.slice(1, -1)}
            </em>
          ) : p.startsWith('`') ? (
            <code key={i} className="rounded bg-surface-2 px-1 text-[13px]">
              {p.slice(1, -1)}
            </code>
          ) : (
            p
          ),
        )}
      </span>
    );
  };
  return (
    <div className={`space-y-1.5 ${className}`}>
      {lines.map((l, i) => {
        const t = l.trim();
        if (!t) return <div key={i} className="h-1" />;
        if (/^#{1,3}\s/.test(t)) return <div key={i} className="title pt-1 text-[15px]">{inline(t.replace(/^#+\s/, ''), i)}</div>;
        if (/^[-*•]\s/.test(t))
          return (
            <div key={i} className="flex gap-2">
              <span className="mt-[0.55em] h-1.5 w-1.5 shrink-0 rounded-full bg-muted" />
              <span>{inline(t.replace(/^[-*•]\s/, ''), i)}</span>
            </div>
          );
        return <p key={i}>{inline(t, i)}</p>;
      })}
    </div>
  );
}

export function useOnline(): boolean {
  const [on, setOn] = useState(typeof navigator === 'undefined' ? true : navigator.onLine);
  useEffect(() => {
    const a = () => setOn(true);
    const b = () => setOn(false);
    window.addEventListener('online', a);
    window.addEventListener('offline', b);
    return () => {
      window.removeEventListener('online', a);
      window.removeEventListener('offline', b);
    };
  }, []);
  return on;
}
