import { type AuthIdentity, AuthPort, defineAdapter, definePlugin } from '@friday/adapter-kit';
import { z } from 'zod';

/**
 * Sign-in for local development and demos without an identity provider.
 * A token is "dev:<org>:<user>[:<name>[:<business name>]]", e.g. "dev:bakery:ahmad:Ahmad". Anyone can mint one,
 * so the adapter refuses to start in production.
 */
export function parseDevToken(token: string): AuthIdentity | null {
  const m = token.match(
    /^dev:([a-z0-9-]{1,40}):([a-z0-9-]{1,40})(?::([^:]{1,60}))?(?::([^:]{1,80}))?$/i,
  );
  if (!m) return null;
  const [, org, user, name, orgName] = m;
  return {
    orgId: `dev-${org}`,
    orgName: orgName ?? (org === 'bakery' ? 'Al-Nour Bakery' : `${org} (dev)`),
    userId: `dev-${org}-${user}`,
    ...(name ? { name } : {}),
  };
}

export default definePlugin({
  id: 'auth-dev',
  version: '0.1.0',
  factories: [
    defineAdapter({
      port: AuthPort,
      id: 'dev',
      configSchema: z.object({ allowInProduction: z.literal(false).default(false) }),
      create: () => {
        if (process.env.NODE_ENV === 'production') {
          throw new Error(
            'auth-dev is for development only. Bind AuthPort to a real provider (clerk).',
          );
        }
        return { verify: async (token: string) => parseDevToken(token) };
      },
    }),
  ],
});
