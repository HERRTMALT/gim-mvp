import { LinkButton, PageHeader } from '../components/ui';

export function NotFoundPage() {
  return (
    <div className="space-y-4">
      <PageHeader
        title="Página no encontrada"
        description="La dirección que abriste no existe o ya no está disponible."
        actions={
          <LinkButton to="/" variant="outline">
            Ir al panel
          </LinkButton>
        }
      />
    </div>
  );
}
