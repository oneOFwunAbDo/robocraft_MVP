import { type QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createRootRouteWithContext, HeadContent, Outlet, Scripts } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import css from '../styles.css?url';

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1, viewport-fit=cover' },
      { name: 'theme-color', content: '#e9ece8', media: '(prefers-color-scheme: light)' },
      { name: 'theme-color', content: '#0e1526', media: '(prefers-color-scheme: dark)' },
      { name: 'color-scheme', content: 'light dark' },
      { title: 'Friday' },
      {
        name: 'description',
        content: 'Friday, the AI business partner that calls you when it matters.',
      },
    ],
    links: [{ rel: 'stylesheet', href: css }],
  }),
  shellComponent: Shell,
  component: Root,
});

function Root() {
  const { queryClient } = Route.useRouteContext();
  return (
    <QueryClientProvider client={queryClient}>
      <Outlet />
    </QueryClientProvider>
  );
}

function Shell({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body className="min-h-dvh font-sans text-[15px] antialiased">
        {children}
        <Scripts />
      </body>
    </html>
  );
}
