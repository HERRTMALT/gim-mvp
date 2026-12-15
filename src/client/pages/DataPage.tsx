import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Download, FileSpreadsheet, Upload } from 'lucide-react';
import { toast } from 'sonner';
import type { MemberImportReport } from '../../shared/types';
import { api, getErrorMessage } from '../lib/api';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  PageHeader,
  Textarea,
} from '../components/ui';

const EXPORTS: Array<{ entity: string; title: string; description: string }> = [
  { entity: 'members', title: 'Socios', description: 'Ficha, contacto y estado. Sin datos de salud.' },
  { entity: 'memberships', title: 'Cuotas', description: 'Historial de cuotas con plan y precio.' },
  { entity: 'routines', title: 'Rutinas', description: 'Una fila por ejercicio de cada día (incluye versión, día, bloque y prescripción).' },
  { entity: 'events', title: 'Eventos', description: 'Eventos e inscriptos confirmados.' },
];

function statusBadge(status: MemberImportReport['rows'][number]['status']) {
  if (status === 'valid') return <Badge variant="success">Lista</Badge>;
  if (status === 'duplicate') return <Badge variant="warning">Duplicada</Badge>;
  return <Badge variant="danger">Rechazada</Badge>;
}

export function DataPage() {
  const queryClient = useQueryClient();
  const [fileName, setFileName] = useState('');
  const [content, setContent] = useState('');
  const [report, setReport] = useState<MemberImportReport | null>(null);

  const preview = useMutation({
    mutationFn: () =>
      api<MemberImportReport>('/data/import/members', {
        method: 'POST',
        body: { content, dryRun: true, fileName: fileName || undefined },
      }),
    onSuccess: (data) => setReport(data),
    onError: (error) => toast.error(getErrorMessage(error)),
  });

  const apply = useMutation({
    mutationFn: () =>
      api<MemberImportReport>('/data/import/members', {
        method: 'POST',
        body: { content, dryRun: false, fileName: fileName || undefined },
      }),
    onSuccess: (data) => {
      setReport(data);
      void queryClient.invalidateQueries({ queryKey: ['members'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      toast.success(`Importados ${data.importedRows} socios`);
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });

  async function onFile(file: File | undefined) {
    if (!file) return;
    if (file.size > 1_500_000) {
      toast.error('El archivo supera el límite de 1,5 MB');
      return;
    }
    const isExcel = /\.(xlsx|xlsm)$/i.test(file.name);
    setFileName(file.name);
    if (isExcel) {
      const buffer = await file.arrayBuffer();
      const bytes = new Uint8Array(buffer);
      let binary = '';
      for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
      setContent(btoa(binary));
    } else {
      setContent(await file.text());
    }
    setReport(null);
  }

  function download(entity: string, format: 'csv' | 'xlsx' | 'json') {
    window.location.href = `/api/data/export/${entity}?format=${format}`;
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Importar y exportar"
        description="Cargá socios desde una planilla CSV y descargá los datos del gimnasio."
      />

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex-row items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
              <Upload className="h-5 w-5" />
            </div>
            <div>
              <CardTitle>Importar socios</CardTitle>
              <CardDescription>CSV, TSV o Excel (.xlsx) de hasta 1,5 MB. Primero se muestra una vista previa.</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-6 text-center transition hover:border-emerald-400 hover:bg-emerald-50/40">
              <FileSpreadsheet className="h-6 w-6 text-slate-400" />
              <span className="text-sm font-medium text-slate-700">
                {fileName || 'Elegir archivo CSV, TSV o Excel'}
              </span>
              <span className="text-xs text-slate-500">También podés pegar el contenido abajo.</span>
              <input
                type="file"
                accept=".csv,.tsv,.txt,.xlsx,.xlsm,text/csv,text/tab-separated-values,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel.sheet.macroEnabled.12"
                className="sr-only"
                onChange={(event) => void onFile(event.target.files?.[0])}
              />
            </label>

            {!/\.(xlsx|xlsm)$/i.test(fileName) && (
              <Textarea
                value={content}
                onChange={(event) => {
                  setContent(event.target.value);
                  setReport(null);
                }}
                placeholder={'nombre,apellido,dni,email\nAna,Pérez,30111222,ana@ejemplo.com'}
                aria-label="Contenido CSV"
                className="min-h-32 font-mono text-xs"
              />
            )}
            {/\.(xlsx|xlsm)$/i.test(fileName) && (
              <p className="text-xs text-slate-500">Archivo Excel cargado. Se leerá la primera hoja.</p>
            )}

            <div className="flex flex-wrap gap-2">
              <Button
                variant="outline"
                disabled={!content.trim() || preview.isPending}
                onClick={() => preview.mutate()}
              >
                <FileSpreadsheet className="h-4 w-4" />
                {preview.isPending ? 'Revisando…' : 'Vista previa'}
              </Button>
            </div>

            <Alert variant="info" title="Columnas obligatorias">
              <p>
                <strong>nombre</strong> y <strong>apellido</strong>. Opcionales: dni, email,
                telefono, fecha_nacimiento, direccion, contacto_emergencia,
                telefono_emergencia, notas, estado, plan, cuota_inicio y cuota_fin. Para Excel, se lee la primera hoja.
              </p>
            </Alert>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex-row items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-50 text-sky-700">
              <Download className="h-5 w-5" />
            </div>
            <div>
              <CardTitle>Exportar datos</CardTitle>
              <CardDescription>Descargas filtradas por tu gimnasio. Nunca incluyen salud.</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            {EXPORTS.map((item) => (
              <div
                key={item.entity}
                className="flex flex-col gap-3 rounded-xl border border-slate-100 p-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div>
                  <p className="text-sm font-medium text-slate-800">{item.title}</p>
                  <p className="text-xs text-slate-500">{item.description}</p>
                </div>
                <div className="flex gap-2">
                  <Button variant="outline" size="sm" onClick={() => download(item.entity, 'csv')}>
                    CSV
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => download(item.entity, 'xlsx')}>
                    Excel
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => download(item.entity, 'json')}>
                    JSON
                  </Button>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      {report && (
        <Card>
          <CardHeader>
            <CardTitle>Resultado de la importación</CardTitle>
            <CardDescription>
              {report.dryRun
                ? 'Vista previa: todavía no se guardó nada.'
                : 'Importación aplicada.'}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {report.errors.length > 0 && (
              <Alert variant="danger" title="El archivo tiene errores">
                <ul className="list-inside list-disc space-y-1">
                  {report.errors.map((error) => (
                    <li key={error}>{error}</li>
                  ))}
                </ul>
              </Alert>
            )}

            <div className="flex flex-wrap gap-2">
              <Badge variant="neutral">{report.totalRows} filas</Badge>
              <Badge variant="success">{report.validRows} listas</Badge>
              <Badge variant="warning">{report.duplicateRows} duplicadas</Badge>
              <Badge variant="danger">{report.invalidRows} rechazadas</Badge>
              {!report.dryRun && <Badge variant="info">{report.importedRows} importadas</Badge>}
            </div>

            {report.rows.length > 0 && (
              <div className="overflow-x-auto rounded-xl border border-slate-100">
                <table className="w-full min-w-[700px] text-left text-sm">
                  <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="px-3 py-2">Fila</th>
                      <th className="px-3 py-2">Estado</th>
                      <th className="px-3 py-2">Socio</th>
                      <th className="px-3 py-2">DNI / email</th>
                      <th className="px-3 py-2">Plan</th>
                      <th className="px-3 py-2">Errores</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {report.rows.slice(0, 300).map((row) => (
                      <tr key={row.rowNumber} className="align-top">
                        <td className="px-3 py-2 text-slate-500">{row.rowNumber}</td>
                        <td className="px-3 py-2">{statusBadge(row.status)}</td>
                        <td className="px-3 py-2 font-medium text-slate-800">
                          {row.lastName}, {row.firstName}
                        </td>
                        <td className="px-3 py-2 text-slate-600">
                          {[row.dni, row.email].filter(Boolean).join(' · ') || '—'}
                        </td>
                        <td className="px-3 py-2 text-slate-600">{row.planName ?? '—'}</td>
                        <td className="px-3 py-2 text-xs text-rose-600">
                          {row.errors.length > 0 ? row.errors.join('; ') : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {report.rows.length > 300 && (
                  <p className="border-t border-slate-100 px-3 py-2 text-xs text-slate-500">
                    Se muestran las primeras 300 filas de {report.rows.length}.
                  </p>
                )}
              </div>
            )}

            {report.dryRun && report.validRows > 0 && (
              <Button disabled={apply.isPending} onClick={() => apply.mutate()}>
                <Upload className="h-4 w-4" />
                {apply.isPending ? 'Importando…' : `Importar ${report.validRows} socios`}
              </Button>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
