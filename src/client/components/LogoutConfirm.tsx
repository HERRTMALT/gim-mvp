import { useState } from 'react';
import { LogOut } from 'lucide-react';
import { useAuth } from '../lib/auth';
import { Button, Modal } from './ui';

export function LogoutConfirm({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { logout } = useAuth();
  const [loggingOut, setLoggingOut] = useState(false);

  const handleConfirm = async () => {
    setLoggingOut(true);
    try {
      await logout();
    } catch {
      setLoggingOut(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!loggingOut) onClose();
      }}
      title="Cerrar sesión"
      description="¿Seguro que querés salir del panel?"
      size="sm"
    >
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="outline" onClick={onClose} disabled={loggingOut}>
          Cancelar
        </Button>
        <Button variant="danger" onClick={() => void handleConfirm()} disabled={loggingOut}>
          <LogOut className="h-4 w-4" />
          {loggingOut ? 'Cerrando sesión…' : 'Cerrar sesión'}
        </Button>
      </div>
    </Modal>
  );
}
