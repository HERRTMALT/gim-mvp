# Política de datos de salud

**Última actualización:** 12 de diciembre de 2026.

Datos sensibles de los socios: condiciones declaradas, lesiones, medicación, apto médico y notas de salud (`member_health`).

> Resumen público para socios y gimnasios: `/legal/socios/privacidad` y `/legal/gimnasios/privacidad`. Este documento es la referencia interna de operación.

## Finalidad

Se registran solo para adaptar el entrenamiento y resguardar la seguridad del socio. No se usan para publicidad, venta ni fines ajenos al gimnasio.

## Consentimiento

- El alta y la edición piden **consentimiento explícito** mediante una casilla que el socio firma.
- Al guardar se registran **fecha de firma** (`consent_signed_at`) y **versión del texto** (`consent_version`).
- La versión vigente se define en `src/shared/types.ts` (`HEALTH_CONSENT_VERSION`). Si el texto cambia, el panel pide firmar de nuevo.
- Sin consentimiento la ficha se guarda, pero los datos de salud quedan marcados como «Consentimiento pendiente».

## Retención

- Los datos se conservan mientras el socio esté activo.
- Si el socio se archiva, se conservan como máximo **12 meses** desde el archivo, salvo obligación legal.
- Cumplido ese plazo el gimnasio debe borrarlos. Hoy el borrado es **manual** desde el panel; la purga automática queda pendiente.

## Exportación y borrado

- El panel permite **exportar** los datos de salud de un socio en JSON desde su ficha.
- El panel permite **borrar** solo los datos de salud. No borra cuotas, rutinas, pagos ni la ficha del socio.
- Ambas acciones quedan auditadas (`member.health.exported`, `member.health.deleted`) **sin guardar los datos de salud** en la auditoría.
- El borrado es irreversible. Si se necesita conservar una copia, se exporta antes.

## Acceso

- Solo usuarios autenticados del gimnasio dueño del socio pueden ver, exportar o borrar estos datos.
- No se escriben datos de salud en logs, auditoría ni respuestas de error.

## Backups

- Los backups están cifrados y pueden contener datos de salud.
- La clave de cifrado (`BACKUP_ENCRYPTION_KEY`) se guarda fuera del repositorio.
- Un dato borrado puede seguir existiendo en backups anteriores hasta que expiren según la retención de backups (30 diarios + 12 mensuales).

## Responsabilidad del gimnasio

- Informar al socio qué datos se registran y para qué.
- Pedir el consentimiento antes de cargar datos de salud.
- Atender pedidos de exportación o borrado dentro de los **30 días**.
- No compartir los datos con terceros sin autorización.
