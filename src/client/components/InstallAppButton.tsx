import { createElement, useEffect, useRef, useState, type ReactNode } from 'react';
import { Download, Plus, Share, Smartphone } from 'lucide-react';
import { toast } from 'sonner';
import {
  getChromeMajorVersion,
  getPwaGuide,
  getPwaInstallMode,
  hasInstallPrompt,
  isAndroidAppReferrer,
  markPwaInstalled,
  promptPwaInstall,
  subscribePwaInstall,
  supportsInstallElement,
  supportsWebInstall,
  type PwaGuide,
  type PwaInstallMode,
} from '../lib/pwa';
import { cn } from '../lib/utils';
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
  const [guideOpen, setGuideOpen] = useState(false);

  const install = async () => {
    if (mode === 'guide') {
      setGuideOpen(true);
      return;
    }
    if (mode !== 'prompt') return;
    try {
      const outcome = await promptPwaInstall();
      if (outcome === 'unavailable') setGuideOpen(true);
    } catch {
      setGuideOpen(true);
      toast.error('No pudimos abrir el instalador. Seguí los pasos para instalarla manualmente.');
    }
  };

  return { guideOpen, closeGuide: () => setGuideOpen(false), install };
}

function GuideStep({ index, children }: { index: number; children: ReactNode }) {
  return (
    <li className="flex gap-3">
      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-900 text-xs font-semibold text-white">
        {index}
      </span>
      <span>{children}</span>
    </li>
  );
}

function guideContent(guide: PwaGuide): {
  title: string;
  description: string;
  steps: ReactNode[];
  note?: string;
} {
  switch (guide) {
    case 'ios-safari':
      return {
        title: 'Instalar en iPhone o iPad',
        description: 'Agregá Herrt Fit a tu pantalla de inicio desde Safari.',
        steps: [
          <>
            Tocá el botón{' '}
            <Share className="inline h-4 w-4 -translate-y-0.5 text-slate-700" aria-hidden="true" />{' '}
            <strong className="text-slate-800">Compartir</strong> en la barra inferior.
          </>,
          <>
            Deslizá y elegí{' '}
            <strong className="text-slate-800">
              Agregar a pantalla de inicio{' '}
              <Plus className="inline h-4 w-4 -translate-y-0.5 text-slate-700" aria-hidden="true" />
            </strong>
            .
          </>,
          <>
            Tocá <strong className="text-slate-800">Agregar</strong>. La app aparecerá en tu
            pantalla de inicio y se abrirá a pantalla completa.
          </>,
        ],
      };
    case 'ios-other':
      return {
        title: 'Instalar en iPhone o iPad',
        description: 'En iPhone y iPad la instalación se hace desde Safari.',
        steps: [
          <>
            Abrí esta página en <strong className="text-slate-800">Safari</strong>: tocá el menú del
            navegador y elegí «Abrir en Safari».
          </>,
          <>
            Tocá{' '}
            <Share className="inline h-4 w-4 -translate-y-0.5 text-slate-700" aria-hidden="true" />{' '}
            <strong className="text-slate-800">Compartir</strong> y elegí{' '}
            <strong className="text-slate-800">Agregar a pantalla de inicio</strong>.
          </>,
          <>
            Tocá <strong className="text-slate-800">Agregar</strong>. La app aparecerá en tu
            pantalla de inicio y se abrirá a pantalla completa.
          </>,
        ],
      };
    case 'android':
      return {
        title: 'Instalar en Android',
        description: 'Instalá Herrt Fit desde el menú de Chrome.',
        steps: [
          <>
            Abrí el menú <strong className="text-slate-800">⋮</strong> de Chrome en la esquina
            superior.
          </>,
          <>
            Tocá <strong className="text-slate-800">Instalar app</strong>,{' '}
            <strong className="text-slate-800">Instalar y crear acceso directo</strong> o{' '}
            <strong className="text-slate-800">Añadir a pantalla de inicio</strong>.
          </>,
          <>
            Confirmá con <strong className="text-slate-800">Instalar</strong>. La app se abrirá a
            pantalla completa.
          </>,
        ],
        note: 'Para habilitar la instalación en Chrome Android, tocá la página, esperá al menos 30 segundos y recargá. Si aun así no aparece nada en el menú ⋮, asegurate de estar en una pestaña normal de Chrome (no dentro de otra app) y actualizá Chrome desde Play Store.',
      };
    case 'in-app':
      return {
        title: 'Abrir en tu navegador',
        description: 'Para instalar Herrt Fit necesitás abrir esta página en Chrome o Safari.',
        steps: [
          <>
            Tocá el menú <strong className="text-slate-800">⋮</strong> o{' '}
            <strong className="text-slate-800">•••</strong> de esta app y elegí{' '}
            <strong className="text-slate-800">Abrir en el navegador</strong> o{' '}
            <strong className="text-slate-800">Abrir en Chrome/Safari</strong>.
          </>,
          <>
            En Chrome Android, abrí el menú <strong className="text-slate-800">⋮</strong> y tocá{' '}
            <strong className="text-slate-800">Instalar app</strong>.
          </>,
          <>
            En iPhone o iPad, desde Safari tocá{' '}
            <Share className="inline h-4 w-4 -translate-y-0.5 text-slate-700" aria-hidden="true" />{' '}
            <strong className="text-slate-800">Compartir</strong> →{' '}
            <strong className="text-slate-800">Agregar a pantalla de inicio</strong>.
          </>,
        ],
      };
    case 'desktop':
    default:
      return {
        title: 'Instalar en tu computadora',
        description: 'Instalá Herrt Fit desde Chrome o Edge.',
        steps: [
          <>
            Buscá el ícono de instalación en la barra de direcciones o abrí el menú{' '}
            <strong className="text-slate-800">⋮</strong> del navegador.
          </>,
          <>
            Elegí <strong className="text-slate-800">Instalar app</strong> o{' '}
            <strong className="text-slate-800">Instalar Herrt Fit</strong>.
          </>,
          <>
            Confirmá con <strong className="text-slate-800">Instalar</strong>.
          </>,
        ],
      };
  }
}

function InstallDiagnostics() {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const chrome = getChromeMajorVersion(ua);
  const secure = typeof window !== 'undefined' ? window.isSecureContext : false;
  const referrer = typeof document !== 'undefined' ? document.referrer : '';
  const opening = !referrer
    ? 'directa'
    : isAndroidAppReferrer(referrer)
      ? 'desde otra app Android'
      : 'desde otro sitio';
  const installElement =
    typeof document !== 'undefined'
      ? (document.querySelector('install') as
          | (HTMLElement & { isValid?: boolean; invalidReason?: string })
          | null)
      : null;

  return (
    <details className="mt-4 rounded-lg border border-slate-200 px-3.5 py-3 text-xs leading-relaxed text-slate-600">
      <summary className="cursor-pointer font-medium text-slate-700">
        Diagnóstico de instalación
      </summary>
      <ul className="mt-2 space-y-1">
        <li>Chrome: {chrome ?? 'no detectado'}</li>
        <li>HTTPS: {secure ? 'sí' : 'no'}</li>
        <li>Elemento nativo: {supportsInstallElement() ? 'disponible' : 'no disponible'}</li>
        <li>API nativa: {supportsWebInstall() ? 'disponible' : 'no disponible'}</li>
        <li>Evento de instalación: {hasInstallPrompt() ? 'recibido' : 'no recibido'}</li>
        <li>Apertura: {opening}</li>
        {installElement ? (
          <li>
            Estado del botón nativo:{' '}
            {installElement.isValid
              ? 'válido'
              : `inválido (${installElement.invalidReason || 'sin motivo'})`}
          </li>
        ) : null}
      </ul>
      {chrome !== null && chrome < 158 ? (
        <p className="mt-2">
          Chrome {chrome} es anterior a 158; actualizalo desde Play Store para ver el instalador
          nativo en la página.
        </p>
      ) : null}
    </details>
  );
}

function InstallGuideModal({
  open,
  onClose,
  guide,
}: {
  open: boolean;
  onClose: () => void;
  guide: PwaGuide;
}) {
  const content = guideContent(guide);
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={content.title}
      description={content.description}
      size="sm"
      footer={<Button onClick={onClose}>Entendido</Button>}
    >
      <ol className="space-y-4 text-sm leading-relaxed text-slate-600">
        {content.steps.map((step, index) => (
          <GuideStep key={index} index={index + 1}>
            {step}
          </GuideStep>
        ))}
      </ol>
      {content.note ? (
        <p className="mt-4 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-3 text-xs leading-relaxed text-slate-600">
          {content.note}
        </p>
      ) : null}
      <InstallDiagnostics />
    </Modal>
  );
}

function NativeInstallButton({ className }: { className?: string }) {
  const ref = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const handleResult = (event: Event) => {
      if ('result' in event && event.result === 'success') markPwaInstalled();
    };
    const handlePromptAction = () => markPwaInstalled();
    element.addEventListener('installresult', handleResult);
    element.addEventListener('promptaction', handlePromptAction);
    return () => {
      element.removeEventListener('installresult', handleResult);
      element.removeEventListener('promptaction', handlePromptAction);
    };
  }, []);

  return (
    <div className={cn('flex justify-center', className)}>
      {createElement('install', {
        ref,
        className:
          'inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-5 text-sm font-semibold text-slate-700 shadow-sm transition hover:border-slate-400 hover:bg-slate-50',
      })}
    </div>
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
  const { guideOpen, closeGuide, install } = useInstallAction(mode);
  if (mode === 'installed') return null;
  if (supportsInstallElement()) return <NativeInstallButton className={className} />;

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
      <InstallGuideModal open={guideOpen} onClose={closeGuide} guide={getPwaGuide()} />
    </>
  );
}

export function InstallAppCard() {
  const mode = usePwaInstallMode();
  const { guideOpen, closeGuide, install } = useInstallAction(mode);
  if (mode === 'installed') return null;

  return (
    <>
      <Card>
        <CardHeader className="flex-row items-center gap-2">
          <Smartphone className="h-5 w-5 text-emerald-600" />
          <CardTitle>Instalar app</CardTitle>
        </CardHeader>
        <CardDescription className="px-5 pt-2 sm:px-6">
          Instalá Herrt Fit en este dispositivo para abrirla como app y consultar el portal del socio
          sin conexión.
        </CardDescription>
        <CardContent className="space-y-3 pt-4">
          {supportsInstallElement() ? (
            <NativeInstallButton />
          ) : (
            <Button type="button" onClick={() => void install()}>
              <Download className="h-4 w-4" />
              Instalar app
            </Button>
          )}
          <p className="text-xs leading-relaxed text-slate-500">
            Se instala en este dispositivo sin pasar por una tienda. En dispositivos compartidos,
            cerrá sesión al terminar para borrar los datos guardados del socio.
          </p>
        </CardContent>
      </Card>
      <InstallGuideModal open={guideOpen} onClose={closeGuide} guide={getPwaGuide()} />
    </>
  );
}
