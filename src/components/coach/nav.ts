import { ActivityIcon, SendIcon, ClipboardCheckIcon, NewspaperIcon, SparklesIcon, ClipboardListIcon, DumbbellIcon, InboxIcon, LayoutDashboardIcon, MessageSquareIcon, SettingsIcon, UsersIcon, UtensilsIcon, type LucideIcon } from "lucide-react";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Match nested routes too (everything except the root "Today"). */
  exact?: boolean;
  /** Which live count (if any) to show next to the label. */
  badge?: "inbox" | "messages" | "requests";
}

export type NavBadges = Record<"inbox" | "messages" | "requests", number>;


export const COACH_NAV: NavItem[] = [
  { href: "/coach", label: "Today", icon: LayoutDashboardIcon, exact: true },
  { href: "/coach/inbox", label: "Inbox", icon: InboxIcon, badge: "inbox" },
  { href: "/coach/messages", label: "Messages", icon: MessageSquareIcon, badge: "messages" },
  { href: "/coach/requests", label: "Requests", icon: SendIcon, badge: "requests" },
  { href: "/coach/ask", label: "Ask", icon: SparklesIcon },
  { href: "/coach/digests", label: "Summaries", icon: NewspaperIcon },
  { href: "/coach/clients", label: "Clients", icon: UsersIcon },
  { href: "/coach/engagement", label: "Engagement", icon: ActivityIcon },
  { href: "/coach/programs", label: "Programs", icon: ClipboardListIcon },
  { href: "/coach/exercises", label: "Exercises", icon: DumbbellIcon },
  { href: "/coach/nutrition", label: "Nutrition", icon: UtensilsIcon },
  { href: "/coach/forms", label: "Forms", icon: ClipboardCheckIcon },
  { href: "/coach/settings", label: "Settings", icon: SettingsIcon },
];

export function isActive(pathname: string, item: NavItem): boolean {
  return item.exact ? pathname === item.href : pathname === item.href || pathname.startsWith(`${item.href}/`);
}
