# Motor de rutinas — funcionamiento detallado

**Propósito:** referencia técnica del generador automático de rutinas y su ciclo de vida, para futuras mejoras sin romper determinismo, seguridad ni historial.

**Última actualización:** 22 de diciembre de 2026.

> Documentos relacionados:
> - `docs/GUIA_DE_OPERACION_Y_ARQUITECTURA.md`: arquitectura general y operación.
> - `docs/SEGURIDAD.md`: autenticación, autorización y datos de salud.
> - `src/server/AGENTS.md` y `src/client/AGENTS.md`: reglas de implementación.
> - Skill del proyecto `motor-rutinas` (`.opencode/skills/motor-rutinas`).

---

## 1. Archivos involucrados

| Capa | Archivo | Rol |
| --- | --- | --- |
| Dominio (puro) | `src/server/domain/routines/engine.ts` | Genera el plan, valida seguridad, aplica reglas y advertencias. No importa DB ni Express. |
| Dominio (catálogo) | `src/server/domain/routines/exercises.ts` | Semilla del catálogo de ejercicios (`EXERCISES`) y tipos de patrón. |
| Contratos | `src/shared/types.ts`, `src/shared/schemas.ts` | Tipos `RoutineInput`, `RoutinePlan`, `Routine`; validación Zod. |
| Módulo API | `src/server/modules/routines/{routes,controller,service,repository}.ts` | Endpoints, reglas de negocio, versionado y SQL. |
| Esquema | `supabase/migrations/20261204200823_initial_saas_schema.sql` (tablas `exercises`, `routines`), `20261207020000_workout_logs.sql` | Persistencia y `UNIQUE(member_id, version)`. |
| Seed | `src/server/infra/db/seed.ts` | Inserta/actualiza el catálogo en `exercises` al arrancar. |
| PDF | `src/server/infra/pdf/{render.tsx,RoutineDocument.tsx}` | Documento descargable de una versión guardada. |
| Cliente | `src/client/pages/{RoutineWizardPage,ManualRoutinePage,RoutineEditorPage,RoutineViewPage,MemberRoutinePage}.tsx`, `src/client/components/RoutinePlanView.tsx` | Asistente, rutina manual, edición, vista y visualización del socio. |
| Pruebas | `tests/unit.test.ts`, `tests/api.test.ts`, `tests/security.test.ts` | Determinismo, seguridad, ciclo de vida, aislamiento entre gimnasios. |

---

## 2. Flujo de punta a punta

### 2.1 Generación desde el panel (plan Premium)

```text
RoutineWizardPage (3 pasos: objetivo, frecuencia/equipamiento, salud)
  ├─ precarga edad, condiciones, lesiones y apto médico de la ficha del socio
  ├─ deshabilita "Generar" si hay señal de alarma o no hay equipamiento
  └─ POST /api/members/:memberId/routines/preview   → no guarda nada
        └─ routineInputSchema → generateRoutine(input, catálogo DB, input.seed)
              └─ devuelve { plan, warnings, rulesVersion, seed }
  └─ el admin revisa RoutinePlanView y puede "Ajustar datos" o "Guardar rutina"
        └─ POST /api/members/:memberId/routines { input (con seed), plan }
```

Notas importantes del flujo real:

- La vista previa devuelve el `seed` usado; el cliente lo reenvía al guardar y también envía el `plan` previsualizado.
- En `service.saveRoutine()`, si viene `plan`, se persiste como **`source: 'manual'`**, `rulesVersion: 'manual-1'`, `seed: 0` y advertencia «Rutina creada manualmente…». El asistente manda `plan`, por lo que hoy una rutina generada desde la UI queda guardada como `manual` aunque se haya generado automáticamente. Si se llama a la API **sin `plan`**, el servicio vuelve a generar y guarda `source: 'auto'` con el `rulesVersion` y `seed` reales.
- `POST /api/members/:memberId/routines/preview` y guardar **sin `plan`** exigen gimnasio con plan `premium` (`assertPremiumGym`, 403 `FORBIDDEN` en Basic). Guardar con `plan` (rutina manual o el guardado del asistente) y editar no exigen Premium.
- La ruta de socios (`/api/members/:memberId/routines/*`) y todas las de `/api/routines`, `/api/exercises` están detrás de `requireRole('admin')`; el `super_admin` no las atraviesa. El socio ve sus rutinas en el portal por otros endpoints (`/api/me/*`, solo lectura de las suyas).

### 2.2 Endpoints

| Acción | Endpoint | Plan | Efecto |
| --- | --- | --- | --- |
| Previsualizar | `POST /api/members/:memberId/routines/preview` | Premium | Genera sin guardar. Devuelve `plan`, `warnings`, `rulesVersion`, `seed`. |
| Guardar automática | `POST /api/members/:memberId/routines` sin `plan` | Premium | Genera y crea versión nueva `source: 'auto'`. |
| Guardar con plan | `POST /api/members/:memberId/routines` con `plan` | Cualquiera | Crea versión nueva `source: 'manual'` (también la usa el asistente). |
| Ver | `GET /api/routines/:id` | Cualquiera | Devuelve la versión guardada con su `input`, `plan`, `warnings`. |
| Editar | `PATCH /api/routines/:id` | Cualquiera | Crea versión nueva `source: 'manual'`, `seed: 0`, conserva `input` y `rulesVersion`; suma advertencia de edición. |
| Regenerar | `POST /api/routines/:id/regenerate` | Premium | Crea versión nueva con `seed = (routine.input.seed ?? 0) + 1` y los mismos datos. |
| PDF | `GET /api/routines/:id/pdf` | Cualquiera | Renderiza la versión guardada; nombre de archivo saneado. |
| Catálogo | `GET /api/exercises` | Admin | Lista los ejercicios activos de la tabla `exercises`. |

---

## 3. Entrada (`RoutineInput`)

Validada con `routineInputSchema`:

| Campo | Tipo / límites | Efecto real en el motor |
| --- | --- | --- |
| `goal` | `fat_loss`, `muscle_gain`, `strength`, `endurance`, `general_health` | Prescripción (series/reps/descanso/RPE/notas), patrón preferido de accesorios, scoring de ejercicios, acondicionamiento extra en días 1-2 para grasa/resistencia y texto de progresión. |
| `level` | `beginner`, `intermediate`, `advanced` | Tope de dificultad (1/2/3), ajuste de series (−1/+1) en ejercicios principales y scoring de fuerza/salud. |
| `daysPerWeek` | entero 2–5 | Elige la plantilla de split. El motor lanza `RoutineSafetyError` si no existe. |
| `sessionMinutes` | entero 30–120 | Solo se copia al resumen y dispara advertencia si es 5 días y ≤ 45 min. No estima duración ni recorta ejercicios. |
| `equipment` | 1+ de `bodyweight`, `dumbbells`, `barbell`, `machines`, `bands`, `kettlebell`, `bench`, `turf` | Filtra disponibilidad: **todos** los equipamientos del ejercicio deben estar en la lista. `bodyweight` se agrega siempre al conjunto disponible. |
| `sport` | `none`, `recreational`, `football` | Fútbol: +3 a ejercicios con tag `football`, accesorios preventivos, notas de fútbol, calentamiento/enfriamiento y progresión específicos. Recreativo: +1 a tag `general`. |
| `footballSeason` | `off_season`, `pre_season`, `in_season` | En `in_season` y fútbol: una serie menos en ejercicios principales de piernas y advertencias/notas de recuperación. |
| `age` | entero 10–100, opcional | Solo advertencia si ≥ 65. No cambia la selección ni la prescripción. |
| `conditions` | lista de condiciones | Señales de alarma (bloqueo total) y contraindicaciones que filtran ejercicios; advertencia si hay alguna. |
| `medicalClearance` | booleano | Solo advertencia si es `false`; **no bloquea** la generación (el aviso médico siempre va en el plan). |
| `injuries`, `notes`, `parq` | texto / lista | Se guardan en `input`, pero el motor no los usa. |
| `weightKg`, `heightCm` | opcionales | Se guardan en `input`, pero el motor no los usa. |
| `seed` | entero opcional | Semilla del RNG. Si falta o no es finito, se elige una aleatoria en `[0, 1_000_000_000)`. |

---

## 4. Catálogo de ejercicios

### 4.1 Estructura (`ExerciseSeed`)

```ts
{
  id?: number;                 // se completa al leer de DB
  slug: string;                // único, estable, usado para no repetir y buscar extras
  name: string;
  pattern: ExercisePattern;    // squat, hinge, lunge, push_horizontal, push_vertical,
                               // pull_horizontal, pull_vertical, core, carry, calf,
                               // conditioning, mobility
  primaryMuscles: string;
  secondaryMuscles: string;
  equipment: Equipment[];
  difficulty: 1 | 2 | 3;
  impact: 'low' | 'medium' | 'high';       // hoy no se usa para filtrar
  contraindications: string[];             // tags: knee_flexion, impact, overhead, ...
  sportTags: string[];                     // general, football, running, strength...
  instructions: string;
  alternatives: string;                    // texto informativo, no se usa para reemplazar
}
```

### 4.2 Composición actual (59 ejercicios)

| Patrón | Cantidad | | Dificultad | Cantidad |
| --- | ---: | --- | --- | ---: |
| `hinge` | 8 | | 1 (principiante) | 32 |
| `core` | 8 | | 2 (intermedio) | 17 |
| `conditioning` | 8 | | 3 (avanzado) | 10 |
| `push_horizontal` | 6 | | | |
| `squat` | 5 | | **Equipamiento** | **Ejercicios que lo usan** |
| `lunge` | 5 | | `bodyweight` | 21 |
| `push_vertical` | 5 | | `dumbbells` | 11 |
| `pull_horizontal` | 5 | | `machines` | 10 |
| `pull_vertical` | 3 | | `bench` | 10 |
| `mobility` | 3 | | `barbell` | 6 |
| `calf` | 2 | | `bands` | 5 |
| `carry` | 1 | | `kettlebell` | 1 |
| | | | `turf` | 1 |

Un ejercicio puede usar varios equipamientos; los conteos de equipamiento no suman 59.

### 4.3 De la semilla a la base

- `EXERCISES` (código) se inserta/actualiza en `public.exercises` por `slug` durante `seedDatabase()`.
- `listExercises()` lee `WHERE active = true ORDER BY lower(name)` y mapea JSONB a `ExerciseSeed` con `id`.
- **El orden del catálogo importa para el determinismo**, porque el shuffle parte del orden recibido. Hoy es alfabético por nombre desde la DB; los tests unitarios usan `EXERCISES` en orden de definición, así que la reproducibilidad exacta entre unitarios y runtime no es la misma lista, pero sí lo es en igualdad de catálogo/orden.
- **Cuidado al modificar el catálogo:** `seedDatabase()` corta temprano si `plans >= PLANS.length` y `exercises >= EXERCISES.length`. Si solo cambiás campos de ejercicios existentes sin agregar ninguno, el seed no re-sincroniza la DB. Para aplicar cambios hay que agregar/quitar un ejercicio (cambia el conteo), tocar el seed o actualizar manualmente la tabla. Es una deuda conocida.

---

## 5. Seguridad clínica

### 5.1 Señales de alarma (bloqueo duro)

`RED_FLAGS`: `chest_pain`, `dizziness`, `heart_condition`, `recent_surgery`, `pregnancy`.

Si `input.conditions` contiene alguna:

- `generateRoutine()` lanza `RoutineSafetyError` (`code = 'ROUTINE_SAFETY'`).
- El servicio lo traduce a HTTP **422** con `{ error: { code: 'ROUTINE_SAFETY', message } }`.
- **No se genera ni se guarda nada.** El cliente también deshabilita el botón en el asistente.
- No relajar esta regla sin revisión clínica y de producto.

### 5.2 Contraindicaciones por condición

| Condición | Tags bloqueados |
| --- | --- |
| `knee_pain` | `knee_flexion`, `impact` |
| `shoulder_pain` | `overhead`, `shoulder_load` |
| `lower_back_pain` | `spinal_load`, `heavy_hinge` |
| `hypertension` | `valsalva`, `high_intensity` |
| `asthma` | `high_intensity` |
| `diabetes` | `high_intensity` |
| `pregnancy`, `heart_condition`, `recent_surgery`, `dizziness`, `chest_pain`, `other` | Ninguno en el mapa (las primeras cinco ya son señales de alarma; `other` no filtra) |

Un ejercicio se descarta si **alguna** de sus `contraindications` está en el conjunto bloqueado.

---

## 6. Algoritmo de generación (paso a paso)

### 6.1 Preparación

1. Validar señales de alarma (sin estado ni DB).
2. Elegir `seed`: el solicitado o uno aleatorio; normalizar con `Number.isFinite`.
3. Calcular `blocked` a partir de `conditions`.
4. Crear `used = new Set<string>()` **global para toda la rutina**: un mismo `slug` no se repite en ningún día.
5. Obtener la plantilla `SPLITS[daysPerWeek]` (2–5 días). Si no existe, `RoutineSafetyError`.

### 6.2 SPLITS (plantillas por día)

Cada plantilla define nombre, `focus` y una lista ordenada de `slots` (patrones o `accessory`).

| Días | Días y slots |
| --- | --- |
| 2 | Día 1 Cuerpo completo: `squat, push_horizontal, pull_horizontal, core, accessory`. Día 2 Cuerpo completo: `hinge, push_vertical, pull_vertical, lunge, core`. |
| 3 | Día 1: igual al Día 1 de 2. Día 2: igual al Día 2 de 2. Día 3 Cuerpo completo: `squat, hinge, push_horizontal, pull_horizontal, core`. |
| 4 | Día 1 Tren superior: `push_horizontal, pull_horizontal, push_vertical, pull_vertical, core`. Día 2 Tren inferior: `squat, hinge, lunge, calf, core`. Día 3 Tren superior: `push_vertical, pull_vertical, push_horizontal, pull_horizontal, accessory`. Día 4 Tren inferior: `hinge, squat, lunge, calf, core`. |
| 5 | Día 1 Empuje: `push_horizontal, push_vertical, push_horizontal, core, accessory`. Día 2 Tracción: `pull_horizontal, pull_vertical, pull_horizontal, core, accessory`. Día 3 Piernas: `squat, hinge, lunge, calf, core`. Día 4 Tren superior: `push_vertical, pull_horizontal, push_horizontal, pull_vertical, core`. Día 5 Tren inferior: `hinge, squat, lunge, calf, core`. |

Los slots se procesan en orden; el orden dentro de cada bloque del plan es el resultado de ese recorrido.

### 6.3 Azar determinístico

- `mulberry32(seed + dayIndex * 1000)` crea un generador independiente por día (mismo `seed` → misma secuencia por día).
- `shuffle()` implementa Fisher-Yates sobre una copia del arreglo de candidatos.
- No se usa `Math.random()` cuando hay `seed`; la aleatoria solo se usa para elegirla si no vino.

### 6.4 Filtro de disponibilidad (`isAvailable`)

Un ejercicio es candidato si:

1. **Equipamiento:** todos los ítems de `exercise.equipment` están en `{ 'bodyweight', ...input.equipment }`. `bodyweight` siempre está disponible.
2. **Dificultad:** `exercise.difficulty <= levelNumber(level)` (principiante 1, intermedio 2, avanzado 3).
3. **Contraindicaciones:** ninguna tag del ejercicio está en `blocked`.
4. **No repetido:** su `slug` no está en `used`.

`impact` no participa del filtro aunque esté en el catálogo.

### 6.5 Selección de un ejercicio (`selectExercise`)

1. Filtrar catálogo por patrón exacto + disponibilidad + no usado.
2. Barajar los candidatos con el RNG del día.
3. Puntuar:
   - `sport === 'football'` y `sportTags` incluye `football` → **+3**.
   - `sport === 'recreational'` y `sportTags` incluye `general` → **+1**.
   - `goal === 'strength'` y `difficulty >= 2` → **+1**.
   - `goal === 'general_health'` y `difficulty === 1` → **+1**.
4. Ordenar por score descendente (orden estable: empates conservan el orden barajado) y tomar el primero.
5. Si no hay candidatos, intenta un fallback con el mismo patrón, solo peso corporal, dificultad y contraindicaciones. En la práctica es un subconjunto de los candidatos ya evaluados, así que no suele aportar nada nuevo; se conserva como red de seguridad.

### 6.6 Patrón `accessory`

`selectAccessory()` prueba patrones en orden y devuelve el primero que consiga ejercicio:

| Objetivo | Orden de patrones |
| --- | --- |
| `fat_loss`, `endurance` | `conditioning`, `core`, `carry` |
| `strength` | `core`, `carry`, `calf` |
| Resto | `core`, `calf`, `carry`, `pull_horizontal` |

### 6.7 Reemplazos por patrón faltante

Si un slot principal no consigue ejercicio, se prueban patrones de `FALLBACK_PATTERNS` en orden:

| Slot | Fallbacks |
| --- | --- |
| `squat` | `hinge`, `calf`, `core`, `carry` |
| `lunge` | `hinge`, `calf`, `core`, `carry` |
| `hinge` | `squat`, `calf`, `core` |
| `push_horizontal` | `pull_horizontal`, `core` |
| `push_vertical` | `pull_horizontal`, `core` |
| `pull_horizontal` | `push_horizontal`, `core` |
| `pull_vertical` | `push_horizontal`, `core` |
| `calf` | `core`, `carry` |
| `conditioning` | `core` |

- Si un fallback funciona, se registra `{ slot original, patrón fallback, día }` y el ejercicio entra en el bloque principal; al final se agrupa **una** advertencia con pares únicos y días afectados.
- Los slots `accessory` no usan fallback: si no hay resultado, no se registra hueco.
- Si ni el patrón ni los fallbacks dan ejercicio, el slot se omite y se acumula en `missingSlots` para una advertencia agrupada.
- No se inventan ejercicios ni se usan las `alternatives` del catálogo.

### 6.8 Extras por objetivo y deporte

- **Acondicionamiento (grasa/resistencia):** en los días con `dayIndex < 2` (días 1 y 2), si todavía no hay bloque de acondicionamiento, se selecciona un ejercicio `conditioning` y se agrega al bloque `conditioning` como accesorio. Se hace directo con `selectExercise`, sin fallback; si no hay candidato, no agrega nada ni avisa hueco.
- **Accesorios de fútbol:** si `sport === 'football'` y el foco del día incluye `fútbol`, `lower`, `piernas` o `Tren inferior`, se eligen hasta **2** slugs de `FOOTBALL_ACCESSORIES` (`curl-nordico`, `copenhagen-plank`, `aductores-banda`, `caminata-lateral-banda`, `elevacion-talones-pie`, `peso-muerto-una-pierna`), barajados, no usados y disponibles (equipamiento, dificultad, contraindicaciones). No se registra advertencia si faltan.
- **Nota de día:** en fútbol, si el foco es `Tren inferior`, `day.notes` avisa reducir una serie de piernas si hay partido en 24–48 h.

### 6.9 Orden y contenido de bloques por día

1. `main`: slots principales (incluidos reemplazos).
2. `accessory`: accesorio del slot, extras de fútbol (y en el plan de UI el bloque de accesorios).
3. `conditioning`: solo si se agregó acondicionamiento.

Cada día incluye:

- `name` y `focus` de la plantilla.
- `warmup`: 5 min de movimiento general + movilidad dinámica; agrega activación de glúteos si el foco es tren inferior/piernas/glúteos, activación escapular si es tren superior/pecho/espalda, y activación de aductores/isquiotibiales si es fútbol.
- `cooldown`: caminata suave, estiramientos de grupos trabajados e hidratación; en fútbol suma movilidad de cadera/tobillo y aviso de dolor persistente.
- `notes`: cadena vacía salvo la nota de fútbol en tren inferior.

### 6.10 Prescripción (`prescription`)

Base por objetivo:

| Objetivo | Series | Reps | Descanso | RPE | Nota base |
| --- | ---: | --- | ---: | ---: | --- |
| `strength` | 4 | `3-6` | 150 s | 8 | Técnica y carga progresiva, 1-2 reps en reserva. |
| `muscle_gain` | 4 | `6-10` | 120 s | 8 | Cercanía al fallo técnico sin romper postura. |
| `fat_loss` | 3 | `10-15` | 60 s | 7 | Ritmo y descansos justos. |
| `endurance` | 3 | `12-20` | 45 s | 6 | Ritmo sostenible y respiración. |
| `general_health` (default) | 3 | `8-12` | 90 s | 6 | Técnica primero, progresión gradual. |

Ajustes por patrón (sobrescriben reps/descanso/notas; series según regla general):

- `core`: reps `30-45 s`, descanso 45 s, nota de abdomen firme y respiración.
- `carry`: reps `30-40 m`, descanso 60 s.
- `conditioning`: reps `10-15 min`, descanso 0 s, RPE 6, nota de ritmo constante.
- `calf`: reps `12-20`, descanso 45 s.

Ajustes de volumen:

1. `levelAdjustment`: principiante −1, intermedio 0, avanzado +1.
2. `sets = clamp(base + (accessory ? -1 : levelAdjustment), 2, 6)`.
   - Los accesorios usan −1 en lugar del ajuste por nivel.
   - Excepción conocida: un ejercicio de `conditioning` debería quedar en 1 serie, pero al pasar por el mismo clamp termina con **2** series.
3. Fútbol en temporada (`in_season`), solo ejercicios no accesorios: `sets = max(2, sets - 1)`.

`toPlanned()` arma el `PlannedExercise` con `exerciseId` (id de DB o `null`), nombre, patrón y prescripción.

### 6.11 Progresión, resumen y disclaimer

- `progressionFor(input)`: texto base de 4 semanas (familiarización → +1-2 reps/carga) con variantes para fuerza (descarga cada 4-6 semanas), grasa (caminata diaria, no compensar comidas), fútbol (no llegar fatigado al partido) y un aviso genérico de dolor/mareo/disnea.
- `summary`: copia etiquetas legibles de objetivo, nivel, deporte, días, minutos y equipamiento.
- `disclaimer`: texto fijo que aclara que es una sugerencia general, no diagnóstico/tratamiento, requiere autorización médica y supervisión, y enumera el equipamiento considerado.

### 6.12 Advertencias

Se acumulan en un `Set` final (sin duplicados, conservando orden de inserción):

1. Falta de apto médico (`medicalClearance === false`).
2. Hay condiciones declaradas.
3. Solo equipamiento `bodyweight`.
4. `daysPerWeek <= 2`.
5. 5 días con `sessionMinutes <= 45`.
6. Edad ≥ 65.
7. Hipertensión.
8. Fútbol en temporada.
9. Reemplazos de patrón agrupados.
10. Huecos sin ejercicio compatible agrupados.
11. Desde el servicio: «Rutina creada manualmente…» al guardar con plan, y «Rutina editada manualmente…» al editar.

### 6.13 Salida

```ts
{
  plan: RoutinePlan,      // summary, days[], progression, disclaimer
  warnings: string[],
  rulesVersion: '1.0.0',
  seed: number
}
```

`RULES_VERSION` vive en `engine.ts`. Si cambian reglas de selección, prescripción o textos de forma relevante, conviene subir la versión para distinguir rutinas generadas con reglas distintas (hoy es informativa y se guarda en `routines.rules_version`).

---

## 7. Ciclo de vida y versionado inmutable

### 7.1 Tabla `routines`

Campos relevantes: `gym_id`, `member_id`, `version`, `status` (`draft | final | archived`), `source` (`auto | manual`), `rules_version`, `input` JSONB, `plan` JSONB, `warnings` JSONB, `seed` BIGINT, `created_at`, `updated_at`.

Restricciones:

- `UNIQUE (member_id, version)`.
- FK compuesta `(gym_id, member_id)` contra `members(gym_id, id)`.
- Índice `(gym_id, member_id, version DESC)`.
- RLS activado.

### 7.2 Reglas de negocio

- **Nunca se hace `UPDATE` al contenido de una rutina.** Toda creación/edición/regeneración inserta una fila nueva.
- `nextRoutineVersion()` calcula `MAX(version) + 1` por socio/gimnasio dentro de una transacción; si dos pedidos concurrentes chocan, la restricción única actúa como última defensa.
- La versión creada se guarda siempre con `status: 'final'`; no hay flujo de borradores/archivado expuesto en la API.
- `input` y `plan` se guardan completos para auditoría y reproducción; `warnings` también.
- Al fusionar/duplicar socios, las rutinas se reasignan y se recalcula la versión máxima para no violar la única (ver `members/repository.ts`).
- Listar rutinas de un socio devuelve `version DESC, id DESC` con `RoutineListItem`.
- El historial sobrevive al archivado del socio (no se borra).

### 7.3 Editar, regenerar y semilla

- **Editar** (`PATCH /api/routines/:id`):
  - Toma `memberId`, `input` y `rulesVersion` de la versión indicada.
  - Guarda el `plan` enviado, `source: 'manual'`, `seed: 0`, `warnings` previas + aviso de edición manual.
  - El cliente valida antes: días con nombre, bloques con ejercicios, nombres/patrones/reps completos, series 1–20, descanso ≥ 0, progresión y disclaimer.
- **Regenerar** (`POST /api/routines/:id/regenerate`):
  - Usa los mismos `input` de la versión, pero `seed = (routine.input.seed ?? 0) + 1`.
  - Vuelve a generar con el catálogo actual y guarda `source: 'auto'` con la nueva semilla (también dentro de `input.seed`).
  - No requiere que la rutina anterior siga siendo la última; siempre agrega `max+1`.
- **Guardar con plan** (asistente o rutina manual): guarda `source: 'manual'`, `rulesVersion: 'manual-1'` si es alta nueva, `seed: 0` en la columna, pero conserva `input.seed` si el cliente lo mandó (el asistente manda la semilla de la vista previa). Por eso regenerar después usa `input.seed + 1`.

### 7.4 PDF

- `GET /api/routines/:id/pdf` obtiene la rutina y el socio (con filtro de gimnasio) y llama `renderRoutinePdf`.
- `RoutineDocument` incluye cabecera con gimnasio, datos del socio, resumen, advertencias, días con calentamiento/bloques/enfriamiento, progresión y disclaimer.
- El nombre del archivo se normaliza (sin acentos ni caracteres inseguros) y se envía como `rutina-<Apellido>-<Nombre>-v<version>.pdf`.

### 7.5 Entrenamientos del socio

- El portal registra sesiones en `workout_logs` con `routine_id`, `routine_version`, `day_index`, fecha y duración.
- `logTraining()` verifica que la rutina pertenezca al socio y que `dayIndex` exista en el plan.
- `UNIQUE(member_id, routine_id, routine_version, performed_on, day_index)` hace idempotente marcar dos veces la misma sesión.
- Las sesiones quedan atadas a una versión concreta; regenerar o editar no reescribe el historial.

---

## 8. Pruebas existentes

| Archivo | Casos relacionados |
| --- | --- |
| `tests/unit.test.ts` | Genera 3/4/5 días; determinismo con misma semilla; bloqueo por señales de alarma; evita contraindicados con dolor de rodilla; agrupa advertencias de reemplazo/huecos; advertencia por falta de apto médico. |
| `tests/api.test.ts` | Vista previa, guardado con plan, PDF, regeneración a v2; 422 por señal de alarma; 403 en plan Basic; entrenamientos del socio. |
| `tests/security.test.ts` | IDOR entre gimnasios en vista previa/guardado de rutinas y PDF; roles. |

Comandos:

```bash
npm run typecheck
npm test
npm run test:api   # requiere TEST_DATABASE_URL
npm run build
```

Al tocar SQL o catálogo persistido, recordar `npm run migrations:generate` si hubo migración y confirmar el archivo generado.

---

## 9. Puntos a tener en cuenta antes de mejorar

### 9.1 Campos/estructuras hoy poco o nada usados

- `weightKg`, `heightCm`, `injuries`, `notes`, `parq`: se guardan pero no influyen en la generación.
- `sessionMinutes`: solo genera advertencia para 5 días ≤ 45 min; no calcula duración real ni limita ejercicios.
- `impact`: está en el catálogo pero no se usa para filtrar (solo se bloquea vía tag `impact`).
- `mobility`: existe como patrón y hay 3 ejercicios, pero ningún split, accesorio ni fallback lo selecciona.
- `alternatives`: es texto informativo; no se usa para reemplazos automáticos.
- `conditioning` como accesorio termina con 2 series por el clamp de mínimo 2; revisar si se quiere 1 serie real.
- Fallback de `selectExercise()` a solo peso corporal es redundante con el filtro principal.

### 9.2 Comportamientos a preservar o revisar con cuidado

- **Determinismo:** no introducir `Math.random()`, fechas, orden de DB no determinista ni iteración de `Set`/`Map` de forma que afecte la selección cuando hay `seed`. Cualquier cambio de catálogo o de orden de candidatos cambia planes con la misma semilla.
- **Salud primero:** las señales de alarma no se negocian y los tags de contraindicación deben revisarse al agregar ejercicios.
- **Versionado:** nunca `UPDATE` de `plan`/`input`; toda modificación es una versión nueva.
- **Semántica `auto`/`manual`:** hoy el asistente guarda como `manual` porque envía `plan`; si se quiere distinguir «generada y aceptada» de «editada a mano», hay que ajustar el contrato (por ejemplo, endpoint/acción explícita) y decidir qué `rulesVersion`/`seed` guardar. Cualquier cambio debe mantener compatibilidad con rutinas viejas.
- **Reproducibilidad del catálogo:** el seed temprano no actualiza ejercicios existentes si el conteo no cambió; si se edita un ejercicio, agregar un test o un mecanismo de sincronización/versión de catálogo.
- **Aislamiento:** todas las consultas de rutinas usan `getDefaultGymId()` (tenant del actor). Mantenerlo en cualquier endpoint nuevo.

### 9.3 Cómo agregar o cambiar cosas

**Agregar un ejercicio**

1. Sumar el objeto a `EXERCISES` en `exercises.ts` con `slug` único, patrón, equipamiento real, dificultad, `contraindications`, `sportTags`, instrucciones y alternativas.
2. Verificar que el nuevo conteo haga correr el seed (o actualizar la DB de desarrollo) y probar que aparece en `GET /api/exercises`.
3. Correr tests: determinismo puede cambiar para semillas existentes si el catálogo/orden cambia; es esperable si se acepta cambiar planes futuros, pero no debe romper los tests de contraindicaciones ni el 422.
4. Evaluar si conviene subir `RULES_VERSION`.

**Agregar un patrón o un split**

1. Agregar el patrón a `PATTERNS` y a `ExerciseSeed['pattern']`; crear ejercicios compatibles.
2. Si se usa en plantillas, actualizar `SPLITS`; si requiere reemplazo, `FALLBACK_PATTERNS`.
3. Si un patrón nuevo necesita prescripción propia, ampliar `prescription()` con caso explícito.
4. Revisar `CONDITION_CONTRAINDICATIONS` si el patrón tiene riesgo para alguna condición.
5. Agregar tests unitarios y de API; subir `RULES_VERSION`.

**Cambiar reglas de prescripción o selección**

- Documentar el cambio aquí, subir `RULES_VERSION`, agregar/ajustar tests de determinismo, contraindicaciones y advertencias.
- Recordar que las rutinas viejas conservan su `plan` guardado; el cambio solo afecta generaciones/regeneraciones nuevas.

**Cambiar el esquema de `RoutinePlan` o `RoutineInput`**

- Actualizar `src/shared/types.ts` y `src/shared/schemas.ts` (límites Zod) en conjunto.
- Mantener compatibilidad de lectura con planes viejos guardados en JSONB (campos nuevos opcionales o defaults al renderizar).
- Verificar UI (`RoutinePlanView`, editor, PDF) y tests de API.

**Cambiar el flujo de guardado/edición**

- Revisar `service.ts` (`saveRoutine`, `editRoutine`, `regenerateRoutine`), el controller (gating Premium), y si afecta la fuente `auto/manual` o la semilla.
- No romper la inmutabilidad ni el `UNIQUE(member_id, version)`.

---

## 10. Checklist rápido para cambios en el motor

- [ ] ¿Se mantiene el bloqueo por señales de alarma con HTTP 422 `ROUTINE_SAFETY`?
- [ ] ¿Los nuevos ejercicios tienen `contraindications` correctas y equipamiento real?
- [ ] ¿La misma entrada + semilla sigue siendo determinística?
- [ ] ¿Los cambios de catálogo/reglas tienen en cuenta `RULES_VERSION` y la reproducibilidad?
- [ ] ¿El guardado/edición/regeneración sigue creando versión nueva sin `UPDATE` de contenido?
- [ ] ¿Los datos de salud siguen sin loguearse ni exponerse en auditoría?
- [ ] ¿Se actualizaron tests unitarios/API y esta documentación?
- [ ] ¿`npm run typecheck`, `npm test` (o `npm run test:api`) y `npm run build` en verde?
