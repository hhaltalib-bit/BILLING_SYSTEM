import type { LucideIcon } from 'lucide-react'

interface Props {
  icon: LucideIcon
  size?: number
  /** icon color only; defaults to the text color */
  color?: string
  children: React.ReactNode
}

/** A decorative icon next to its text (headings, buttons, status messages). */
export function IconLabel({ icon: Icon, size = 16, color, children }: Props) {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
      <Icon size={size} color={color} aria-hidden="true" style={{ flexShrink: 0 }} />
      <span>{children}</span>
    </span>
  )
}
