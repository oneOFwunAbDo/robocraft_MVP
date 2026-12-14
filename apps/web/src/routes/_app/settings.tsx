import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { Check, Trash2 } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { PageHeader } from '../../components/ui';
import { VaultPanel } from '../../components/VaultPanel';
import { api } from '../../lib/api';

export const Route = createFileRoute('/_app/settings')({ component: Settings });

const HOURS = Array.from({ length: 24 }, (_, h) => h);

function Settings() {
  const queryClient = useQueryClient();
  const rules = useQuery({ queryKey: ['rules'], queryFn: api.rules });
  const audit = useQuery({ queryKey: ['audit'], queryFn: api.audit });
  const routines = useQuery({ queryKey: ['routines'], queryFn: api.routines });
  const stopRoutine = useMutation({
    mutationFn: api.removeRoutine,
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['routines'] }),
  });
  const [hour, setHour] = useState(9);
  const [notice, setNotice] = useState<string | null>(null);
  const refresh = () => void queryClient.invalidateQueries({ queryKey: ['rules'] });
  const rule = useMutation({
    mutationFn: (v: { id: string; ok: boolean }) =>
      v.ok ? api.confirmRule(v.id) : api.rejectRule(v.id),
    onSuccess: refresh,
  });
  const review = useMutation({
    mutationFn: api.review,
    onSuccess: () =>
      setNotice('Friday is looking over the business now. The report arrives in Chat.'),
  });
  const watch = useQuery({ queryKey: ['inbox-watch'], queryFn: api.inboxWatch });
  const setWatch = useMutation({
    mutationFn: api.setInboxWatch,
    onSuccess: (r) => {
      queryClient.setQueryData(['inbox-watch'], r);
      setNotice(
        r.everyMinutes
          ? `Friday checks your WhatsApp and email every ${r.everyMinutes} minutes.`
          : 'Friday stopped watching your messages.',
      );
    },
  });
  const checkNow = useMutation({
    mutationFn: api.checkInbox,
    onSuccess: (r) =>
      setNotice(
        r.new > 0
          ? `${r.new} new ${r.new === 1 ? 'message' : 'messages'}. Friday's note arrives in Chat.`
          : 'Nothing new.',
      ),
  });
  const daily = useMutation({
    mutationFn: (enabled: boolean) => api.dailyReview(enabled, hour),
    onSuccess: (_, enabled) =>
      setNotice(enabled ? `Daily check scheduled at ${hour}:00.` : 'Daily check turned off.'),
  });

  return (
    <section className="mx-auto max-w-3xl space-y-6">
      <PageHeader title="Settings" />
      {notice && (
        <p className="flex animate-fade items-center gap-2 rounded-xl bg-good/12 px-4 py-3 text-sm">
          <Check className="size-4 text-good" aria-hidden />
          {notice}
        </p>
      )}

      <Panel
        title="Daily check"
        sub="Friday looks over the business, does what it may do alone, and asks about the rest."
      >
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => review.mutate()}
            disabled={review.isPending}
            className="btn-primary"
          >
            Run it now
          </button>
          <span className="mx-1 hidden h-6 w-px bg-line sm:block" />
          <label className="flex items-center gap-2 text-sm">
            Every day at
            <select
              value={hour}
              onChange={(e) => setHour(Number(e.target.value))}
              className="field w-auto py-2"
            >
              {HOURS.map((h) => (
                <option key={h} value={h}>
                  {String(h).padStart(2, '0')}:00
                </option>
              ))}
            </select>
          </label>
          <button type="button" onClick={() => daily.mutate(true)} className="btn-quiet">
            Schedule
          </button>
          <button type="button" onClick={() => daily.mutate(false)} className="btn-quiet">
            Turn off
          </button>
        </div>
      </Panel>

      <Panel
        title="New messages"
        sub="Friday checks your WhatsApp and Gmail for unread messages and handles them the way you told it in setup."
      >
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-2 text-sm">
            Check
            <select
              value={watch.data?.everyMinutes ?? 0}
              onChange={(e) => setWatch.mutate(Number(e.target.value))}
              disabled={!watch.data || setWatch.isPending}
              className="field w-auto py-2"
            >
              <option value={0}>Never</option>
              <option value={5}>Every 5 minutes</option>
              <option value={15}>Every 15 minutes</option>
              <option value={60}>Every hour</option>
            </select>
          </label>
          <button
            type="button"
            onClick={() => checkNow.mutate()}
            disabled={!watch.data?.everyMinutes || checkNow.isPending}
            className="btn-quiet"
          >
            {checkNow.isPending ? 'Checking…' : 'Check now'}
          </button>
        </div>
      </Panel>

      <Panel
        title="Routines"
        sub='Ask Friday in chat, e.g. "every evening at 9, send me a summary of the day on WhatsApp".'
      >
        <ul className="space-y-2">
          {routines.data?.length === 0 && <li className="text-sm text-muted">No routines yet.</li>}
          {routines.data?.map((r) => (
            <li key={r.id} className="flex items-center gap-3 rounded-xl bg-sunk p-3 text-sm">
              <span className="min-w-0 flex-1" dir="auto">
                <span className="font-medium">{r.title}</span>
                <span className="ms-2 text-muted">{r.when}</span>
              </span>
              <button
                type="button"
                aria-label={`Stop ${r.title}`}
                onClick={() => stopRoutine.mutate(r.id)}
                className="btn-quiet p-2"
              >
                <Trash2 className="size-4" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      </Panel>

      <Panel title="Cards and logins" sub="What Friday may pay with and sign in to on your behalf.">
        <VaultPanel />
      </Panel>

      <Panel
        title="What Friday may do on its own"
        sub="Set during the first day, or when Friday asks. Until you confirm, it asks before spending money or writing to anyone."
      >
        <ul className="space-y-2">
          {rules.data?.length === 0 && (
            <li className="text-sm text-muted">No rules yet: Friday uses the safe defaults.</li>
          )}
          {rules.data?.map((r) => (
            <li
              key={r.id}
              className="flex flex-wrap items-center gap-3 rounded-xl bg-sunk p-3 text-sm"
            >
              <span
                className={`rounded-md px-2 py-0.5 text-xs font-medium ${
                  r.state === 'Active'
                    ? 'bg-good/15 text-good'
                    : r.state === 'Proposed'
                      ? 'bg-signal text-signal-ink'
                      : 'bg-card text-muted'
                }`}
              >
                {r.state}
              </span>
              <span className="min-w-0 flex-1 basis-56" dir="auto">
                {r.sentence ?? `${r.riskTier}: ${r.mode}`}
              </span>
              {r.state === 'Proposed' && (
                <>
                  <button
                    type="button"
                    onClick={() => rule.mutate({ id: r.id, ok: true })}
                    className="btn-primary px-3 py-1.5 text-sm"
                  >
                    Confirm
                  </button>
                  <button
                    type="button"
                    onClick={() => rule.mutate({ id: r.id, ok: false })}
                    className="btn-quiet px-3 py-1.5 text-sm"
                  >
                    No
                  </button>
                </>
              )}
            </li>
          ))}
        </ul>
      </Panel>

      <Panel title="Activity" sub="Everything Friday did, and who decided.">
        <ul className="max-h-96 divide-y divide-line overflow-y-auto text-sm">
          {audit.data?.map((a) => (
            <li
              key={`${a.at}-${a.action}-${JSON.stringify(a.data).length}`}
              className="flex gap-4 py-2"
            >
              <span className="w-20 shrink-0 text-muted tabular-nums">
                {new Date(a.at).toLocaleTimeString(undefined, {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </span>
              <span className="min-w-0 flex-1 truncate">{a.action}</span>
              <span className="shrink-0 text-muted">{a.actor}</span>
            </li>
          ))}
        </ul>
      </Panel>
    </section>
  );
}

function Panel({ title, sub, children }: { title: string; sub?: string; children: ReactNode }) {
  return (
    <div className="surface p-5 md:p-6">
      <h2 className="text-lg font-semibold">{title}</h2>
      {sub && <p className="mt-0.5 mb-4 text-sm text-muted">{sub}</p>}
      {children}
    </div>
  );
}
