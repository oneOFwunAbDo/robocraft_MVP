import Constants from 'expo-constants';
import * as SecureStore from 'expo-secure-store';
import { createContext, type ReactNode, useContext, useEffect, useState } from 'react';

const TOKEN = 'friday.token';

/** The server this build talks to, set when the app is built (FRIDAY_API_URL). */
export const API_URL =
  (Constants.expoConfig?.extra?.apiUrl as string | undefined) ?? 'http://10.0.2.2:3000';

interface Session {
  readonly ready: boolean;
  readonly token: string | null;
  readonly apiUrl: string;
  signIn(token: string): Promise<void>;
  signOut(): Promise<void>;
}

const SessionContext = createContext<Session | null>(null);

/** The token lives in the Android keystore (SecureStore), never in plain storage. */
export function SessionProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [token, setToken] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      setToken(await SecureStore.getItemAsync(TOKEN));
      setReady(true);
    })();
  }, []);

  const value: Session = {
    ready,
    token,
    apiUrl: API_URL,
    signIn: async (t) => {
      await SecureStore.setItemAsync(TOKEN, t);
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
