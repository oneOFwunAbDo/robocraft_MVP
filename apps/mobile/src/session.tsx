import Constants from 'expo-constants';
import * as SecureStore from 'expo-secure-store';
import { createContext, type ReactNode, useContext, useEffect, useState } from 'react';

const TOKEN = 'friday.token';
const API = 'friday.apiUrl';

const defaultApiUrl =
  (Constants.expoConfig?.extra?.apiUrl as string | undefined) ?? 'http://10.0.2.2:3000';

interface Session {
  readonly ready: boolean;
  readonly token: string | null;
  readonly apiUrl: string;
  signIn(token: string, apiUrl: string): Promise<void>;
  signOut(): Promise<void>;
}

const SessionContext = createContext<Session | null>(null);

/** The token lives in the Android keystore (SecureStore), never in plain storage. */
export function SessionProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [apiUrl, setApiUrl] = useState(defaultApiUrl);

  useEffect(() => {
    void (async () => {
      setToken(await SecureStore.getItemAsync(TOKEN));
      setApiUrl((await SecureStore.getItemAsync(API)) ?? defaultApiUrl);
      setReady(true);
    })();
  }, []);

  const value: Session = {
    ready,
    token,
    apiUrl,
    signIn: async (t, url) => {
      await SecureStore.setItemAsync(TOKEN, t);
      await SecureStore.setItemAsync(API, url);
      setApiUrl(url);
      setToken(t);
    },
    signOut: async () => {
      await SecureStore.deleteItemAsync(TOKEN);
      setToken(null);
    },
  };
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): Session {
  const s = useContext(SessionContext);
  if (!s) throw new Error('useSession outside SessionProvider');
  return s;
}

const slug = (s: string) =>
  s
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'x';

/** Development sign-in token (auth-dev). Production uses a real identity provider. */
export function devToken(business: string, name: string): string {
  const clean = (s: string) => s.replace(/:/g, ' ').trim();
  return `dev:${slug(business)}:${slug(name)}:${clean(name)}:${clean(business)}`;
}
