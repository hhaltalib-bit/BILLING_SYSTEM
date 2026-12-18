// Period options of the Analytics page (pure, shared by the page and its server action).

import { addMonths, monthStartOf } from './budgetMonth'

/** `back`: first budget month of the window, counted back from the current one; null = no lower bound. */
export const ANALYTICS_PERIODS = [
  { value: 'default', label: 'آخر 6 أشهر',  back: 5 },   // its category breakdown covers the current month only
  { value: '0',       label: 'هذا الشهر',   back: 0 },
  { value: '1',       label: 'قبل شهر',     back: 1 },
  { value: '2',       label: 'قبل شهرين',   back: 2 },
  { value: '3',       label: 'قبل 3 أشهر',  back: 3 },
  { value: '4',       label: 'قبل 4 أشهر',  back: 4 },
  { value: '6',       label: 'قبل 6 أشهر',  back: 6 },
  { value: 'last12',  label: 'آخر 12 شهر',  back: 11 },
  { value: 'all',     label: 'كل الفترات',  back: null },
] as const

export type AnalyticsPeriod = (typeof ANALYTICS_PERIODS)[number]['value']

/** Inclusive budget-month range (YYYY-MM-01) on `today`: ('2', 2026-12-18) → 2026-10-01..2026-12-01.
 *  null when `period` is not one of the options. */
export function analyticsWindow(period: string, today: string): { from: string | null; to: string } | null {
  const option = ANALYTICS_PERIODS.find((p) => p.value === period)
  if (!option) return null
  const to = monthStartOf(today)
  return { from: option.back === null ? null : addMonths(to, -option.back), to }
}
