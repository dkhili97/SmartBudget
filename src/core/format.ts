// Locale-aware formatting helpers (French by default).

const moneyCache = new Map<string, Intl.NumberFormat>();

export function moneyFormatter(currency: string, locale = 'fr-FR', compact = false): Intl.NumberFormat {
  const key = `${currency}|${locale}|${compact}`;
  let f = moneyCache.get(key);
  if (!f) {
    try {
      f = new Intl.NumberFormat(locale, {
        style: 'currency',
        currency,
        currencyDisplay: 'narrowSymbol',
        minimumFractionDigits: 0,
        maximumFractionDigits: compact ? 0 : currency === 'TND' || currency === 'KWD' || currency === 'BHD' ? 3 : 2,
      });
    } catch {
      f = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
    }
    moneyCache.set(key, f);
  }
  return f;
}

export function formatMoney(n: number, currency: string, opts: { compact?: boolean; sign?: boolean; locale?: string } = {}): string {
  const v = Math.abs(n) < 0.0005 ? 0 : n;
  const s = moneyFormatter(currency, opts.locale, opts.compact).format(v);
  return opts.sign && v > 0 ? `+${s}` : s;
}

const MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const MONTHS_SHORT = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
const WEEKDAYS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];

export function monthLabel(ym: string, short = false): string {
  const [y, m] = ym.split('-').map(Number);
  const name = (short ? MONTHS_SHORT : MONTHS)[m - 1] || ym;
  return short ? name : `${name.charAt(0).toUpperCase()}${name.slice(1)} ${y}`;
}

export function dayLabel(date: string, ref: string): string {
  if (date === ref) return 'Aujourd’hui';
  const [y, m, d] = date.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const r = ref.split('-').map(Number);
  const diff = Math.round((new Date(r[0], r[1] - 1, r[2]).getTime() - dt.getTime()) / 86400000);
  if (diff === 1) return 'Hier';
  const wd = WEEKDAYS[dt.getDay()];
  return `${wd.charAt(0).toUpperCase()}${wd.slice(1)} ${d} ${MONTHS[m - 1]}${y !== r[0] ? ` ${y}` : ''}`;
}

export function shortDate(date: string): string {
  const [, m, d] = date.split('-').map(Number);
  return `${d} ${MONTHS_SHORT[m - 1]}`;
}

export function relativeTime(iso: string): string {
  const diff = (Date.now() - new Date(iso).getTime()) / 1000;
  if (diff < 60) return 'à l’instant';
  if (diff < 3600) return `il y a ${Math.floor(diff / 60)} min`;
  if (diff < 86400) return `il y a ${Math.floor(diff / 3600)} h`;
  const days = Math.floor(diff / 86400);
  if (days < 30) return `il y a ${days} j`;
  return new Date(iso).toLocaleDateString('fr-FR');
}

export function pct(n: number): string {
  return `${Math.round(n * 100)} %`;
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} o`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} Ko`;
  return `${(n / 1024 / 1024).toFixed(1)} Mo`;
}
