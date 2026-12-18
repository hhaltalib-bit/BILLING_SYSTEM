// Category icons, drawn with Lucide. Stored data is not touched: default
// categories store a key ('food', 'car', …) and custom categories store the
// emoji value of the icon the user picked. Both are mapped to an icon here.

import {
  BookOpen, Bot, Car, Cat, Coffee, Coins, Gamepad2, Gift, Hamburger, House, Lightbulb, Music, NotebookPen,
  Package, PawPrint, Pill, Plane, Popcorn, Scissors, Shirt, ShoppingBag, Smartphone, SoapDispenserDroplet, SprayCan,
  Tag, Volleyball, Wrench, type LucideIcon,
} from 'lucide-react'

const KEY_ICONS = new Map<string, LucideIcon>([
  ['food', Hamburger], ['elec', Lightbulb], ['car', Car], ['home', House], ['book', BookOpen],
  ['exam', NotebookPen], ['game', Gamepad2], ['wrench', Wrench], ['heart', Pill], ['shirt', Shirt],
  ['other', Package], ['tag', Tag], ['ai', Bot], ['cat', Cat], ['snack', Popcorn], ['perfume', SprayCan],
])

/** Stored (Arabic) names of the default categories → icon key, for views that only have the name. */
const DEFAULT_NAME_KEYS = new Map<string, string>([
  ['أكل', 'food'], ['كهرباء', 'elec'], ['سيارة', 'car'], ['إيجار', 'home'], ['كورسات', 'book'],
  ['امتحانات', 'exam'], ['ألعاب', 'game'], ['صيانة', 'wrench'], ['صحة', 'heart'], ['ملابس', 'shirt'],
  ['اشتراكات الذكاء الاصطناعي', 'ai'], ['أكل القطط', 'cat'], ['سناكس', 'snack'], ['عطور', 'perfume'], ['أخرى', 'other'],
])

/** Icons offered when creating a custom category. `value` is what gets stored;
 *  `label` (Arabic, passed through t()) is the accessible name. */
export const CATEGORY_ICON_CHOICES: readonly { value: string; label: string; icon: LucideIcon }[] = [
  { value: '📦', label: 'صندوق',       icon: Package },
  { value: '🍔', label: 'طعام',        icon: Hamburger },
  { value: '🚗', label: 'سيارة',       icon: Car },
  { value: '🛍️', label: 'تسوق',        icon: ShoppingBag },
  { value: '💊', label: 'دواء',        icon: Pill },
  { value: '🎮', label: 'ألعاب',       icon: Gamepad2 },
  { value: '📚', label: 'كتب',         icon: BookOpen },
  { value: '💡', label: 'إضاءة',       icon: Lightbulb },
  { value: '✈️', label: 'سفر',         icon: Plane },
  { value: '👗', label: 'ملابس',       icon: Shirt },
  { value: '💇', label: 'حلاقة',       icon: Scissors },
  { value: '🏠', label: 'منزل',        icon: House },
  { value: '🐾', label: 'حيوانات',     icon: PawPrint },
  { value: '📱', label: 'هاتف',        icon: Smartphone },
  { value: '⚽', label: 'رياضة',       icon: Volleyball },
  { value: '🎵', label: 'موسيقى',      icon: Music },
  { value: '☕', label: 'قهوة',        icon: Coffee },
  { value: '🧴', label: 'عناية شخصية', icon: SoapDispenserDroplet },
  { value: '🎁', label: 'هدية',        icon: Gift },
  { value: '💰', label: 'نقود',        icon: Coins },
]

const EMOJI_ICONS = new Map(CATEGORY_ICON_CHOICES.map((c) => [c.value, c.icon]))

/** Icon for a stored category icon value; unknown or missing values get a box. */
export function categoryIcon(icon: string | null | undefined): LucideIcon {
  if (!icon) return Package
  return KEY_ICONS.get(icon) ?? EMOJI_ICONS.get(icon) ?? Package
}

/** Icon for a default category's stored name; undefined for custom categories. */
export function categoryIconByName(name: string): LucideIcon | undefined {
  return KEY_ICONS.get(DEFAULT_NAME_KEYS.get(name) ?? '')
}
