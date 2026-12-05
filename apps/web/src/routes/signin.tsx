import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { type FormEvent, useState } from 'react';
import { devToken, setToken } from '../lib/session';

export const Route = createFileRoute('/signin')({ component: SignIn });

function SignIn() {
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [business, setBusiness] = useState('');

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !business.trim()) return;
    setToken(devToken(business, name));
    void navigate({ to: '/first-day' });
  };

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-4 py-10">
      <div className="mb-8">
        <div className="mb-3 inline-flex size-12 items-center justify-center rounded-2xl bg-brand text-2xl text-brand-ink">
          ج
        </div>
        <h1 className="text-3xl font-semibold tracking-tight">Meet Friday</h1>
        <p className="mt-2 text-muted">
          Your AI business partner. It watches the shop, does the boring parts, and calls you when
          it needs a yes.
        </p>
      </div>
      <form
        onSubmit={submit}
        className="space-y-4 rounded-2xl border border-line bg-card p-6 shadow-sm"
      >
        <label className="block">
          <span className="text-sm font-medium">Your name</span>
          <input
            className="mt-1 w-full rounded-lg border border-line bg-paper px-3 py-2 outline-none focus:border-brand"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Sami"
            autoComplete="name"
          />
        </label>
        <label className="block">
          <span className="text-sm font-medium">Business name</span>
          <input
            className="mt-1 w-full rounded-lg border border-line bg-paper px-3 py-2 outline-none focus:border-brand"
            value={business}
            onChange={(e) => setBusiness(e.target.value)}
            placeholder="Your business name"
            autoComplete="organization"
          />
        </label>
        <button
          type="submit"
          className="w-full rounded-lg bg-brand px-4 py-2.5 font-medium text-brand-ink disabled:opacity-50"
          disabled={!name.trim() || !business.trim()}
        >
          Start Friday's first day
        </button>
        <p className="text-xs text-muted">
          Development sign-in: no password. Production uses a real identity provider.
        </p>
      </form>
    </main>
  );
}
