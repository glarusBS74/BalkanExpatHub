'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { FileText, Gauge, LayoutDashboard, Settings } from 'lucide-react';
import { useI18n } from '@/i18n/client';

// Навигация с мек „хапче“ под активната страница. Link prefetch-ва страниците →
// превключването е практически мигновено.
export function AppNav() {
  const { t } = useI18n();
  const pathname = usePathname();
  const items = [
    { href: '/app', label: t.nav.dashboard, icon: LayoutDashboard, exact: true },
    { href: '/app/vat', label: t.nav.vat, icon: Gauge },
    { href: '/app/ai', label: t.nav.ai, icon: FileText },
    { href: '/app/settings', label: t.nav.settings, icon: Settings },
  ];

  return (
    <nav className="-mx-1 flex gap-1 overflow-x-auto px-1 py-1" aria-label="Main">
      {items.map(({ href, label, icon: Icon, exact }) => {
        const active = exact ? pathname === href : pathname.startsWith(href);
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? 'page' : undefined}
            className={`group inline-flex h-11 items-center gap-2 whitespace-nowrap rounded-2xl px-4 text-sm font-semibold transition-all duration-300 ease-out-soft ${
              active
                ? 'bg-olive text-white shadow-soft'
                : 'text-forest hover:bg-sage-soft/80 hover:text-forest'
            }`}
          >
            <Icon
              aria-hidden="true"
              className={`h-[18px] w-[18px] transition-transform duration-300 ease-spring ${active ? '' : 'group-hover:-translate-y-0.5 group-hover:scale-110'}`}
              strokeWidth={1.9}
            />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
