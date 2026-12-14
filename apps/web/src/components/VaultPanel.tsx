import type { VaultEntryInput } from '@friday/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CreditCard, KeyRound, Lock, Trash2 } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { api } from '../lib/api';

type Kind = 'card' | 'login';

/**
 * Cards and logins Friday may use. What's typed here goes to the server once and is stored
 * encrypted; it never comes back to this screen or to the model, only a hint like "Visa •••• 4242".
 */
export function VaultPanel() {
  const queryClient = useQueryClient();
  const entries = useQuery({ queryKey: ['vault'], queryFn: api.vault });
  const [kind, setKind] = useState<Kind | null>(null);
  const [error, setError] = useState<string | null>(null);
  const refresh = () => void queryClient.invalidateQueries({ queryKey: ['vault'] });
  const add = useMutation({
    mutationFn: api.addToVault,
    onSuccess: () => {
      setKind(null);
      setError(null);
      refresh();
    },
    onError: (e) => setError(e instanceof Error ? e.message : String(e)),
  });
  const remove = useMutation({ mutationFn: api.removeFromVault, onSuccess: refresh });

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    const entry: VaultEntryInput =
      kind === 'card'
        ? {
            kind: 'card',
            label: f.label ?? '',
            name: f.name ?? '',
            number: f.number ?? '',
            expiry: f.expiry ?? '',
            cvc: f.cvc ?? '',
          }
        : {
            kind: 'login',
            label: f.label ?? '',
            site: f.site ?? '',
            username: f.username ?? '',
            password: f.password ?? '',
          };
    add.mutate(entry);
  };

  return (
    <div className="space-y-3">
      <ul className="space-y-2">
        {entries.data?.length === 0 && <li className="text-sm text-muted">Nothing saved yet.</li>}
        {entries.data?.map((e) => (
          <li key={e.id} className="flex items-center gap-3 rounded-xl bg-sunk p-3 text-sm">
            {e.kind === 'card' ? (
              <CreditCard className="size-4 shrink-0 text-muted" aria-hidden />
            ) : (
              <KeyRound className="size-4 shrink-0 text-muted" aria-hidden />
            )}
            <span className="min-w-0 flex-1">
              <span className="font-medium">{e.label}</span>
              <span className="ms-2 text-muted">
                {e.hint}
                {e.site ? ` · ${e.site}` : ''}
              </span>
            </span>
            <button
              type="button"
              aria-label={`Remove ${e.label}`}
              onClick={() => remove.mutate(e.id)}
              className="btn-quiet p-2"
            >
              <Trash2 className="size-4" aria-hidden />
            </button>
          </li>
        ))}
      </ul>

      {kind === null ? (
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setKind('card')} className="btn-quiet">
            <CreditCard className="size-4" aria-hidden /> Add a card
          </button>
          <button type="button" onClick={() => setKind('login')} className="btn-quiet">
            <KeyRound className="size-4" aria-hidden /> Add a login
          </button>
        </div>
      ) : (
        <form
          onSubmit={submit}
          className="grid gap-3 rounded-xl border border-line p-4 sm:grid-cols-2"
        >
          <Input
            name="label"
            label="Name it"
            placeholder={kind === 'card' ? 'Business Visa' : 'Supplier portal'}
          />
          {kind === 'card' ? (
            <>
              <Input name="name" label="Name on card" autoComplete="cc-name" />
              <Input
                name="number"
                label="Card number"
                inputMode="numeric"
                autoComplete="cc-number"
              />
              <div className="grid grid-cols-2 gap-3">
                <Input name="expiry" label="Expiry" placeholder="MM/YY" autoComplete="cc-exp" />
                <Input
                  name="cvc"
                  label="CVC"
                  inputMode="numeric"
                  autoComplete="cc-csc"
                  type="password"
                />
              </div>
            </>
          ) : (
            <>
              <Input name="site" label="Website" placeholder="shop.example" />
              <Input name="username" label="Username or email" autoComplete="off" />
              <Input name="password" label="Password" type="password" autoComplete="new-password" />
            </>
          )}
          <p className="flex items-start gap-2 text-xs text-muted sm:col-span-2">
            <Lock className="mt-0.5 size-3.5 shrink-0" aria-hidden />
            Stored encrypted. Friday never sees it: it fills it straight into the page, logins only
            on their own website, and every payment waits for your hold-to-sign.
          </p>
          {error && (
            <p role="alert" className="text-sm text-bad sm:col-span-2">
              {error}
            </p>
          )}
          <div className="flex gap-2 sm:col-span-2">
            <button type="submit" disabled={add.isPending} className="btn-primary">
              Save
            </button>
            <button type="button" onClick={() => setKind(null)} className="btn-quiet">
              Cancel
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

function Input({
  name,
  label,
  ...rest
}: { name: string; label: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="block text-sm font-medium">
      <span className="mb-1.5 block">{label}</span>
      <input name={name} required className="field" {...rest} />
    </label>
  );
}
