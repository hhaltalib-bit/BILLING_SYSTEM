import { categoryIcon } from '@/lib/categoryIcons'

interface Props {
  /** the stored value: a key ('food', …) or an emoji picked for a custom category */
  icon: string | null | undefined
  size?: number
}

/** Decorative category icon — always shown next to the category's name. */
export function CategoryIcon({ icon, size = 16 }: Props) {
  const Icon = categoryIcon(icon)
  return <Icon size={size} aria-hidden="true" style={{ flexShrink: 0 }} />
}
