import type { MeDto } from '@friday/contracts';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute, Link, Outlet, redirect, useNavigate } from '@tanstack/react-router';
import { CallOverlay } from '../components/CallOverlay';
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
      <main className="mx-auto max-w-md p-8 text-center">
        <p className="text-bad">Can't reach Friday: {me.error.message}</p>
        <SignOut />
      </main>
    );
  }
  if (!me.data) return <main className="p-8 text-muted">Loading…</main>;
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
  });

  const open = approvals.data?.length ?? 0;
  const nav = [
    { to: '/chat', label: 'Chat' },
    { to: '/approvals', label: 'Approvals', badge: open },
    { to: '/first-day', label: 'First Day' },
    { to: '/settings', label: 'Settings' },
  ] as const;

  return (
    <div className="mx-auto flex min-h-dvh max-w-5xl flex-col md:flex-row">
      <aside className="flex shrink-0 flex-col gap-1 border-line px-4 py-4 md:w-56 md:border-r md:py-8">
        <div className="mb-4 flex items-center gap-2">
          <span className="inline-flex size-9 items-center justify-center rounded-xl bg-brand text-lg text-brand-ink">
            ج
          </span>
          <div className="min-w-0">
            <div className="truncate font-semibold">{me.tenant.name}</div>
            <div className="flex items-center gap-1.5 text-xs text-muted">
              <span className={`size-2 rounded-full ${connected ? 'bg-good' : 'bg-warn'}`} />
              {connected ? 'Friday is online' : 'Reconnecting…'}
            </div>
          </div>
        </div>
        <nav className="flex gap-1 overflow-x-auto md:flex-col">
          {nav.map((n) => (
            <Link
              key={n.to}
              to={n.to}
              className="flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-sm whitespace-nowrap text-muted hover:bg-card"
              activeProps={{ className: 'bg-card font-medium !text-ink shadow-sm' }}
            >
              {n.label}
              {'badge' in n && n.badge > 0 && (
                <span className="rounded-full bg-brand px-2 text-xs text-brand-ink">{n.badge}</span>
              )}
            </Link>
          ))}
        </nav>
        <button
          type="button"
          onClick={() => void call.startCall()}
          disabled={call.phase !== 'idle' && call.phase !== 'ended'}
          className="mt-4 rounded-lg bg-ink px-3 py-2 text-sm font-medium text-paper disabled:opacity-40"
        >
          📞 Call Friday
        </button>
        <div className="mt-auto hidden pt-8 text-xs text-muted md:block">
          Signed in as {me.member.displayName} ({me.member.role})
          <SignOut />
        </div>
      </aside>
      <main className="min-w-0 flex-1 px-4 py-4 md:px-8 md:py-8">
        <Outlet />
      </main>
      <CallOverlay />
    </div>
  );
}

function SignOut() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  return (
    <button
      type="button"
      className="mt-1 block text-xs underline"
      onClick={() => {
        setToken(null);
        queryClient.clear();
        void navigate({ to: '/signin' });
      }}
    >
      Sign out
    </button>
  );
}
