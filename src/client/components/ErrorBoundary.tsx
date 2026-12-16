import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Alert, Button } from './ui';

type Props = { children: ReactNode };
type State = { hasError: boolean };

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('UI error', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="gym-brand-bg relative flex min-h-screen items-center justify-center overflow-hidden p-6">
          <div className="gym-brand-grid pointer-events-none absolute inset-0" />
          <div className="relative w-full max-w-md space-y-4 rounded-xl border border-slate-200 bg-white p-6 shadow-2xl">
            <Alert variant="danger" title="Ocurrió un error al cargar la pantalla">
              Intentá recargar la página. Si el problema sigue, volvé al inicio.
            </Alert>
            <div className="flex gap-2">
              <Button onClick={() => window.location.reload()}>Recargar</Button>
              <Button
                variant="outline"
                onClick={() => {
                  window.location.assign('/');
                }}
              >
                Ir al inicio
              </Button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
