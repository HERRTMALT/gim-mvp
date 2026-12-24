import { useEffect, useState } from 'react';
import { Download, Plus, Share, Smartphone } from 'lucide-react';
import { toast } from 'sonner';
import {
  getPwaInstallMode,
  promptPwaInstall,
  subscribePwaInstall,
  type PwaInstallMode,
} from '../lib/pwa';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Modal,
} from './ui';

function usePwaInstallMode(): PwaInstallMode {
  const [mode, setMode] = useState(getPwaInstallMode);
  useEffect(() => subscribePwaInstall(() => setMode(getPwaInstallMode())), []);
  return mode;
}

function useInstallAction(mode: PwaInstallMode) {
  const [iosOpen, setIosOpen] = useState(false);

  const install = async () => {
    if (mode === 'ios') {
      setIosOpen(true);
      return;
    }
    if (mode !== 'prompt') return;
    try {
      await promptPwaInstall();
    } catch {
      toast.error('No pudimos abrir el instalador. Probá desde el menú del navegador.');
    }
  };

  return { iosOpen, closeIos: () => setIosOpen(false), install };
}

function IosInstallModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Instalar en iPhone o iPad"
      description="Agregá Herrt Fit a tu pantalla de inicio desde Safari."
      size="sm"
      footer={<Button onClick={onClose}>Entendido</Button>}
    >
      <ol className="space-y-4 text-sm leading-relaxed text-slate-600">
        <li className="flex gap-3">
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-900 text-xs font-semibold text-white">
            1
          </span>
          <span>
            Abrí esta página en <strong className="text-slate-800">Safari</strong> y tocá el botón{' '}
            <Share className="inline h-4 w-4 -translate-y-0.5 text-slate-700" aria-hidden="true" />{' '}
            <strong className="text-slate-800">Compartir</strong> en la barra inferior.
          </span>
        </li>
        <li className="flex gap-3">
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-900 text-xs font-semibold text-white">
            2
          </span>
          <span>
            Deslizá y elegí{' '}
            <strong className="text-slate-800">
              Agregar a pantalla de inicio{' '}
              <Plus className="inline h-4 w-4 -translate-y-0.5 text-slate-700" aria-hidden="true" />
            </strong>
            .
          </span>
        </li>
        <li className="flex gap-3">
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-900 text-xs font-semibold text-white">
            3
          </span>
          <span>
            Tocá <strong className="text-slate-800">Agregar</strong>. La app aparecerá en tu
            pantalla de inicio y se abrirá a pantalla completa.
          </span>
        </li>
      </ol>
    </Modal>
  );
}

export function InstallAppButton({
  className,
  variant = 'outline',
  size = 'md',
}: {
  className?: string;
  variant?: 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg' | 'icon';
}) {
  const mode = usePwaInstallMode();
  const { iosOpen, closeIos, install } = useInstallAction(mode);
  if (mode !== 'prompt' && mode !== 'ios') return null;

  return (
    <>
      <Button
        type="button"
        variant={variant}
        size={size}
        className={className}
        onClick={() => void install()}
      >
        <Download className="h-4 w-4" />
        Instalar app
      </Button>
      <IosInstallModal open={iosOpen} onClose={closeIos} />
    </>
  );
}

export function InstallAppCard() {
  const mode = usePwaInstallMode();
  const { iosOpen, closeIos, install } = useInstallAction(mode);
  if (mode !== 'prompt' && mode !== 'ios') return null;

  return (
    <>
      <Card>
        <CardHeader className="flex-row items-center gap-2">
          <Smartphone className="h-5 w-5 text-emerald-600" />
          <CardTitle>Instalar app</CardTitle>
        </CardHeader>
        <CardDescription className="px-5 pt-2 sm:px-6">
          {mode === 'ios'
            ? 'Agregá Herrt Fit a tu pantalla de inicio desde Safari para abrirla como app y consultar el portal del socio sin conexión.'
            : 'Instalá Herrt Fit en este dispositivo para abrirla como app y consultar el portal del socio sin conexión.'}
        </CardDescription>
        <CardContent className="space-y-3 pt-4">
          <Button type="button" onClick={() => void install()}>
            <Download className="h-4 w-4" />
            Instalar app
          </Button>
          <p className="text-xs leading-relaxed text-slate-500">
            Se instala en este dispositivo sin pasar por una tienda. En dispositivos compartidos,
            cerrá sesión al terminar para borrar los datos guardados del socio.
          </p>
        </CardContent>
      </Card>
      <IosInstallModal open={iosOpen} onClose={closeIos} />
    </>
  );
}
