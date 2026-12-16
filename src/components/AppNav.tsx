'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useI18n } from '@/i18n/client';

// Навигация с маркиране на текущата страница. Link prefetch-ва страниците
// предварително → превключването между тях е практически мигновено.
export function AppNav() {
  const { t } = useI18n();
  const pathname = usePathname();
  const items = [
    { href: '/app', label: t.nav.dashboard, exact: true },
    { href: '/app/vat', label: t.nav.vat },
    { href: '/app/ai', label: t.nav.ai },
    { href: '/app/settings', label: t.nav.settings },
  ];

  return (
    <nav className="-mx-1 flex gap-1 overflow-x-auto text-sm" aria-label="Main">
      {items.map((item) => {
        const active = item.exact ? pathname === item.href : pathname.startsWith(item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? 'page' : undefined}
            className={`whitespace-nowrap rounded-lg px-3 py-1.5 ${
              active ? 'bg-teal-700 font-medium text-white' : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
