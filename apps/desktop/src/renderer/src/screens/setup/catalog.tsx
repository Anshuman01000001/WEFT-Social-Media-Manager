/**
 * The colours and icons a workflow can have (KAN-31). A workflow stores the
 * colour as a hex string and the icon as a name from this list.
 */
import {
  Bell,
  Calendar,
  Camera,
  ChartColumn,
  Clapperboard,
  Gift,
  Hash,
  Heart,
  Image,
  Lightbulb,
  Mail,
  Megaphone,
  MessageCircle,
  Mic,
  Newspaper,
  Package,
  PenLine,
  Shirt,
  ShoppingBag,
  Sparkles,
  Star,
  Trophy,
  Users,
  Video,
  type LucideIcon,
} from 'lucide-react'

/** Ten colours that read well on both the light and the dark theme. */
export const SWATCHES: readonly { hex: string; name: string }[] = [
  { hex: '#e11d48', name: 'Rose' },
  { hex: '#ea580c', name: 'Orange' },
  { hex: '#d97706', name: 'Amber' },
  { hex: '#16a34a', name: 'Green' },
  { hex: '#0d9488', name: 'Teal' },
  { hex: '#0284c7', name: 'Sky' },
  { hex: '#2563eb', name: 'Blue' },
  { hex: '#7c3aed', name: 'Violet' },
  { hex: '#c026d3', name: 'Fuchsia' },
  { hex: '#475569', name: 'Slate' },
]

/** The icon a new workflow starts with. */
export const DEFAULT_ICON = 'calendar'

/** Icon names, in picker order, with what a screen reader says. */
export const ICONS: readonly { name: string; label: string; Icon: LucideIcon }[] = [
  { name: 'calendar', label: 'Calendar', Icon: Calendar },
  { name: 'camera', label: 'Camera', Icon: Camera },
  { name: 'clapperboard', label: 'Clapperboard', Icon: Clapperboard },
  { name: 'video', label: 'Video', Icon: Video },
  { name: 'image', label: 'Image', Icon: Image },
  { name: 'mic', label: 'Microphone', Icon: Mic },
  { name: 'mail', label: 'Mail', Icon: Mail },
  { name: 'newspaper', label: 'Newspaper', Icon: Newspaper },
  { name: 'megaphone', label: 'Megaphone', Icon: Megaphone },
  { name: 'message-circle', label: 'Message', Icon: MessageCircle },
  { name: 'hash', label: 'Hashtag', Icon: Hash },
  { name: 'pen-line', label: 'Pen', Icon: PenLine },
  { name: 'sparkles', label: 'Sparkles', Icon: Sparkles },
  { name: 'star', label: 'Star', Icon: Star },
  { name: 'heart', label: 'Heart', Icon: Heart },
  { name: 'gift', label: 'Gift', Icon: Gift },
  { name: 'trophy', label: 'Trophy', Icon: Trophy },
  { name: 'shopping-bag', label: 'Shopping bag', Icon: ShoppingBag },
  { name: 'package', label: 'Package', Icon: Package },
  { name: 'shirt', label: 'Shirt', Icon: Shirt },
  { name: 'chart-column', label: 'Chart', Icon: ChartColumn },
  { name: 'users', label: 'People', Icon: Users },
  { name: 'bell', label: 'Bell', Icon: Bell },
  { name: 'lightbulb', label: 'Light bulb', Icon: Lightbulb },
]

/** The icon for a stored name; the default for an unknown or empty one. */
export function iconFor(name: string): LucideIcon {
  return (ICONS.find((i) => i.name === name) ?? ICONS[0]!).Icon
}

/** The first swatch no workflow uses yet, so a new one stands apart on Live. */
export function firstUnusedSwatch(usedColors: readonly string[]): string {
  const used = new Set(usedColors.map((c) => c.toLowerCase()))
  return (SWATCHES.find((s) => !used.has(s.hex)) ?? SWATCHES[0]!).hex
}
