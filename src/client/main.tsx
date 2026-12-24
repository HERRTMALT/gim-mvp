import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { ErrorBoundary } from './components/ErrorBoundary';
import { restorePersistedQueries, startQueryPersistence } from './lib/offline-cache';
import { applyStoredPreferences } from './lib/preferences';
import { queryClient } from './lib/query-client';
import './index.css';

applyStoredPreferences();

const container = document.getElementById('root');

if (!container) {
  throw new Error('No se encontró el contenedor #root');
}

void restorePersistedQueries(queryClient).finally(() => {
  startQueryPersistence(queryClient);
  createRoot(container).render(
    <StrictMode>
      <ErrorBoundary>
        <App />
      </ErrorBoundary>
    </StrictMode>,
  );
});
