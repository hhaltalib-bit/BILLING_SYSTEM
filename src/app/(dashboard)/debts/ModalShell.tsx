'use client'

import { X } from 'lucide-react'
import { useT } from '@/lib/i18n'

/** Overlay + card used by the debts modals (same look as the other app modals). */
export function ModalShell({ title, onClose, children, maxWidth = 420 }: {
  title: string
  onClose: () => void
  children: React.ReactNode
  maxWidth?: number
}) {
  const t = useT()
  return (
    <div
      className="modal-overlay"
      style={{ position: 'fixed', inset: 0, zIndex: 50, display: 'flex', alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.6)' }}
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="card modal-card" role="dialog" aria-modal="true" aria-label={title} style={{ width: '100%', maxWidth: `${maxWidth}px`, margin: '16px', maxHeight: '90vh', overflowY: 'auto' }}>
        <div className="flex items-center justify-between mb-6">
          <h2 className="text-lg font-bold" style={{ color: 'var(--text-primary)' }}>{title}</h2>
          <button onClick={onClose} aria-label={t('إغلاق')} style={{ color: 'var(--text-secondary)', background: 'none', border: 'none', cursor: 'pointer' }}>
            <X className="w-5 h-5" />
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}

export const inputStyle: React.CSSProperties = {
  width: '100%', padding: '10px 12px', borderRadius: '8px',
  border: '1px solid var(--border-color)',
  backgroundColor: 'var(--bg-primary)', color: 'var(--text-primary)', fontSize: '14px',
}

export const labelStyle: React.CSSProperties = {
  display: 'block', marginBottom: '6px', fontSize: '13px', color: 'var(--text-secondary)',
}

/** Two-or-more option segmented toggle. */
export function Toggle<V extends string>({ value, onChange, options }: {
  value: V
  onChange: (v: V) => void
  options: { value: V; label: string; color?: string }[]
}) {
  return (
    <div role="radiogroup" style={{ display: 'flex', gap: '6px', padding: '4px', borderRadius: '10px', backgroundColor: 'var(--bg-primary)', border: '1px solid var(--border-color)' }}>
      {options.map((o) => {
        const active = o.value === value
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(o.value)}
            style={{
              flex: 1, padding: '8px 10px', borderRadius: '7px', border: 'none', cursor: 'pointer',
              fontSize: '13px', fontWeight: 600,
              backgroundColor: active ? (o.color ?? 'var(--accent-blue)') : 'transparent',
              color: active ? '#fff' : 'var(--text-secondary)',
            }}
          >
            {o.label}
          </button>
        )
      })}
    </div>
  )
}
