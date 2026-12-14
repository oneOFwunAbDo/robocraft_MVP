import type { ReactNode } from 'react';

/** Friday's mark: the name, with a dot of blue ink. */
export function Logo({ size = 'md' }: { size?: 'md' | 'lg' }) {
  return (
    <span
      className={`inline-flex items-baseline gap-1 font-semibold tracking-tight ${size === 'lg' ? 'text-3xl' : 'text-xl'}`}
    >
      Friday
      <span
        aria-hidden
        className={`rounded-full bg-accent ${size === 'lg' ? 'size-2.5' : 'size-2'}`}
      />
    </span>
  );
}

export function PageHeader({
  title,
  sub,
  children,
}: {
  title: string;
  sub?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-[28px] leading-tight font-semibold tracking-tight">{title}</h1>
        {sub && <p className="mt-1 max-w-prose text-muted">{sub}</p>}
      </div>
      {children}
    </header>
  );
}

export function Empty({
  icon,
  title,
  children,
}: {
  icon: ReactNode;
  title: string;
  children?: ReactNode;
}) {
  return (
    <div className="mx-auto mt-10 flex max-w-sm flex-col items-center text-center animate-fade">
      <span className="mb-4 inline-flex size-12 items-center justify-center rounded-2xl bg-sunk text-muted">
        {icon}
      </span>
      <p className="font-medium">{title}</p>
      {children && <div className="mt-1 text-muted">{children}</div>}
    </div>
  );
}

/** Two or three options, one chosen. */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div role="tablist" aria-label={label} className="inline-flex rounded-xl bg-sunk p-1 text-sm">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="tab"
          aria-selected={value === o.value}
          onClick={() => onChange(o.value)}
          className={`press rounded-lg px-3 py-1.5 ${value === o.value ? 'bg-card font-medium shadow-sm' : 'text-muted'}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
