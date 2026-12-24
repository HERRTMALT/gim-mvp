import { useQueryClient } from '@tanstack/react-query';
import { WifiOff } from 'lucide-react';
import { getLastMemberUpdateAt } from '../lib/offline-cache';
import { useOfflineMode } from '../lib/use-offline';
import { formatDateTime } from '../lib/utils';

export function OfflineBanner() {
  const offline = useOfflineMode();
  const queryClient = useQueryClient();

  if (!offline) return null;

  const lastUpdate = getLastMemberUpdateAt(queryClient);
  const savedAt = lastUpdate ? formatDateTime(new Date(lastUpdate).toISOString()) : null;

  return (
    <div role="status" className="border-b border-amber-200 bg-amber-50 text-amber-900">
      <div className="mx-auto flex max-w-5xl items-start gap-2 px-4 py-2 text-xs sm:px-6">
        <WifiOff className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        <p>
          Sin conexión · mostrando datos guardados
          {savedAt ? ` del ${savedAt}` : ''}. Las acciones que guardan cambios están deshabilitadas.
        </p>
      </div>
    </div>
  );
}
