import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { useState } from 'react';
import { api } from '../../lib/api';

export const Route = createFileRoute('/_app/settings')({ component: Settings });

const HOURS = Array.from({ length: 24 }, (_, h) => h);

function Settings() {
  const queryClient = useQueryClient();
  const rules = useQuery({ queryKey: ['rules'], queryFn: api.rules });
  const audit = useQuery({ queryKey: ['audit'], queryFn: api.audit });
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
    onSuccess: () => setNotice('Friday is checking the business now. The report arrives in Chat.'),
  });
  const daily = useMutation({
    mutationFn: (enabled: boolean) => api.dailyReview(enabled, hour),
    onSuccess: (_, enabled) =>
      setNotice(enabled ? `Daily check scheduled at ${hour}:00.` : 'Daily check turned off.'),
  });

  return (
    <section className="space-y-8">
      <h1 className="text-2xl font-semibold">Settings</h1>
      {notice && <p className="rounded-xl bg-good/10 px-4 py-2 text-sm">{notice}</p>}

      <div className="rounded-2xl border border-line bg-card p-5">
        <h2 className="font-semibold">Daily business check</h2>
        <p className="text-sm text-muted">
          Friday checks stock and orders, and asks before spending.
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => review.mutate()}
            disabled={review.isPending}
            className="rounded-lg bg-brand px-4 py-2 text-sm font-medium text-brand-ink"
          >
            Run it now
          </button>
          <label className="ms-2 text-sm">
            Every day at{' '}
            <select
              value={hour}
              onChange={(e) => setHour(Number(e.target.value))}
              className="rounded border border-line bg-paper px-1 py-0.5"
            >
              {HOURS.map((h) => (
                <option key={h} value={h}>
                  {h}:00
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            onClick={() => daily.mutate(true)}
            className="rounded-lg border border-line px-3 py-2 text-sm"
          >
            Schedule
          </button>
          <button
            type="button"
            onClick={() => daily.mutate(false)}
            className="rounded-lg border border-line px-3 py-2 text-sm"
          >
            Turn off
          </button>
        </div>
      </div>

      <div className="rounded-2xl border border-line bg-card p-5">
        <h2 className="font-semibold">What Friday may do on its own</h2>
        <ul className="mt-3 space-y-2">
          {rules.data?.length === 0 && (
            <li className="text-sm text-muted">
              Defaults: Friday asks before anything that costs money.
            </li>
          )}
          {rules.data?.map((r) => (
            <li
              key={r.id}
              className="flex flex-wrap items-center gap-2 rounded-xl bg-paper p-3 text-sm"
            >
              <span
                className={`rounded-full px-2 py-0.5 text-xs ${r.state === 'Active' ? 'bg-good/15 text-good' : r.state === 'Proposed' ? 'bg-warn/20' : 'text-muted'}`}
              >
                {r.state}
              </span>
              <span className="flex-1">{r.sentence ?? `${r.riskTier}: ${r.mode}`}</span>
              {r.state === 'Proposed' && (
                <>
                  <button
                    type="button"
                    onClick={() => rule.mutate({ id: r.id, ok: true })}
                    className="rounded-lg bg-brand px-3 py-1 text-brand-ink"
                  >
                    Confirm
                  </button>
                  <button
                    type="button"
                    onClick={() => rule.mutate({ id: r.id, ok: false })}
                    className="rounded-lg border border-line px-3 py-1"
                  >
                    No
                  </button>
                </>
              )}
            </li>
          ))}
        </ul>
      </div>

      <div className="rounded-2xl border border-line bg-card p-5">
        <h2 className="font-semibold">Activity</h2>
        <ul className="mt-3 max-h-80 space-y-1 overflow-y-auto font-mono text-xs">
          {audit.data?.map((a) => (
            <li key={`${a.at}-${a.action}-${JSON.stringify(a.data).length}`} className="flex gap-3">
              <span className="text-muted">{new Date(a.at).toLocaleTimeString()}</span>
              <span>{a.action}</span>
              <span className="text-muted">{a.actor}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
