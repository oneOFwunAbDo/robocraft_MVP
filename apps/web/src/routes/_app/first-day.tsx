import {
  CHAPTERS,
  copyFor,
  type OnboardingProgressDto,
  type Question,
  questionById,
} from '@friday/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { Check, Phone } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { PageHeader } from '../../components/ui';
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
      <PageHeader
        title="Friday's First Day"
        sub="Teach Friday about you and the business. A few quick cards; stop whenever you like."
      />

      <TrustMeter percent={p.trustPercent} />

      <ol className="-mx-4 my-6 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
        {p.chapters.map((c) => {
          const meta = CHAPTERS.find((x) => x.id === c.id);
          const current = c.id === chapter?.id;
          return (
            <li
              key={c.id}
              title={c.done ? meta?.badge[lang] : undefined}
              aria-current={current ? 'step' : undefined}
              className={`flex shrink-0 items-center gap-2 rounded-full border px-3 py-1.5 text-sm ${
                c.done
                  ? 'border-transparent bg-sunk text-muted'
                  : current
                    ? 'border-accent bg-card font-medium text-ink'
                    : 'border-line text-muted'
              }`}
            >
              {c.done ? (
                <Check className="size-4 text-good" aria-hidden />
              ) : (
                <span className="text-xs tabular-nums">
                  {c.answered}/{c.total}
                </span>
              )}
              <span dir="auto">{meta?.title[lang]}</span>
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
        <div className="surface animate-rise p-8 text-center">
          <span className="mx-auto mb-4 inline-flex size-12 items-center justify-center rounded-full bg-good/15 text-good">
            <Check className="size-6" aria-hidden />
          </span>
          <p className="text-xl font-semibold">Friday's first day is done.</p>
          <p className="mt-1 text-muted">
            It will still ask the odd question when a task needs it.
          </p>
        </div>
      )}

      {p.proposedRules.length > 0 && (
        <div className="surface mt-6 animate-rise p-5 md:p-6" data-testid="proposed-rules">
          <h2 className="text-lg font-semibold">Confirm what Friday may do</h2>
          <p className="mb-4 text-sm text-muted">
            Nothing changes until you confirm. Answers on a call never switch these on by
            themselves.
          </p>
          <ul className="space-y-2">
            {p.proposedRules.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-3 rounded-xl bg-sunk p-3">
                <span className="min-w-0 flex-1 basis-56" dir="auto">
                  {r.sentence}
                </span>
                <button
                  type="button"
                  disabled={rule.isPending}
                  onClick={() => rule.mutate({ id: r.id, ok: true })}
                  className="btn-primary px-3 py-1.5 text-sm"
                >
                  Confirm
                </button>
                <button
                  type="button"
                  disabled={rule.isPending}
                  onClick={() => rule.mutate({ id: r.id, ok: false })}
                  className="btn-quiet px-3 py-1.5 text-sm"
                >
                  No
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <button
        type="button"
        className="press mx-auto mt-8 flex items-center gap-2 text-muted"
        onClick={() => void call.startCall()}
      >
        <Phone className="size-4" aria-hidden />
        Rather talk? Do the interview on a call
      </button>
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
      <div className="mb-2 flex items-baseline justify-between text-sm">
        <span className="font-medium">Trust</span>
        <span className="text-muted">
          {label}, <span className="tabular-nums">{Math.round(percent)}%</span>
        </span>
      </div>
      <div
        className="h-2 overflow-hidden rounded-full bg-sunk"
        role="progressbar"
        aria-valuenow={Math.round(percent)}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label="Trust meter"
      >
        <div
          className="h-full origin-left rounded-full bg-accent"
          style={{
            width: `${Math.max(2, percent)}%`,
            transition: 'width 600ms var(--ease-out)',
          }}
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
      className="surface animate-rise p-6 md:p-8"
      data-testid="question"
      data-question={q.id}
    >
      <div className="mb-4 flex items-center justify-between text-sm text-muted">
        <span>{props.chapterTitle}</span>
        <button
          type="button"
          className="press rounded-full border border-line px-3 py-1 text-xs"
          onClick={() => props.onLang(lang === 'en' ? 'ar' : 'en')}
        >
          {lang === 'en' ? 'عربي' : 'English'}
        </button>
      </div>
      <h2 className="text-2xl leading-snug font-semibold tracking-tight text-balance">
        {copyFor(q, lang, props.humor)}
      </h2>

      <div className="mt-6">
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
                className="press rounded-xl border border-line bg-paper px-4 py-3.5 text-start font-medium [@media(hover:hover)]:hover:border-accent"
              >
                {o.label[lang]}
              </button>
            ))}
          </div>
        ) : slider ? (
          <div>
            <div className="mb-3 text-center text-4xl font-semibold tracking-tight tabular-nums">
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
              className="w-full accent-[var(--color-accent)]"
            />
            <button
              type="button"
              disabled={props.busy}
              onClick={() => submit(num)}
              className="btn-primary mt-5 w-full"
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
              className="field flex-1 bg-paper"
            />
            <button type="submit" disabled={props.busy || !text.trim()} className="btn-primary">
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
        className="press mt-5 text-sm text-muted underline underline-offset-4"
      >
        {lang === 'ar' ? 'بعدين' : 'Ask me later'}
      </button>
    </article>
  );
}
