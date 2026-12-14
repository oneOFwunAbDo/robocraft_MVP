import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

/** Friday's mark: an F whose middle arm is a dot, Friday live and talking. Same as the app icon. */
export function Mark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 1024 1024" aria-hidden className={cn('shrink-0', className)}>
      <rect width="1024" height="1024" rx="232" className="fill-brand" />
      <path
        d="M629.6 352.4 L415.4 352.4 L415.4 671.6"
        fill="none"
        stroke="currentColor"
        strokeWidth="100.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="text-brand-foreground"
      />
      <circle cx="587.6" cy="520.4" r="56.7" className="fill-brand-foreground" />
    </svg>
  );
}

export function Logo({ size = 'md', className }: { size?: 'md' | 'lg'; className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-2 font-semibold tracking-tight',
        size === 'lg' ? 'text-2xl' : 'text-base',
        className,
      )}
    >
      <Mark className={size === 'lg' ? 'size-9' : 'size-7'} />
      Friday
    </span>
  );
}

export function PageHeader({
  title,
  description,
  children,
}: {
  title: string;
  description?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0 space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {description && <p className="max-w-prose text-sm text-muted-foreground">{description}</p>}
      </div>
      {children && <div className="flex items-center gap-2">{children}</div>}
    </header>
  );
}

export function EmptyState({
  icon,
  title,
  children,
}: {
  icon: ReactNode;
  title: string;
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center rounded-xl border border-dashed px-6 py-14 text-center">
      <span className="mb-4 inline-flex size-10 items-center justify-center rounded-lg border bg-card text-muted-foreground [&_svg]:size-5">
        {icon}
      </span>
      <p className="font-medium">{title}</p>
      {children && <div className="mt-1 max-w-sm text-sm text-muted-foreground">{children}</div>}
    </div>
  );
}
