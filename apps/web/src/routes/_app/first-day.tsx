import {
  CHAPTERS,
  copyFor,
  type OnboardingProgressDto,
  type Question,
  questionById,
} from '@friday/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { type FormEvent, useState } from 'react';
import { api } from '../../lib/api';
import { useCall } from '../../lib/call';
import { useMe } from '../_app';

export const Route = createFileRoute('/_app/first-day')({ component: FirstDay });

type Lang = 'en' | 'ar';

function FirstDay() {
  const me = useMe().data;
  const queryClient = useQueryClient();
  const call = useCall();
  const progress = useQuery({ queryKey: ['onboarding'], queryFn: api.onboarding });
  const [lang, setLang] = useState<Lang>(me?.member.locale === 'ar' ? 'ar' : 'en');
  const set = (p: OnboardingProgressDto) => queryClient.setQueryData(['onboarding'], p);

  const answer = useMutation({
    mutationFn: (v: { id: string; value: unknown }) => api.answer(v.id, v.value),
    onSuccess: (p, v) => {
      set(p);
      if (v.id === 'boss.language' && (v.value === 'ar' || v.value === 'en')) setLang(v.value);
    },
  });
  const skip = useMutation({ mutationFn: (id: string) => api.skip(id, 'later'), onSuccess: set });
  const rule = useMutation({
    mutationFn: (v: { id: string; ok: boolean }) =>
      v.ok ? api.confirmRule(v.id) : api.rejectRule(v.id),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['onboarding'] }),
  });

  const p = progress.data;
  if (!p) return <p className="text-muted">Loading…</p>;
  const nextId = p.next[0];
  const question = nextId ? questionById(nextId) : undefined;
  const chapter = CHAPTERS.find((c) => c.id === question?.chapter);

  return (
    <section className="mx-auto max-w-2xl">
      <header className="mb-6">
        <h1 className="text-2xl font-semibold">Friday's First Day</h1>
        <p className="text-muted">
          Teach Friday about you and the business. Short, a little silly, and you can stop any time.
        </p>
      </header>

      <TrustMeter percent={p.trustPercent} />

      <ol className="my-6 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {p.chapters.map((c) => {
          const meta = CHAPTERS.find((x) => x.id === c.id);
          return (
            <li
              key={c.id}
              title={c.done ? meta?.badge[lang] : undefined}
              className={`rounded-xl border px-3 py-2 text-xs ${c.done ? 'border-good/50 bg-good/10' : c.id === chapter?.id ? 'border-brand' : 'border-line'}`}
            >
              <div className="font-medium" dir="auto">
                {c.done ? '🏅 ' : ''}
                {meta?.title[lang]}
              </div>
              <div className="text-muted">
                {c.answered}/{c.total}
              </div>
            </li>
          );
        })}
      </ol>

      {question ? (
        <QuestionCard
          key={question.id}
          question={question}
          lang={lang}
          humor={p.humorLevel}
          currency={me?.tenant.currency ?? 'JOD'}
          chapterTitle={chapter?.title[lang] ?? ''}
          busy={answer.isPending || skip.isPending}
          error={answer.error?.message ?? null}
          onAnswer={(value) => answer.mutate({ id: question.id, value })}
          onSkip={() => skip.mutate(question.id)}
          onLang={setLang}
        />
      ) : (
        <div className="rounded-2xl border border-good/50 bg-good/10 p-6 text-center">
          <div className="text-4xl">🎉</div>
          <p className="mt-2 text-lg font-medium">Friday's first day is done.</p>
          <p className="text-muted">It will still ask the odd question when a task needs it.</p>
        </div>
      )}

      {p.proposedRules.length > 0 && (
        <div
          className="mt-6 rounded-2xl border border-brand bg-card p-5"
          data-testid="proposed-rules"
        >
          <h2 className="font-semibold">Friday wants to confirm these rules</h2>
          <p className="mb-3 text-sm text-muted">
            Nothing changes until you confirm. Answers on a call never switch these on by
            themselves.
          </p>
          <ul className="space-y-2">
            {p.proposedRules.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-paper p-3">
                <span className="flex-1 text-sm">{r.sentence}</span>
                <button
                  type="button"
                  disabled={rule.isPending}
                  onClick={() => rule.mutate({ id: r.id, ok: true })}
                  className="rounded-lg bg-brand px-3 py-1.5 text-sm font-medium text-brand-ink"
                >
                  Confirm
                </button>
                <button
                  type="button"
                  disabled={rule.isPending}
                  onClick={() => rule.mutate({ id: r.id, ok: false })}
                  className="rounded-lg border border-line px-3 py-1.5 text-sm"
                >
                  No
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <p className="mt-6 text-center text-sm text-muted">
        Rather talk?{' '}
        <button type="button" className="underline" onClick={() => void call.startCall()}>
          Do the interview on a call
        </button>
      </p>
    </section>
  );
}

function TrustMeter({ percent }: { percent: number }) {
  const label =
    percent < 20
      ? 'Intern on day one'
      : percent < 50
        ? 'Getting the hang of it'
        : percent < 85
          ? 'Trusted colleague'
          : 'Basically family';
  return (
    <div>
      <div className="mb-1 flex justify-between text-sm">
        <span className="font-medium">Trust meter</span>
        <span className="text-muted">
          {label} · {Math.round(percent)}%
        </span>
      </div>
      <div
        className="h-3 overflow-hidden rounded-full bg-line"
        role="progressbar"
        aria-valuenow={Math.round(percent)}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label="Trust meter"
      >
        <div
          className="h-full rounded-full bg-brand transition-all duration-700"
          style={{ width: `${percent}%` }}
        />
      </div>
    </div>
  );
}

function QuestionCard(props: {
  question: Question;
  lang: Lang;
  humor: OnboardingProgressDto['humorLevel'];
  currency: string;
  chapterTitle: string;
  busy: boolean;
  error: string | null;
  onAnswer: (value: unknown) => void;
  onSkip: () => void;
  onLang: (l: Lang) => void;
}) {
  const { question: q, lang } = props;
  const slider = q.slider;
  const [text, setText] = useState('');
  const [num, setNum] = useState(
    slider ? Math.round((slider.min + slider.max) / 4 / slider.step) * slider.step : 0,
  );
  const [invalid, setInvalid] = useState<string | null>(null);

  const submit = (value: unknown) => {
    const parsed = q.value.safeParse(value);
    if (!parsed.success) {
      setInvalid(lang === 'ar' ? 'هاي الإجابة مش زابطة' : "That answer doesn't fit. Try again?");
      return;
    }
    props.onAnswer(parsed.data);
  };
  const onText = (e: FormEvent) => {
    e.preventDefault();
    submit(text);
  };
  const unit = slider?.unit === 'currency' ? props.currency : (slider?.unit ?? '');

  return (
    <article
      dir={lang === 'ar' ? 'rtl' : 'ltr'}
      className="rounded-3xl border border-line bg-card p-6 shadow-sm"
      data-testid="question"
      data-question={q.id}
    >
      <div className="mb-3 flex items-center justify-between text-xs text-muted">
        <span>{props.chapterTitle}</span>
        <button
          type="button"
          className="rounded-full border border-line px-2 py-0.5"
          onClick={() => props.onLang(lang === 'en' ? 'ar' : 'en')}
        >
          {lang === 'en' ? 'عربي' : 'English'}
        </button>
      </div>
      <h2 className="text-xl leading-snug font-semibold">{copyFor(q, lang, props.humor)}</h2>

      <div className="mt-5">
        {q.options ? (
          <div
            className={`grid gap-2 ${q.options.length === 2 ? 'grid-cols-2' : 'sm:grid-cols-2'}`}
          >
            {q.options.map((o) => (
              <button
                key={o.value}
                type="button"
                disabled={props.busy}
                onClick={() => submit(o.value)}
                className="rounded-2xl border border-line bg-paper px-4 py-3 text-start font-medium transition hover:-translate-y-0.5 hover:border-brand disabled:opacity-50"
              >
                {o.label[lang]}
              </button>
            ))}
          </div>
        ) : slider ? (
          <div>
            <div className="mb-2 text-center text-3xl font-semibold tabular-nums">
              {num.toLocaleString()} <span className="text-base text-muted">{unit}</span>
            </div>
            <input
              type="range"
              aria-label={copyFor(q, lang, 'off')}
              min={slider.min}
              max={slider.max}
              step={slider.step}
              value={num}
              onChange={(e) => {
                setNum(Number(e.target.value));
                setInvalid(null);
              }}
              className="w-full accent-[var(--color-brand)]"
            />
            <button
              type="button"
              disabled={props.busy}
              onClick={() => submit(num)}
              className="mt-4 w-full rounded-xl bg-brand py-2.5 font-medium text-brand-ink disabled:opacity-50"
            >
              {lang === 'ar' ? 'تمام' : "That's it"}
            </button>
          </div>
        ) : (
          <form onSubmit={onText} className="flex gap-2">
            <input
              aria-label={copyFor(q, lang, 'off')}
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                setInvalid(null);
              }}
              dir="auto"
              className="flex-1 rounded-xl border border-line bg-paper px-3 py-2.5 outline-none focus:border-brand"
            />
            <button
              type="submit"
              disabled={props.busy || !text.trim()}
              className="rounded-xl bg-brand px-4 font-medium text-brand-ink disabled:opacity-50"
            >
              {lang === 'ar' ? 'جاوب' : 'Answer'}
            </button>
          </form>
        )}
      </div>

      {(invalid ?? props.error) && (
        <p className="mt-3 text-sm text-bad">{invalid ?? props.error}</p>
      )}
      <button
        type="button"
        disabled={props.busy}
        onClick={props.onSkip}
        className="mt-4 text-sm text-muted underline"
      >
        {lang === 'ar' ? 'بعدين' : 'Ask me later'}
      </button>
    </article>
  );
}
