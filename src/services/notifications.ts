// Local reminders: daily "log your expenses" nudge + bill due reminders.
import { LocalNotifications } from '@capacitor/local-notifications';
import type { AppData } from '../core/types';
import { addMonths, currentMonth, daysInMonth } from '../core/util';
import { isNative } from './native';

const DAILY_ID = 1000;
const BILL_BASE = 2000;

export async function ensurePermission(): Promise<boolean> {
  if (!isNative) return false;
  try {
    let p = await LocalNotifications.checkPermissions();
    if (p.display !== 'granted') p = await LocalNotifications.requestPermissions();
    return p.display === 'granted';
  } catch {
    return false;
  }
}

/** Re-schedules everything from the current settings (idempotent). */
export async function syncReminders(d: AppData): Promise<void> {
  if (!isNative) return;
  try {
    const pending = await LocalNotifications.getPending();
    if (pending.notifications.length) await LocalNotifications.cancel({ notifications: pending.notifications.map((n) => ({ id: n.id })) });
    const r = d.settings.reminders;
    if (!r.daily && !r.bills) return;
    const perm = await LocalNotifications.checkPermissions();
    if (perm.display !== 'granted') return;

    const list: Parameters<typeof LocalNotifications.schedule>[0]['notifications'] = [];
    if (r.daily) {
      const [h, m] = r.time.split(':').map(Number);
      list.push({
        id: DAILY_ID,
        title: 'SmartBudget',
        body: 'Deux secondes pour noter vos dépenses du jour ?',
        schedule: { on: { hour: h, minute: m }, allowWhileIdle: true },
      });
    }
    if (r.bills) {
      let i = 0;
      const now = Date.now();
      for (const ym of [currentMonth(), addMonths(currentMonth(), 1)]) {
        for (const rec of d.recurring.filter((x) => x.active && x.remind && x.type === 'expense')) {
          const day = Math.min(rec.dayOfMonth, daysInMonth(ym));
          const at = new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1, day, 9, 0);
          at.setDate(at.getDate() - 1); // the day before, 9:00
          if (at.getTime() <= now) continue;
          list.push({
            id: BILL_BASE + i++,
            title: `Échéance demain : ${rec.name}`,
            body: `${rec.amount} ${d.settings.currency} à prévoir.`,
            schedule: { at, allowWhileIdle: true },
          });
        }
      }
    }
    if (list.length) await LocalNotifications.schedule({ notifications: list });
  } catch (e) {
    console.warn('Rappels non planifiés', e);
  }
}
