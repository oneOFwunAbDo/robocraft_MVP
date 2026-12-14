import { Fragment, type ReactNode } from 'react';

/**
 * The little markdown Friday writes (bold, italics, code, lists, paragraphs), rendered as React
 * elements. No HTML is ever injected.
 */
export function Markdown({ text }: { text: string }) {
  const blocks = text.trim().split(/\n{2,}/);
  return (
    <>
      {blocks.map((block, i) => {
        const lines = block.split('\n');
        const key = `${i}-${block.length}`;
        if (lines.length >= 2 && lines.every((l) => /^\s*\|.*\|\s*$/.test(l))) {
          const cells = (l: string) =>
            l
              .trim()
              .replace(/^\||\|$/g, '')
              .split('|')
              .map((c) => c.trim());
          const rows = lines.filter((l) => !/^\s*\|[\s:|-]+\|\s*$/.test(l)).map(cells);
          const [head, ...body] = rows;
          return (
            <div key={key} className="my-3 overflow-x-auto">
              <table className="w-full border-collapse text-sm">
                <thead>
                  <tr>
                    {(head ?? []).map((c, j) => (
                      <th
                        // biome-ignore lint/suspicious/noArrayIndexKey: cells of a finished message never reorder
                        key={j}
                        className="border-b px-2 py-1.5 text-start font-medium text-muted-foreground"
                      >
                        {inline(c)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {body.map((r, j) => (
                    // biome-ignore lint/suspicious/noArrayIndexKey: rows of a finished message never reorder
                    <tr key={j} className="border-b border-border/60">
                      {r.map((c, k) => (
                        // biome-ignore lint/suspicious/noArrayIndexKey: cells of a finished message never reorder
                        <td key={k} className="px-2 py-1.5 align-top">
                          {inline(c)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        }
        // Runs of list lines become lists; other lines become paragraphs with line breaks.
        const runs: { kind: 'ul' | 'ol' | 'p'; lines: string[] }[] = [];
        for (const l of lines) {
          const kind = /^\s*[-*•]\s+/.test(l) ? 'ul' : /^\s*\d+[.)]\s+/.test(l) ? 'ol' : 'p';
          const last = runs.at(-1);
          if (last?.kind === kind) last.lines.push(l);
          else runs.push({ kind, lines: [l] });
        }
        return (
          <Fragment key={key}>
            {runs.map((run, r) =>
              run.kind === 'p' ? (
                // biome-ignore lint/suspicious/noArrayIndexKey: parts of a finished message never reorder
                <p key={r} className="my-2 first:mt-0 last:mb-0">
                  {run.lines.map((l, j) => (
                    // biome-ignore lint/suspicious/noArrayIndexKey: lines of a finished message never reorder
                    <Fragment key={j}>
                      {j > 0 && <br />}
                      {inline(l)}
                    </Fragment>
                  ))}
                </p>
              ) : (
                <run.kind
                  // biome-ignore lint/suspicious/noArrayIndexKey: parts of a finished message never reorder
                  key={r}
                  className={`my-2 space-y-1 ps-5 ${run.kind === 'ol' ? 'list-decimal' : 'list-disc'}`}
                >
                  {run.lines.map((l, j) => (
                    // biome-ignore lint/suspicious/noArrayIndexKey: lines of a finished message never reorder
                    <li key={j}>{inline(l.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, ''))}</li>
                  ))}
                </run.kind>
              ),
            )}
          </Fragment>
        );
      })}
    </>
  );
}

function inline(text: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re =
    /(\[[^\]]+\]\(https?:\/\/[^\s)]+\)|https?:\/\/[^\s)<>]+[^\s)<>.,;:!?'"]|\*\*[^*]+\*\*|`[^`]+`|\*[^*\s][^*]*\*|_[^_\s][^_]*_)/g;
  let last = 0;
  let n = 0;
  for (const m of text.matchAll(re)) {
    const at = m.index ?? 0;
    if (at > last) out.push(text.slice(last, at));
    const t = m[0];
    const k = `${n++}`;
    const md = /^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/.exec(t);
    if (md || /^https?:\/\//.test(t)) {
      const href = md ? (md[2] ?? '') : t;
      out.push(
        <a
          key={k}
          href={href}
          target="_blank"
          rel="noreferrer"
          className="font-medium text-brand underline underline-offset-4 break-all"
        >
          {md
            ? md[1]
            : href.replace(/^https?:\/\//, '').slice(0, 48) + (href.length > 56 ? '…' : '')}
        </a>,
      );
    } else if (t.startsWith('**'))
      out.push(
        <strong key={k} className="font-semibold">
          {t.slice(2, -2)}
        </strong>,
      );
    else if (t.startsWith('`'))
      out.push(
        <code key={k} className="rounded bg-muted px-1 py-0.5 font-mono text-[0.9em]">
          {t.slice(1, -1)}
        </code>,
      );
    else out.push(<em key={k}>{t.slice(1, -1)}</em>);
    last = at + t.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}
