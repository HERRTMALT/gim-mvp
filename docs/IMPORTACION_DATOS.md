# Importación y exportación de datos

Documento de requisitos de la importación de socios y de la exportación de datos
(I9 e I10 de `docs/PENDIENTES_LANZAMIENTO_MVP.md`). Describe lo que el sistema
hace hoy, no un plan futuro.

## Alcance

- **Importar socios** desde un archivo de texto delimitado (CSV o TSV), con vista
  previa y confirmación.
- **Exportar** socios, cuotas, rutinas y eventos del gimnasio en CSV o JSON.
- **No** se importan ni exportan datos de salud en este flujo. La salud se trata
  aparte en `docs/POLITICA_DATOS_SALUD.md`.

## Formatos aceptados para importar

- CSV separado por comas, punto y coma o tabulaciones. El parser detecta el
  separador en la primera línea.
- Codificación UTF-8. Un BOM al inicio (`\uFEFF`) se ignora, así que un archivo
  guardado desde Excel no rompe la primera columna.
- Se admiten comillas dobles para campos con comas, punto y coma o saltos de
  línea; `""` dentro de un campo representa una comilla literal.
- Tamaño máximo: **1 MB** de contenido.
- **No se acepta `.xlsx` directo.** Desde Excel: `Archivo → Guardar como → CSV UTF-8`.
  Motivo: evitar una dependencia pesada y con superficie de ataque para leer el
  formato binario.

La UI (`/datos`) permite elegir el archivo o pegar el contenido en un cuadro de
texto.

## Columnas

### Obligatorias

| Columna | Alias aceptados | Regla |
| --- | --- | --- |
| `nombre` | `first_name` | No vacío, máximo 80 caracteres |
| `apellido` | `last_name` | No vacío, máximo 80 caracteres |

Los nombres de columna se normalizan: se ignoran mayúsculas, acentos y espacios
(`Fecha Nacimiento` = `fecha_nacimiento`).

### Opcionales

| Columna | Alias | Regla |
| --- | --- | --- |
| `dni` | `documento` | Máximo 30 caracteres. Clave de duplicado |
| `email` | `correo` | Máximo 120 caracteres. Clave de duplicado |
| `telefono` | — | Máximo 40 caracteres |
| `fecha_nacimiento` | `nacimiento` | Fecha (ver formatos). Máximo 30 caracteres de origen |
| `direccion` | — | Máximo 200 caracteres |
| `contacto_emergencia` | `emergencia_nombre` | Máximo 120 caracteres |
| `telefono_emergencia` | `emergencia_telefono` | Máximo 40 caracteres |
| `notas` | — | Máximo 2000 caracteres |
| `estado` | — | `activo` / `active` o `inactivo` / `inactive`. Por defecto `activo` |
| `plan` | `plan_nombre` | Cuota opcional (ver abajo) |
| `cuota_inicio` | `inicio_cuota` | Cuota opcional |
| `cuota_fin` | `fin_cuota` | Cuota opcional |

Una columna repetida (mismo campo con dos alias) se informa como error y se
descarta la segunda.

### Formatos de fecha

Se aceptan, tanto en `fecha_nacimiento` como en las fechas de cuota:

- `AAAA-MM-DD` (por ejemplo `2026-12-12`).
- `DD/MM/AAAA` y `DD-MM-AAAA` (por ejemplo `12/12/2026`, `12-12-26`).
- Número de serie de Excel (por ejemplo `46368` = `2026-12-12`).

Una fecha inexistente (`31/02/2026`) se rechaza en esa fila.

### Cuota por fila (opcional)

Para crear también una cuota al importar el socio, la fila debe traer **las tres**
columnas: `plan`, `cuota_inicio` y `cuota_fin`. Si falta alguna, la fila se
rechaza con el mensaje correspondiente.

- El **plan** se resuelve contra los planes activos del gimnasio por nombre
  normalizado (sin acentos ni mayúsculas) o por cantidad de días (`3`, `4`, `5`).
  Si no coincide con ningún plan activo, la fila se rechaza.
- El **precio** de la cuota se toma del plan en el momento de importar
  (`price_cents` histórico).
- La cuota se crea con estado `active`.
- `cuota_fin` no puede ser anterior a `cuota_inicio`.

## Duplicados

Antes de insertar, la importación compara contra los socios existentes del
gimnasio:

- **DNI**: se normaliza quitando puntos, espacios y guiones, y comparando en
  minúsculas.
- **Email**: se normaliza a minúsculas y sin espacios.

Si el DNI **o** el email ya existen, la fila se marca como `duplicate` y se
**omite**; no se actualiza al socio existente. Los duplicados dentro del mismo
archivo también se detectan (la segunda aparición se omite).

## Vista previa y confirmación

`POST /api/data/import/members` recibe:

```json
{ "content": "nombre,apellido,...\n...", "dryRun": true }
```

- `dryRun: true` (u omitido): valida y devuelve el reporte **sin guardar nada**.
- `dryRun: false`: aplica la importación de las filas válidas y devuelve el
  mismo reporte con `importedRows`.

El reporte incluye, por cada fila, número de fila, estado (`valid`, `invalid`,
`duplicate`), errores y los datos normalizados (nombre, apellido, DNI, email,
plan y fechas de cuota). La UI muestra hasta 300 filas y ofrece el botón
«Importar N socios» solo después de una vista previa con filas válidas.

La importación aplicada queda auditada como `members.imported` con el conteo de
importados, inválidos y duplicados. No se registran datos de salud.

## Exportación

`GET /api/data/export/:entity?format=csv|json|xlsx` con `entity` en
`members`, `memberships`, `routines`, `events` y `format` en `csv` (por defecto),
`xlsx` o `json`.

- Siempre filtrada por el gimnasio de la sesión.
- CSV en UTF-8 con BOM para que Excel respete los acentos.
- XLSX se entrega como libro Excel (`.xlsx`) con una hoja.
- Cada exportación queda auditada como `data.exported` con entidad, formato y
  cantidad de filas.
- **Nunca** incluye datos de salud ni la tabla `member_health`. Para salud existe
  el flujo específico y auditado de `docs/POLITICA_DATOS_SALUD.md`.

Columnas exportadas:

- **members**: `id`, `nombre`, `apellido`, `dni`, `fecha_nacimiento`, `telefono`,
  `email`, `direccion`, `contacto_emergencia`, `telefono_emergencia`, `estado`,
  `notas`, `alta`.
- **memberships**: `id`, `socio_id`, `nombre`, `apellido`, `dni`, `plan`,
  `dias_por_semana`, `precio_centavos`, `inicio`, `fin`, `estado`, `notas`,
  `creada`.
- **routines**: exporta **una fila por ejercicio** de cada día/bloque de la rutina (se repite la rutina/socio en cada fila). Columnas:
  `rutina_id`, `socio_id`, `nombre`, `apellido`, `dni`, `version`, `estado`,
  `origen`, `reglas_version`, `creada`, `objetivo`, `nivel`, `dias_por_semana`,
  `duracion_min`, `dia_numero`, `dia_nombre`, `dia_foco`, `bloque`,
  `ejercicio_numero`, `ejercicio`, `patron`, `series`, `repeticiones`,
  `descanso_seg`, `rpe`, `notas_ejercicio`.
  Si una rutina/día no tiene ejercicios cargados, se exporta una fila con los datos de rutina/día y columnas de ejercicio vacías.
- **events**: `id`, `titulo`, `descripcion`, `fecha_evento`,
  `cierre_inscripcion`, `limite_cancelacion`, `estado`, `max_asistentes`,
  `inscriptos`, `creado`.

En JSON la exportación de socios tampoco incluye `health`; la de rutinas devuelve el mismo formato aplanado (una fila por ejercicio).

## Ejemplo

```csv
nombre,apellido,dni,email,fecha_nacimiento,telefono,plan,cuota_inicio,cuota_fin
Ana,Pérez,30111222,ana@ejemplo.com,12/05/1990,11-5555-1234,Plan 3 días,01/12/2026,01/01/2027
Bruno,Gómez,28999888,bruno@ejemplo.com,1985-08-20,11-4444-9876,,,
```

La primera fila crea el socio y una cuota con el plan «Plan 3 días». La segunda
crea solo el socio.

## Límites y errores

- Archivo vacío o solo con encabezados: se informa en `errors` y no se importa
  nada.
- Faltan `nombre` o `apellido`: error de archivo, no se procesa ninguna fila.
- Una fila inválida no bloquea al resto: se importan las válidas y se reportan
  las rechazadas.
- El contenido máximo es 1 MB; un valor mayor responde `400`.
