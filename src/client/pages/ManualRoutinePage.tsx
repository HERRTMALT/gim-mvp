import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Plus, Save, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import type { Goal, Level, PlannedExercise, Routine, RoutineDay, RoutineInput, RoutinePlan, Sport } from '../../shared/types';
import { api, getErrorMessage } from '../lib/api';
import type { MemberDetail } from '../lib/types';
import { fullName } from '../lib/utils';
import { Alert, Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Field, Input, LinkButton, LoadingBlock, PageHeader, Select, Textarea } from '../components/ui';

const BLOCK_LABELS: Record<RoutineDay['blocks'][number]['type'], string> = {
  main: 'Bloque principal',
  accessory: 'Accesorios y prevención',
  conditioning: 'Cardio / acondicionamiento',
};

function newExercise(): PlannedExercise {
  return { exerciseId: null, name: '', pattern: 'core', sets: 3, reps: '10-12', restSec: 60, rpe: 7, notes: '' };
}

function newDay(index: number): RoutineDay {
  return {
    name: `Día ${index + 1}`,
    focus: ['Cuerpo completo'],
    warmup: ['5-10 min movilidad general'],
    blocks: [{ type: 'main', exercises: [newExercise()] }],
    cooldown: ['Estiramientos suaves 5 min'],
    notes: '',
  };
}

function buildPlan(days: number): RoutinePlan {
  return {
    summary: {
      goal: 'general_health',
      goalLabel: 'Salud general',
      level: 'beginner',
      levelLabel: 'Principiante',
      daysPerWeek: days,
      sessionMinutes: 60,
      sport: 'none',
      sportLabel: 'Sin deporte específico',
      equipment: ['bodyweight'],
    },
    days: Array.from({ length: days }, (_, i) => newDay(i)),
    progression: 'Aumentar repeticiones o carga cuando se complete el rango con buena técnica.',
    disclaimer: 'Rutina creada manualmente. Revisar antes de entregar al socio.',
  };
}

function validate(plan: RoutinePlan): string | null {
  for (const [i, day] of plan.days.entries()) {
    if (!day.name.trim()) return `El día ${i + 1} necesita nombre.`;
    for (const block of day.blocks) {
      if (block.exercises.length === 0) return `Un bloque del día ${i + 1} no tiene ejercicios.`;
      for (const ex of block.exercises) {
        if (!ex.name.trim()) return `Hay un ejercicio sin nombre en el día ${i + 1}.`;
        if (!ex.reps.trim()) return `"${ex.name || 'Ejercicio'}" necesita repeticiones.`;
      }
    }
  }
  return null;
}

export function ManualRoutinePage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [goal, setGoal] = useState<Goal>('general_health');
  const [level, setLevel] = useState<Level>('beginner');
  const [sport, setSport] = useState<Sport>('none');
  const [daysCount, setDaysCount] = useState(3);
  const [sessionMinutes, setSessionMinutes] = useState(60);
  const [plan, setPlan] = useState<RoutinePlan>(() => buildPlan(3));
  const [error, setError] = useState('');

  const memberQuery = useQuery({
    queryKey: ['member', id],
    queryFn: () => api<MemberDetail>(`/members/${id}`),
    enabled: Boolean(id),
  });

  const mutation = useMutation({
    mutationFn: () => {
      const cleaned: RoutinePlan = {
        ...plan,
        summary: { ...plan.summary, goal, level, sport, daysPerWeek: plan.days.length, sessionMinutes },
        days: plan.days.map((d) => ({
          ...d,
          name: d.name.trim(),
          focus: d.focus.map((x) => x.trim()).filter(Boolean),
          warmup: d.warmup.map((x) => x.trim()).filter(Boolean),
          cooldown: d.cooldown.map((x) => x.trim()).filter(Boolean),
          notes: d.notes.trim(),
          blocks: d.blocks.map((b) => ({ ...b, exercises: b.exercises.map((e) => ({ ...e, name: e.name.trim(), pattern: e.pattern.trim(), reps: e.reps.trim(), notes: e.notes.trim() })) })),
        })),
        progression: plan.progression.trim(),
        disclaimer: plan.disclaimer.trim(),
      };
      const input: RoutineInput = {
        goal, level, daysPerWeek: cleaned.days.length, sessionMinutes,
        equipment: ['bodyweight'], sport, footballSeason: 'off_season', conditions: [], injuries: '', medicalClearance: true, parq: [], notes: 'Rutina manual',
      };
      return api<{ routine: Routine }>(`/members/${id}/routines`, { method: 'POST', body: { input, plan: cleaned } });
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['member', id] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      toast.success('Rutina manual guardada');
      navigate(`/rutinas/${data.routine.id}`);
    },
    onError: (err) => toast.error(getErrorMessage(err)),
  });

  if (memberQuery.isLoading) return <LoadingBlock label="Cargando socio…" />;
  if (memberQuery.error || !memberQuery.data) {
    return <Alert variant="danger" title="No pudimos cargar el socio">{getErrorMessage(memberQuery.error)}</Alert>;
  }

  const member = memberQuery.data.member;
  const setDayCount = (n: number) => {
    setDaysCount(n);
    setPlan((p) => {
      const days = p.days.slice(0, n);
      while (days.length < n) days.push(newDay(days.length));
      return { ...p, days, summary: { ...p.summary, daysPerWeek: n } };
    });
  };

  const updateDay = (idx: number, patch: Partial<RoutineDay>) =>
    setPlan((p) => ({ ...p, days: p.days.map((d, i) => (i === idx ? { ...d, ...patch } : d)) }));

  const updateExercise = (dayIdx: number, blockIdx: number, exIdx: number, patch: Partial<PlannedExercise>) =>
    setPlan((p) => ({
      ...p,
      days: p.days.map((d, di) => di !== dayIdx ? d : ({
        ...d,
        blocks: d.blocks.map((b, bi) => bi !== blockIdx ? b : ({
          ...b,
          exercises: b.exercises.map((e, ei) => ei === exIdx ? { ...e, ...patch } : e),
        })),
      })),
    }));

  const addExercise = (dayIdx: number, blockIdx: number) =>
    setPlan((p) => ({ ...p, days: p.days.map((d, di) => di !== dayIdx ? d : ({ ...d, blocks: d.blocks.map((b, bi) => bi !== blockIdx ? b : ({ ...b, exercises: [...b.exercises, newExercise()] })) })) }));

  const removeExercise = (dayIdx: number, blockIdx: number, exIdx: number) =>
    setPlan((p) => ({ ...p, days: p.days.map((d, di) => di !== dayIdx ? d : ({ ...d, blocks: d.blocks.map((b, bi) => bi !== blockIdx ? b : ({ ...b, exercises: b.exercises.filter((_, ei) => ei !== exIdx) })) })) }));

  const addBlock = (dayIdx: number) =>
    setPlan((p) => ({ ...p, days: p.days.map((d, di) => di !== dayIdx ? d : ({ ...d, blocks: [...d.blocks, { type: 'accessory', exercises: [newExercise()] }] })) }));

  const removeBlock = (dayIdx: number, blockIdx: number) =>
    setPlan((p) => ({ ...p, days: p.days.map((d, di) => di !== dayIdx ? d : ({ ...d, blocks: d.blocks.filter((_, bi) => bi !== blockIdx) })) }));

  return (
    <div className="space-y-6">
      <Link to={`/socios/${id}`} className="inline-flex items-center gap-2 text-sm font-medium text-slate-500 hover:text-slate-800">
        <ArrowLeft className="h-4 w-4" /> Volver a {fullName(member)}
      </Link>
      <PageHeader title="Nueva rutina manual" description={`Para ${fullName(member)}. Sin generador automático.`} actions={<LinkButton to={`/socios/${id}/rutina/nueva`} variant="outline">Usar generador</LinkButton>} />

      <Card>
        <CardHeader><CardTitle>Datos básicos</CardTitle><CardDescription>Se guardan como metadata de la rutina.</CardDescription></CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Objetivo" htmlFor="mr-goal">
            <Select id="mr-goal" value={goal} onChange={(e) => setGoal(e.target.value as Goal)}>
              <option value="general_health">Salud general</option><option value="muscle_gain">Hipertrofia</option><option value="strength">Fuerza</option><option value="fat_loss">Descenso de grasa</option><option value="endurance">Resistencia</option>
            </Select>
          </Field>
          <Field label="Nivel" htmlFor="mr-level">
            <Select id="mr-level" value={level} onChange={(e) => setLevel(e.target.value as Level)}>
              <option value="beginner">Principiante</option><option value="intermediate">Intermedio</option><option value="advanced">Avanzado</option>
            </Select>
          </Field>
          <Field label="Días" htmlFor="mr-days">
            <Select id="mr-days" value={daysCount} onChange={(e) => setDayCount(Number(e.target.value))}>
              {[2,3,4,5].map((n) => <option key={n} value={n}>{n} días</option>)}
            </Select>
          </Field>
          <Field label="Minutos por sesión" htmlFor="mr-min">
            <Input id="mr-min" type="number" min={15} max={180} value={sessionMinutes} onChange={(e) => setSessionMinutes(Number(e.target.value || 60))} />
          </Field>
        </CardContent>
      </Card>

      {plan.days.map((day, dayIdx) => (
        <Card key={dayIdx}>
          <CardHeader>
            <div className="flex items-end gap-3">
              <div className="flex-1">
                <Field label={`Nombre día ${dayIdx + 1}`} htmlFor={`day-name-${dayIdx}`}>
                  <Input id={`day-name-${dayIdx}`} value={day.name} onChange={(e) => updateDay(dayIdx, { name: e.target.value })} />
                </Field>
              </div>
              {plan.days.length > 1 && (
                <Button
                  variant="ghost"
                  size="sm"
                  tabIndex={-1}
                  aria-label={`Borrar día ${dayIdx + 1}`}
                  onClick={() => setPlan((p) => ({ ...p, days: p.days.filter((_, i) => i !== dayIdx) }))}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              )}
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            {day.blocks.map((block, blockIdx) => (
              <div key={blockIdx} className="rounded-xl border border-slate-200 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-medium text-slate-700">{BLOCK_LABELS[block.type]}</p>
                  {day.blocks.length > 1 && (
                    <Button
                      variant="ghost"
                      size="sm"
                      tabIndex={-1}
                      aria-label="Borrar bloque"
                      onClick={() => removeBlock(dayIdx, blockIdx)}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  )}
                </div>

                {block.exercises.map((ex, exIdx) => (
                  <div key={exIdx} className="grid gap-2 sm:grid-cols-[minmax(0,2fr)_5rem_6rem_5rem_auto] items-end border-t border-slate-100 pt-3">
                    <Field label={exIdx === 0 ? 'Ejercicio' : undefined} htmlFor={`ex-n-${dayIdx}-${blockIdx}-${exIdx}`}>
                      <Input id={`ex-n-${dayIdx}-${blockIdx}-${exIdx}`} value={ex.name} onChange={(e) => updateExercise(dayIdx, blockIdx, exIdx, { name: e.target.value })} placeholder="Nombre del ejercicio" />
                    </Field>
                    <Field label={exIdx === 0 ? 'Series' : undefined} htmlFor={`ex-s-${dayIdx}-${blockIdx}-${exIdx}`}>
                      <Input id={`ex-s-${dayIdx}-${blockIdx}-${exIdx}`} type="number" min={1} max={20} value={ex.sets} onChange={(e) => updateExercise(dayIdx, blockIdx, exIdx, { sets: Number(e.target.value || 1) })} />
                    </Field>
                    <Field label={exIdx === 0 ? 'Reps' : undefined} htmlFor={`ex-r-${dayIdx}-${blockIdx}-${exIdx}`}>
                      <Input id={`ex-r-${dayIdx}-${blockIdx}-${exIdx}`} value={ex.reps} onChange={(e) => updateExercise(dayIdx, blockIdx, exIdx, { reps: e.target.value })} placeholder="10-12" />
                    </Field>
                    <Field label={exIdx === 0 ? 'Desc (s)' : undefined} htmlFor={`ex-d-${dayIdx}-${blockIdx}-${exIdx}`}>
                      <Input id={`ex-d-${dayIdx}-${blockIdx}-${exIdx}`} type="number" min={0} value={ex.restSec} onChange={(e) => updateExercise(dayIdx, blockIdx, exIdx, { restSec: Number(e.target.value || 0) })} />
                    </Field>
                    <Button
                      variant="ghost"
                      size="sm"
                      tabIndex={-1}
                      aria-label="Borrar ejercicio"
                      className="mb-0.5"
                      onClick={() => removeExercise(dayIdx, blockIdx, exIdx)}
                      disabled={block.exercises.length === 1}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                ))}

                <div className="pt-1">
                  <Button variant="outline" size="sm" onClick={() => addExercise(dayIdx, blockIdx)}>
                    <Plus className="h-4 w-4" /> Nuevo ejercicio
                  </Button>
                </div>
              </div>
            ))}

            <div>
              <Button variant="outline" size="sm" onClick={() => addBlock(dayIdx)}>
                <Plus className="h-4 w-4" /> Nuevo bloque
              </Button>
            </div>

            <Field label="Notas del día" htmlFor={`day-notes-${dayIdx}`}>
              <Textarea id={`day-notes-${dayIdx}`} className="min-h-16" value={day.notes} onChange={(e) => updateDay(dayIdx, { notes: e.target.value })} />
            </Field>
          </CardContent>
        </Card>
      ))}

      <div className="flex gap-2">
        <Button variant="outline" onClick={() => setPlan((p) => ({ ...p, days: [...p.days, newDay(p.days.length)] }))}><Plus className="h-4 w-4" /> Agregar día</Button>
      </div>

      <Card>
        <CardHeader><CardTitle>Progresión y aviso</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <Field label="Progresión" htmlFor="mr-prog"><Textarea id="mr-prog" value={plan.progression} onChange={(e) => setPlan((p) => ({ ...p, progression: e.target.value }))} /></Field>
          <Field label="Aviso" htmlFor="mr-disc"><Textarea id="mr-disc" value={plan.disclaimer} onChange={(e) => setPlan((p) => ({ ...p, disclaimer: e.target.value }))} /></Field>
        </CardContent>
      </Card>

      {error && <Alert variant="danger">{error}</Alert>}
      <div className="flex justify-end gap-2">
        <LinkButton to={`/socios/${id}`} variant="outline">Cancelar</LinkButton>
        <Button onClick={() => { const msg = validate(plan); if (msg) { setError(msg); toast.error(msg); return; } setError(''); mutation.mutate(); }} disabled={mutation.isPending}>
          <Save className="h-4 w-4" /> {mutation.isPending ? 'Guardando…' : 'Guardar rutina manual'}
        </Button>
      </div>
    </div>
  );
}
