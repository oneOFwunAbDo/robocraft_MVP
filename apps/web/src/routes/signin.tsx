import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { type FormEvent, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Separator } from '@/components/ui/separator';
import { Logo } from '../components/page';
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
    <main className="mx-auto grid min-h-dvh max-w-5xl items-center gap-12 px-5 py-12 md:grid-cols-[1.15fr_1fr] md:gap-16">
      <section className="animate-rise">
        <Logo size="lg" />
        <h1 className="mt-10 text-4xl leading-[1.1] font-semibold tracking-tight text-balance md:text-5xl">
          A partner who minds the business, and calls when it needs your yes.
        </h1>
        <p className="mt-5 max-w-md text-base text-muted-foreground">
          Friday learns how your business runs, handles the routine, and asks before anything that
          costs money or speaks for you.
        </p>
        <p className="mt-4 text-base text-muted-foreground" dir="rtl" lang="ar">
          جمعة، شريكك اللي بيتابع الشغل وبرن عليك لما بدّه موافقتك.
        </p>
      </section>

      <Card className="animate-rise">
        <CardHeader>
          <CardTitle className="text-lg">Start here</CardTitle>
          <CardDescription>Two answers, then Friday's first day begins.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={submit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="name">Your name</Label>
              <Input
                id="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                autoComplete="name"
                dir="auto"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="business">Business name</Label>
              <Input
                id="business"
                value={business}
                onChange={(e) => setBusiness(e.target.value)}
                autoComplete="organization"
                dir="auto"
              />
            </div>
            <Button type="submit" size="lg" className="w-full" disabled={!ready}>
              Start Friday's first day
            </Button>
            <p className="text-xs text-muted-foreground">
              Development sign-in, no password. Production uses a real identity provider.
            </p>
          </form>
          <Separator className="my-5" />
          <p className="text-sm font-medium">Or try a sample business</p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Made-up data: a filled-in profile and a stock list with items running low.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {SAMPLES.map((s) => (
              <Button
                key={s.id}
                variant="outline"
                size="sm"
                disabled={loading !== null}
                onClick={() => void sample(s)}
              >
                {loading === s.id ? 'Opening…' : s.label}
              </Button>
            ))}
          </div>
          {failed && <p className="mt-2 text-sm text-destructive">{failed}</p>}
        </CardContent>
      </Card>
    </main>
  );
}
