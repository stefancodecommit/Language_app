import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createApiClient } from './api/client.js';
import { ApiProvider } from './api/context.js';
import { AppRoutes } from './App.js';
import { FirstRun } from './components/FirstRun.js';
import './i18n/index.js';
import './styles.css';

const bridge = window.langapp ?? { apiBase: '/api/v1', token: '' };
const client = createApiClient({ bridge });
const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 5_000, retry: 1 } },
});

const root = document.getElementById('root');
if (root) {
  createRoot(root).render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <ApiProvider client={client}>
          <BrowserRouter>
            <FirstRun />
            <AppRoutes />
          </BrowserRouter>
        </ApiProvider>
      </QueryClientProvider>
    </StrictMode>,
  );
}
