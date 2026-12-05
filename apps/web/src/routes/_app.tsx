import type { MeDto } from '@friday/contracts';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute, Link, Outlet, redirect, useNavigate } from '@tanstack/react-router';
import {
  LogOut,
  MessageSquare,
  Package,
  PenLine,
  Phone,
  SlidersHorizontal,
  Sunrise,
} from 'lucide-react';
import { CallOverlay } from '../components/CallOverlay';
import { Logo } from '../components/ui';
import { api } from '../lib/api';
import { CallProvider, useCall } from '../lib/call';
import { RealtimeProvider, useRealtime, useServerEvents } from '../lib/realtime';
import { getToken, setToken } from '../lib/session';

export const Route = createFileRoute('/_app')({
  beforeLoad: () => {
    if (!getToken()) throw redirect({ to: '/signin' });
  },
  component: AppLayout,
});

export const useMe = () => useQuery({ queryKey: ['me'], queryFn: api.me, staleTime: 60_000 });

function AppLayout() {
  const token = getToken() ?? '';
  const me = useMe();
  if (me.isError) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-sm flex-col items-center justify-center gap-4 p-8 text-center">
        <Logo size="lg" />
        <p className="text-bad">Can't reach Friday: {me.error.message}</p>
        <SignOut />
      </main>
    );
  }
  if (!me.data)
    return (
      <main className="flex min-h-dvh items-center justify-center">
        <span className="animate-breathe">
          <Logo size="lg" />
        </span>
      </main>
    );
  return (
    <RealtimeProvider token={token}>
      <CallProvider lang={me.data.member.locale === 'ar' ? 'ar' : 'en'}>
        <Frame me={me.data} />
      </CallProvider>
    </RealtimeProvider>
  );
}

function Frame({ me }: { me: MeDto }) {
  const queryClient = useQueryClient();
  const { connected } = useRealtime();
  const call = useCall();
  const approvals = useQuery({
    queryKey: ['approvals', 'open'],
    queryFn: () => api.approvals('open'),
  });

  useServerEvents((e) => {
    if (e.type.startsWith('approval.'))
      void queryClient.invalidateQueries({ queryKey: ['approvals'] });
    if (e.type === 'onboarding.updated') queryClient.setQueryData(['onboarding'], e.progress);
    if (e.type === 'inventory.updated')
      void queryClient.invalidateQueries({ queryKey: ['inventory'] });
  });

  const open = approvals.data?.length ?? 0;
  const nav = [
    { to: '/chat', label: 'Chat', icon: MessageSquare },
    { to: '/approvals', label: 'Approvals', icon: PenLine, badge: open },
    { to: '/stock', label: 'Stock', icon: Package },
    { to: '/first-day', label: 'First day', icon: Sunrise },
    { to: '/settings', label: 'Settings', icon: SlidersHorizontal },
  ] as const;
  const canCall = call.phase === 'idle' || call.phase === 'ended';

  return (
    <div className="mx-auto flex min-h-dvh max-w-6xl flex-col md:flex-row">
      {/* Desktop rail */}
      <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col px-4 py-6 md:flex">
        <div className="px-2">
          <Logo />
          <div className="mt-1 truncate text-sm text-muted">{me.tenant.name}</div>
        </div>
        <nav className="mt-8 flex flex-col gap-0.5" aria-label="Main">
          {nav.map((n) => (
            <Link
              key={n.to}
              to={n.to}
              className="press flex items-center gap-3 rounded-xl px-3 py-2.5 text-muted"
              activeProps={{ className: 'bg-card !text-ink font-medium shadow-sm' }}
            >
              <n.icon className="size-[18px]" strokeWidth={1.8} aria-hidden />
              <span className="flex-1">{n.label}</span>
              {'badge' in n && n.badge > 0 && <Badge n={n.badge} />}
            </Link>
          ))}
        </nav>
        <button
          type="button"
          onClick={() => void call.startCall()}
          disabled={!canCall}
          className="btn-ink mt-6 w-full"
        >
          <Phone className="size-4" aria-hidden />
          Call Friday
        </button>
        <div className="mt-auto space-y-3 px-2 text-sm">
          <Status connected={connected} />
          <div className="text-muted">
            {me.member.displayName} · {me.member.role}
          </div>
          <SignOut />
        </div>
      </aside>

      {/* Phone-size top bar */}
      <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-line bg-paper/90 px-4 pt-[max(env(safe-area-inset-top),0.75rem)] pb-3 backdrop-blur md:hidden">
        <div className="min-w-0 flex-1">
          <Logo />
          <Status connected={connected} compact />
        </div>
        <button
          type="button"
          onClick={() => void call.startCall()}
          disabled={!canCall}
          aria-label="Call Friday"
          className="btn-ink size-11 rounded-full p-0"
        >
          <Phone className="size-[18px]" aria-hidden />
        </button>
      </header>

      <main className="min-w-0 flex-1 px-4 pt-5 pb-28 md:px-10 md:py-10">
        <Outlet />
      </main>

      {/* Phone-size tab bar */}
      <nav
        aria-label="Tabs"
        className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-line bg-paper/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
      >
        {nav.map((n) => (
          <Link
            key={n.to}
            to={n.to}
            aria-label={n.label}
            className="press relative flex flex-col items-center gap-0.5 py-2 text-[11px] text-muted"
            activeProps={{ className: '!text-accent font-medium' }}
          >
            <n.icon className="size-[22px]" strokeWidth={1.8} aria-hidden />
            {n.label}
            {'badge' in n && n.badge > 0 && (
              <span className="absolute top-1 left-[calc(50%+6px)]">
                <Badge n={n.badge} />
              </span>
            )}
          </Link>
        ))}
      </nav>
      <CallOverlay />
    </div>
  );
}

/** Yellow means "this needs you", nowhere else. */
function Badge({ n }: { n: number }) {
  return (
    <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-signal px-1.5 text-xs font-semibold text-signal-ink tabular-nums">
      {n}
    </span>
  );
}

function Status({ connected, compact }: { connected: boolean; compact?: boolean }) {
  return (
    <div className={`flex items-center gap-1.5 text-muted ${compact ? 'text-xs' : 'text-sm'}`}>
      <span
        className={`size-2 rounded-full ${connected ? 'bg-good' : 'bg-signal animate-breathe'}`}
      />
      {connected ? 'Online' : 'Reconnecting…'}
    </div>
  );
}

function SignOut() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  return (
    <button
      type="button"
      className="press inline-flex items-center gap-1.5 text-muted"
      onClick={() => {
        setToken(null);
        queryClient.clear();
        void navigate({ to: '/signin' });
      }}
    >
      <LogOut className="size-4" aria-hidden />
      Sign out
    </button>
  );
}
