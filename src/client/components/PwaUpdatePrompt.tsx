import { useEffect, useState } from 'react';
import { Button } from './ui';
import { applyPwaUpdate, registerPwa, subscribePwaUpdate } from '../lib/pwa';

export function PwaUpdatePrompt() {
  const [updateReady, setUpdateReady] = useState(false);

  useEffect(() => {
    const unsubscribe = subscribePwaUpdate(() => setUpdateReady(true));
    registerPwa();
    return unsubscribe;
  }, []);

  if (!updateReady) return null;

  return (
    <div
      role="status"
      className="fixed inset-x-3 bottom-3 z-50 mx-auto flex max-w-md items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-lg"
    >
      <span className="text-sm font-medium text-slate-700">Hay una versión nueva disponible.</span>
      <Button size="sm" onClick={applyPwaUpdate}>
        Actualizar
      </Button>
    </div>
  );
}
