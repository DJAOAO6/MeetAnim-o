import type { SVGProps } from "react";
import {
  Bell, BellRing, Calendar, CalendarCheck, CalendarClock, CalendarDays, CalendarPlus, Car, ChartColumn, ChartLine, ChevronDown, ChevronRight,
  Clock, Copy, Euro, ExternalLink, FileText, House, LayoutDashboard, Mail, Map, Monitor, Moon, Navigation, PawPrint,
  MailCheck, Phone, Reply, Route, Send, Settings, ShieldCheck, Stethoscope, Sun, UserPlus, Users, type LucideIcon,
} from "lucide-react";

export type IconName =
  | "agenda"
  | "arrow"
  | "bell"
  | "calendar"
  | "calendarPlus"
  | "calendarClock"
  | "calendarCheck"
  | "bellRing"
  | "mailCheck"
  | "chartLine"
  | "clock"
  | "reply"
  | "send"
  | "userPlus"
  | "car"
  | "chevron"
  | "clients"
  | "copy"
  | "dashboard"
  | "document"
  | "euro"
  | "externalLink"
  | "home"
  | "mail"
  | "map"
  | "moon"
  | "monitor"
  | "navigation"
  | "paw"
  | "phone"
  | "services"
  | "settings"
  | "shield"
  | "stats"
  | "sun"
  | "tournees";

type IconProps = SVGProps<SVGSVGElement> & {
  name: IconName;
};

/**
 * Les icônes du logiciel, toutes tirées de Lucide (décembre 2026) : un seul
 * jeu, au trait fin et régulier, au lieu des tracés dessinés à la main.
 * Les noms restent ceux du métier, pour que chaque écran parle de « tournées »
 * ou de « prestations » et non du dessin choisi.
 */
const icons: Record<IconName, LucideIcon> = {
  agenda: CalendarDays,
  arrow: ChevronRight,
  bell: Bell,
  calendar: Calendar,
  calendarPlus: CalendarPlus,
  calendarClock: CalendarClock,
  calendarCheck: CalendarCheck,
  bellRing: BellRing,
  mailCheck: MailCheck,
  chartLine: ChartLine,
  clock: Clock,
  reply: Reply,
  send: Send,
  userPlus: UserPlus,
  car: Car,
  chevron: ChevronDown,
  clients: Users,
  copy: Copy,
  dashboard: LayoutDashboard,
  document: FileText,
  euro: Euro,
  externalLink: ExternalLink,
  home: House,
  mail: Mail,
  map: Map,
  moon: Moon,
  monitor: Monitor,
  navigation: Navigation,
  paw: PawPrint,
  phone: Phone,
  services: Stethoscope,
  settings: Settings,
  shield: ShieldCheck,
  stats: ChartColumn,
  sun: Sun,
  tournees: Route,
};

export function Icon({ name, className, ...props }: IconProps) {
  const Glyph = icons[name];
  return <Glyph aria-hidden="true" strokeWidth={1.75} className={className} {...props} />;
}
