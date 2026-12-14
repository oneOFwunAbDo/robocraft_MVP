/** Folds text for matching: case, Latin accents, Arabic letter variants and diacritics. */
export function fold(s: string): string {
  return s
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[ً-ٰٟـ]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}+@.]+/gu, ' ')
    .trim();
}

/** Memories that share the most query words come first; ones sharing none are left out. */
export function search<T extends { text: string }>(
  query: string,
  items: readonly T[],
  limit = 10,
): T[] {
  const words = fold(query)
    .split(' ')
    .filter((w) => w.length > 1);
  if (words.length === 0) return [];
  return items
    .map((item) => {
      const text = fold(item.text);
      return { item, hits: words.filter((w) => text.includes(w)).length };
    })
    .filter((x) => x.hits > 0)
    .sort((a, b) => b.hits - a.hits)
    .slice(0, limit)
    .map((x) => x.item);
}
