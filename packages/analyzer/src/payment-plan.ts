import { recurringDay } from './cashflow-calendar.ts';

export const paymentRecurrences = ['once', 'weekly', 'monthly', 'yearly'] as const;
export const paymentKinds = ['outflow', 'inflow'] as const;
export type PaymentRecurrence = typeof paymentRecurrences[number];
export type PaymentKind = typeof paymentKinds[number];
export type PaymentFields = {
  kind: PaymentKind;
  amountMinor: string;
  title: string;
  comment: string;
};
export type PaymentPlanEntry = PaymentFields & { date: string; repeat: PaymentRecurrence; endDate: string | null };
export type PaymentPlanEvent = PaymentPlanEntry & { id: string; revision: string; occurrenceDate: string; repeatFrom: string | null; repeatLocked: boolean; seriesThrough: string | null };
export type PaymentPlan = { generation: string; today: string; events: PaymentPlanEvent[]; upcoming: PaymentPlanEvent[] };
type Schedule = {
  anchor: string;
  start: string;
  repeat: PaymentRecurrence;
  endDate: string | null;
  cutoff: string | null;
};

const dayMillis = 86_400_000;
const monthIndex = (day: string) => Number(day.slice(0, 4)) * 12 + Number(day.slice(5, 7)) - 1;

/** The original day is retained across short months and unchanged series splits. */
export function* paymentOccurrences(schedule: Schedule, from: string, through: string): Generator<string> {
  const { anchor, start, repeat, endDate, cutoff } = schedule;
  const firstAllowed = from > start ? from : start;
  const lastAllowed = endDate && endDate < through ? endDate : through;
  if (firstAllowed > lastAllowed || (cutoff && firstAllowed >= cutoff)) return;
  if (repeat === 'once') {
    if (start >= firstAllowed) yield start;
    return;
  }
  if (repeat === 'weekly') {
    const step = 7 * dayMillis, anchorTime = Date.parse(anchor);
    let next = anchorTime + Math.max(0, Math.ceil((Date.parse(firstAllowed) - anchorTime) / step)) * step;
    const last = Date.parse(lastAllowed);
    const limit = cutoff ? Date.parse(cutoff) : Infinity;
    for (; next <= last && next < limit; next += step) yield new Date(next).toISOString().slice(0, 10);
    return;
  }
  const step = repeat === 'yearly' ? 12 : 1;
  let offset = Math.max(0, Math.floor((monthIndex(firstAllowed) - monthIndex(anchor)) / step) * step);
  for (; ; offset += step) {
    const next = recurringDay(anchor, offset, 'anchor');
    if (!next || next > lastAllowed || (cutoff && next >= cutoff)) return;
    if (next >= firstAllowed) yield next;
  }
}
