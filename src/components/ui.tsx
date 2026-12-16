import Link from 'next/link';
import type { ComponentProps, ReactNode } from 'react';

// =============================================================================
// Общи UI елементи (без hooks → работят и в Server, и в Client компоненти).
// Всички интерактивни елементи: ≥44px височина, ясен hover, натискане (scale),
// видим фокус и плавни преходи (200–300ms, „меко“ забавяне).
// =============================================================================

export const cx = (...c: Array<string | false | null | undefined>) => c.filter(Boolean).join(' ');

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'quiet';
type Size = 'sm' | 'md' | 'lg';

const base =
  'group/btn relative inline-flex select-none items-center justify-center gap-2 whitespace-nowrap rounded-2xl font-semibold ' +
  'cursor-pointer transition-[transform,background-color,box-shadow,color,border-color] duration-300 ease-out-soft ' +
  'active:scale-[0.97] active:duration-100 disabled:pointer-events-none disabled:opacity-50';

const variants: Record<Variant, string> = {
  primary:
    'btn-shine bg-olive text-white shadow-soft hover:-translate-y-0.5 hover:bg-olive-deep hover:shadow-lift',
  secondary:
    'border border-line bg-paper text-forest shadow-soft hover:-translate-y-0.5 hover:border-sage hover:bg-white hover:shadow-lift',
  ghost: 'text-forest hover:bg-sage-soft/70',
  danger: 'border border-brick/25 bg-brick-soft/60 text-brick hover:-translate-y-0.5 hover:bg-brick-soft',
  quiet: 'text-muted hover:bg-sage-soft/60 hover:text-forest',
};

const sizes: Record<Size, string> = {
  sm: 'h-10 px-3.5 text-sm',
  md: 'h-12 px-5 text-[0.95rem]',
  lg: 'h-14 px-7 text-base',
};

export function buttonClass(variant: Variant = 'primary', size: Size = 'md', block = false) {
  return cx(base, variants[variant], sizes[size], block && 'w-full');
}

export function Button({
  variant = 'primary',
  size = 'md',
  block = false,
  className,
  ...props
}: ComponentProps<'button'> & { variant?: Variant; size?: Size; block?: boolean }) {
  return <button className={cx(buttonClass(variant, size, block), className)} {...props} />;
}

export function ButtonLink({
  variant = 'primary',
  size = 'md',
  block = false,
  className,
  ...props
}: ComponentProps<typeof Link> & { variant?: Variant; size?: Size; block?: boolean }) {
  return <Link className={cx(buttonClass(variant, size, block), className)} {...props} />;
}

/** Стрелка, която леко „тръгва“ надясно при hover на бутона/линка. */
export function ArrowRight({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      aria-hidden="true"
      className={cx('h-4 w-4 transition-transform duration-300 group-hover/btn:translate-x-0.5 group-hover/link:translate-x-0.5', className)}
    >
      <path d="M4 10h11m-4-5 5 5-5 5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function Card({
  as: Tag = 'section',
  className,
  interactive = false,
  children,
  ...rest
}: {
  as?: 'section' | 'div' | 'article' | 'aside';
  className?: string;
  interactive?: boolean;
  children: ReactNode;
} & Omit<ComponentProps<'section'>, 'className' | 'children' | 'ref'>) {
  return (
    <Tag
      data-glow
      className={cx(
        'rounded-soft border border-line/80 bg-paper/90 p-5 shadow-soft sm:p-6',
        'transition-[transform,box-shadow,border-color] duration-300 ease-out-soft',
        interactive && 'hover:-translate-y-0.5 hover:border-sage hover:shadow-lift',
        className,
      )}
      {...rest}
    >
      {children}
    </Tag>
  );
}

export function CardTitle({ children, className }: { children: ReactNode; className?: string }) {
  return <h2 className={cx('font-display text-lg font-semibold text-forest', className)}>{children}</h2>;
}

export function PageHeader({ title, subtitle, children }: { title: ReactNode; subtitle?: ReactNode; children?: ReactNode }) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="font-display text-2xl font-semibold text-forest sm:text-3xl">{title}</h1>
        {subtitle ? <p className="mt-1 text-sm text-muted">{subtitle}</p> : null}
      </div>
      {children}
    </header>
  );
}

export const fieldClass =
  'mt-1.5 block h-12 w-full rounded-xl border border-line bg-white/70 px-4 text-[0.95rem] text-ink placeholder:text-muted/70 ' +
  'transition-[border-color,box-shadow,background-color] duration-200 hover:border-sage ' +
  'focus:border-olive focus:bg-white focus:outline-none focus-visible:outline-none focus:ring-4 focus:ring-sage/30 ' +
  'disabled:cursor-not-allowed disabled:bg-sage-soft/40 disabled:text-muted';

export const labelClass = 'block text-sm font-semibold text-forest';

type Tone = 'olive' | 'neutral' | 'ochre' | 'clay' | 'brick';
const tones: Record<Tone, string> = {
  olive: 'bg-sage-soft text-forest',
  neutral: 'bg-cream text-muted',
  ochre: 'bg-ochre-soft text-ochre',
  clay: 'bg-clay-soft text-clay',
  brick: 'bg-brick-soft text-brick',
};

export function Badge({ tone = 'olive', children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return (
    <span className={cx('inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold', tones[tone], className)}>
      {children}
    </span>
  );
}

const noticeTones: Record<'info' | 'success' | 'warning' | 'danger' | 'ai', string> = {
  info: 'border-line bg-paper text-forest',
  success: 'border-sage/60 bg-sage-soft/70 text-forest',
  warning: 'border-ochre/25 bg-ochre-soft text-ochre',
  danger: 'border-brick/25 bg-brick-soft text-brick',
  ai: 'border-sage/60 bg-sage-soft/60 text-forest',
};

export function Notice({
  tone = 'info',
  icon,
  children,
  className,
  role = 'status',
}: {
  tone?: keyof typeof noticeTones;
  icon?: ReactNode;
  children: ReactNode;
  className?: string;
  role?: 'status' | 'alert' | 'note';
}) {
  return (
    <div role={role} className={cx('flex animate-pop gap-3 rounded-2xl border px-4 py-3 text-sm', noticeTones[tone], className)}>
      {icon ? <span className="mt-0.5 shrink-0">{icon}</span> : null}
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

export function Spinner({ className }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cx('inline-block h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent', className)}
    />
  );
}

/** Знак: листо в кръг — леко се полюшва при hover върху логото. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true" className={cx('h-8 w-8', className)}>
      <circle cx="16" cy="16" r="16" fill="#637545" />
      <path
        d="M10 21.5c0-6 4.2-10.2 12-11.5-.4 7.6-4.6 12-11 12m-1-.5 6-6"
        fill="none"
        stroke="#EBEBD8"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function Logo({ href = '/app' }: { href?: string }) {
  return (
    <Link href={href} className="group/logo inline-flex items-center gap-2 rounded-xl" aria-label="BalkanExpatHub">
      <LogoMark className="transition-transform duration-500 ease-spring group-hover/logo:rotate-[-12deg] group-hover/logo:scale-105" />
      <span className="font-display text-lg font-semibold text-forest">
        Balkan<span className="text-olive">Expat</span>Hub
      </span>
    </Link>
  );
}
