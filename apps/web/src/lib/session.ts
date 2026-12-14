/** The signed-in session token, kept in localStorage (account sessions; dev tokens for samples). */
const KEY = 'friday.token';

export const API_URL: string = import.meta.env.VITE_API_URL ?? 'http://localhost:3000';

export function getToken(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export function setToken(token: string | null): void {
  try {
    if (token) localStorage.setItem(KEY, token);
    else localStorage.removeItem(KEY);
  } catch {
    // Private mode: the session lasts until reload.
  }
}

const slug = (s: string) =>
  s
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'x';

export function devToken(business: string, name: string): string {
  const clean = (s: string) => s.replace(/:/g, ' ').trim();
  return `dev:${slug(business)}:${slug(name)}:${clean(name)}:${clean(business)}`;
}
