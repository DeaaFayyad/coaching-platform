import { LayoutDashboardIcon, SettingsIcon, UsersIcon, type LucideIcon } from "lucide-react";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Match nested routes too (everything except the root "Today"). */
  exact?: boolean;
}

/** Grows as phases land: Programs, Nutrition, Inbox, Messages, Ask. */
export const COACH_NAV: NavItem[] = [
  { href: "/coach", label: "Today", icon: LayoutDashboardIcon, exact: true },
  { href: "/coach/clients", label: "Clients", icon: UsersIcon },
  { href: "/coach/settings", label: "Settings", icon: SettingsIcon },
];

export function isActive(pathname: string, item: NavItem): boolean {
  return item.exact ? pathname === item.href : pathname === item.href || pathname.startsWith(`${item.href}/`);
}
