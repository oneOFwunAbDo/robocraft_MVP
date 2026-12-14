import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { type FormEvent, useState } from 'react';
import { Logo } from '../components/ui';
import { openSample, SAMPLES, type Sample } from '../lib/samples';
import { devToken, setToken } from '../lib/session';

export const Route = createFileRoute('/signin')({ component: SignIn });

function SignIn() {
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [business, setBusiness] = useState('');
  const ready = name.trim() && business.trim();
  const [loading, setLoading] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);

  const sample = async (s: Sample) => {
    setLoading(s.id);
    setFailed(null);
    try {
      await openSample(s);
      void navigate({ to: '/stock' });
    } catch (error) {
      setToken(null);
      setFailed(`Couldn't open the sample: ${(error as Error).message}`);
      setLoading(null);
    }
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!ready) return;
    setToken(devToken(business, name));
    void navigate({ to: '/first-day' });
  };

  return (
    <main className="mx-auto grid min-h-dvh max-w-5xl items-center gap-10 px-5 py-12 md:grid-cols-[1.1fr_1fr] md:gap-16">
      <section className="animate-rise">
        <Logo size="lg" />
        <h1 className="mt-8 text-[40px] leading-[1.08] font-semibold tracking-tight text-balance md:text-[52px]">
          A partner who minds the business, and calls when it needs your yes.
        </h1>
        <p className="mt-5 max-w-md text-lg text-muted">
          Friday learns how your business runs, handles the routine, and asks before anything that
          costs money or speaks for you.
        </p>
        <p className="mt-6 text-lg text-muted" dir="rtl" lang="ar">
          جمعة، شريكك اللي بيتابع الشغل وبرن عليك لما بدّه موافقتك.
        </p>
      </section>

      <form
        onSubmit={submit}
        className="surface animate-rise space-y-5 p-6 shadow-[0_1px_0_var(--color-line),0_20px_40px_-24px_rgb(20_33_61/0.35)] [animation-delay:60ms] md:p-8"
      >
        <div>
          <h2 className="text-xl font-semibold">Start here</h2>
          <p className="mt-1 text-sm text-muted">Two answers, then Friday's first day begins.</p>
        </div>
        <label className="block">
          <span className="mb-1.5 block text-sm font-medium">Your name</span>
          <input
            className="field"
            value={name}
            onChange={(e) => setName(e.target.value)}
            autoComplete="name"
            dir="auto"
          />
        </label>
        <label className="block">
          <span className="mb-1.5 block text-sm font-medium">Business name</span>
          <input
            className="field"
            value={business}
            onChange={(e) => setBusiness(e.target.value)}
            autoComplete="organization"
            dir="auto"
          />
        </label>
        <button type="submit" className="btn-primary w-full py-3" disabled={!ready}>
          Start Friday's first day
        </button>
        <p className="text-xs text-muted">
          Development sign-in, no password. Production uses a real identity provider.
        </p>
        <div className="border-t border-line pt-5">
          <p className="text-sm font-medium">Or try a sample business</p>
          <p className="mt-0.5 text-xs text-muted">
            Made-up data: a filled-in profile and a stock list with items running low.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {SAMPLES.map((s) => (
              <button
                key={s.id}
                type="button"
                disabled={loading !== null}
                onClick={() => void sample(s)}
                className="btn-quiet rounded-full px-4 py-2 text-sm"
              >
                {loading === s.id ? 'Opening…' : s.label}
              </button>
            ))}
          </div>
          {failed && <p className="mt-2 text-sm text-bad">{failed}</p>}
        </div>
      </form>
    </main>
  );
}
