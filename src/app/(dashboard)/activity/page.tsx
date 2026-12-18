'use client'

import { useCallback, useEffect, useState } from 'react'
import { getActivityFeed, getActivityLog, type ActivityItem, type ActivityKind, type LogEntry } from './actions'
import { useT } from '@/lib/i18n'
import { useFormatters } from '@/lib/useFormatters'
import { ArrowDownLeft, ArrowUpRight, ArrowLeftRight, Gem, ScrollText, CircleX, RotateCw, NotebookPen, Pencil, Trash2, Clock } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { IconLabel } from '@/components/ui/IconLabel'

const ICON: Record<ActivityKind, LucideIcon> = { income: ArrowDownLeft, expense: ArrowUpRight, transfer: ArrowLeftRight, gold: Gem }
const LABEL: Record<ActivityKind, string> = { income: 'دخل', expense: 'صرف', transfer: 'تحويل', gold: 'شراء ذهب' }
const COLOR: Record<ActivityKind, string> = {
  income: 'var(--accent-green)', expense: 'var(--accent-red)', transfer: 'var(--accent-blue)', gold: 'var(--accent-gold)',
}

export default function ActivityPage() {
  const t = useT()
  const fmt = useFormatters()
  const [items, setItems] = useState<ActivityItem[]>([])
  const [logEntries, setLogEntries] = useState<LogEntry[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    try {
      const [feed, log] = await Promise.all([getActivityFeed(), getActivityLog()])
      setItems(feed)
      setLogEntries(log)
      setError('')
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { load() }, [load])
  useEffect(() => {
    const onChanged = () => { load() }
    window.addEventListener('finova:data-changed', onChanged)
    return () => window.removeEventListener('finova:data-changed', onChanged)
  }, [load])

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64" style={{ color: 'var(--text-secondary)' }}>
        {t('جارٍ التحميل...')}
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold" style={{ color: 'var(--text-primary)' }}><IconLabel icon={ScrollText} size={22}>{t('سجل النشاط')}</IconLabel></h1>
        <p className="text-sm mt-1" style={{ color: 'var(--text-secondary)' }}>{t('كل الحركات ومشتريات الذهب، الأحدث أولاً')}</p>
      </div>

      {error && (
        <div className="card text-sm flex items-center justify-between gap-3" role="alert" style={{ color: 'var(--accent-red)' }}>
          <IconLabel icon={CircleX}>{error}</IconLabel>
          <button onClick={() => { setLoading(true); load() }} aria-label={t('إعادة المحاولة')} style={{ background: 'none', border: '1px solid currentColor', borderRadius: '6px', padding: '4px 10px', cursor: 'pointer', color: 'inherit' }}><RotateCw size={14} aria-hidden="true" /></button>
        </div>
      )}

      {!error && items.length === 0 ? (
        <div className="card text-center py-12" style={{ color: 'var(--text-secondary)' }}>
          <div className="mb-3 flex justify-center" aria-hidden="true"><ScrollText size={36} /></div>
          <div className="text-lg font-semibold mb-1" style={{ color: 'var(--text-primary)' }}>{t('لا يوجد نشاط بعد')}</div>
          <p className="text-sm">{t('أضف حركة أو شراء ذهب ليظهر هنا')}</p>
        </div>
      ) : (
        <ol className="card" style={{ listStyle: 'none', margin: 0 }}>
          {items.map((it) => {
            const KindIcon = ICON[it.kind]
            const sign = it.kind === 'income' ? '+' : it.kind === 'expense' || it.kind === 'gold' ? '-' : ''
            return (
              <li
                key={`${it.kind}-${it.id}`}
                className="flex items-center justify-between py-3"
                style={{ borderBottom: '1px solid var(--border-color)', gap: '12px' }}
              >
                <div className="flex items-center gap-3" style={{ minWidth: 0 }}>
                  <div
                    className="w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0"
                    style={{ backgroundColor: COLOR[it.kind] + '22', color: COLOR[it.kind] }}
                    aria-hidden="true"
                  >
                    <KindIcon size={18} />
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <div className="text-sm font-medium" style={{ color: 'var(--text-primary)', overflowWrap: 'anywhere' }}>
                      {t(it.description ?? LABEL[it.kind])}
                    </div>
                    <div className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                      <span className="sr-only">{t(LABEL[it.kind])} · </span>
                      <time dateTime={it.created_at}>{fmt.date(it.created_at, true)}</time>
                      {it.category && it.description !== it.category && ` · ${t(it.category)}`}
                      {it.mithqal !== null && ` · ${fmt.mithqal(it.mithqal)}`}
                    </div>
                  </div>
                </div>
                <div className="font-semibold text-sm flex-shrink-0" data-sensitive style={{ color: COLOR[it.kind], whiteSpace: 'nowrap' }}>
                  {sign}{fmt.money(it.amount, it.currency)}
                </div>
              </li>
            )
          })}
        </ol>
      )}

      {/* Edit + deletion records (activity_log) — full timestamp, Baghdad time */}
      {!error && (
        <section>
          <h2 className="text-lg font-bold mb-3" style={{ color: 'var(--text-primary)' }}><IconLabel icon={NotebookPen} size={18}>{t('التعديلات والحذف')}</IconLabel></h2>

          {logEntries.map((entry) => {
            const formattedDate = new Intl.DateTimeFormat(fmt.lang === 'ar' ? 'ar-IQ' : 'en-GB', {
              year: 'numeric',
              month: 'long',
              day: 'numeric',
              hour: '2-digit',
              minute: '2-digit',
              second: '2-digit',
              timeZone: 'Asia/Baghdad',
            }).format(new Date(entry.performed_at))

            const isEdit = entry.action_type === 'edit'
            let title: string
            let summary: React.ReactNode = null

            if (entry.action_type === 'edit') {
              const before = entry.details?.before
              const after  = entry.details?.after
              title = t('تم تعديل حركة') + (after?.note ? ` — ${t(after.note)}` : '')
              if (before?.amount != null && after?.amount != null) {
                summary = (
                  <>
                    <span dir="ltr">{fmt.money(before.amount, before.currency ?? 'IQD')} → {fmt.money(after.amount, after.currency ?? 'IQD')}</span>
                    {before.type && after.type && before.type !== after.type && ` · ${t(LABEL[before.type])} → ${t(LABEL[after.type])}`}
                    {before.date && after.date && before.date !== after.date && ` · ${fmt.date(before.date)} → ${fmt.date(after.date)}`}
                  </>
                )
              }
            } else {
              const d = entry.details
              title = t('تم حذف حركة') + (d?.description ? ` — ${t(d.description)}` : '')
              if (d?.amount != null) {
                summary = <>{fmt.money(d.amount, d.currency ?? 'IQD')}{d.type && LABEL[d.type] && ` · ${t(LABEL[d.type])}`}</>
              }
            }

            return (
              <div
                key={entry.id}
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: '12px',
                  padding: '14px 16px',
                  backgroundColor: 'var(--bg-secondary)',
                  borderRadius: '12px',
                  marginBottom: '8px',
                  borderInlineStart: `3px solid ${isEdit ? 'var(--accent-blue)' : 'var(--accent-red)'}`,
                }}
              >
                <span style={{ marginTop: '2px', color: isEdit ? 'var(--accent-blue)' : 'var(--accent-red)' }} aria-hidden="true">{isEdit ? <Pencil size={20} /> : <Trash2 size={20} />}</span>

                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 600, fontSize: '14px', color: 'var(--text-primary)', marginBottom: '4px', overflowWrap: 'anywhere' }}>
                    {title}
                  </div>

                  {summary && (
                    <div data-sensitive style={{ fontSize: '13px', color: 'var(--text-secondary)', marginBottom: '4px' }}>
                      {summary}
                    </div>
                  )}

                  <div style={{ fontSize: '12px', color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: '6px', marginTop: '4px' }}>
                    <Clock size={12} aria-hidden="true" />
                    <time dateTime={entry.performed_at}>{formattedDate}</time>
                  </div>
                </div>
              </div>
            )
          })}

          {logEntries.length === 0 && (
            <div className="card" style={{ textAlign: 'center', color: 'var(--text-secondary)', padding: '32px', fontSize: '14px' }}>
              {t('لا توجد تعديلات أو عمليات حذف مسجّلة')}
            </div>
          )}
        </section>
      )}
    </div>
  )
}
