import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { CalendarCheck2 } from 'lucide-react';
import { toast } from 'sonner';
import { api, getErrorMessage } from '../lib/api';
import type { MemberDetail } from '../lib/types';
import { todayISO } from '../lib/utils';
import { Alert, Button, Card, CardContent, Field, Input, LinkButton, PageHeader, Textarea } from '../components/ui';

export function QuickDayPassPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [dni, setDni] = useState('');
  const [phone, setPhone] = useState('');
  const [date, setDate] = useState(todayISO());
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState('');

  const mutation = useMutation({
    mutationFn: () =>
      api<MemberDetail>('/members/quick-day-pass', {
        method: 'POST',
        body: { firstName, lastName, dni, phone, date, notes },
      }),
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['members'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['plans'] });
      toast.success('Pase por día registrado');
      navigate(`/socios/${data.member.id}`);
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Pase por día"
        description="Registro rápido para quien paga un solo día. Crea o reutiliza el socio por DNI, registra el cobro automático con el precio del plan y vence al día siguiente. No genera rutina."
        actions={<LinkButton to="/socios" variant="outline">Volver</LinkButton>}
      />

      <Card>
        <CardContent>
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              if (!firstName.trim()) {
                setFormError('Ingresá el nombre');
                return;
              }
              setFormError('');
              mutation.mutate();
            }}
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Nombre" htmlFor="qdp-firstName" required>
                <Input id="qdp-firstName" value={firstName} onChange={(e) => setFirstName(e.target.value)} />
              </Field>
              <Field label="Apellido" htmlFor="qdp-lastName">
                <Input id="qdp-lastName" value={lastName} onChange={(e) => setLastName(e.target.value)} />
              </Field>
              <Field label="DNI (opcional)" htmlFor="qdp-dni" hint="Si ya existe, se reutiliza el socio.">
                <Input id="qdp-dni" value={dni} onChange={(e) => setDni(e.target.value)} />
              </Field>
              <Field label="Teléfono" htmlFor="qdp-phone">
                <Input id="qdp-phone" value={phone} onChange={(e) => setPhone(e.target.value)} />
              </Field>
              <Field label="Fecha" htmlFor="qdp-date" required>
                <Input id="qdp-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
              </Field>
            </div>
            <Field label="Nota" htmlFor="qdp-notes">
              <Textarea id="qdp-notes" className="min-h-20" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Opcional" />
            </Field>

            {formError && <Alert variant="danger">{formError}</Alert>}
            <Alert variant="info">Se registra como “Pase por día” con vigencia hasta el día siguiente. No genera rutina.</Alert>

            <div className="flex justify-end gap-2">
              <LinkButton to="/socios" variant="outline">Cancelar</LinkButton>
              <Button type="submit" disabled={mutation.isPending}>
                <CalendarCheck2 className="h-4 w-4" />
                {mutation.isPending ? 'Registrando…' : 'Registrar pase'}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
