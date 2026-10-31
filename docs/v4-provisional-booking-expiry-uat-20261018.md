# CarePoint V4 — caducidad conservadora de reservas provisionales (#40)

**Rama:** `fix/v4-provisional-booking-expiry-20261018`
**Base:** `b3bbf8f3` del PR #38, por lo que debe integrarse solo después de la máquina de estados financieros.
**Despliegue:** NO realizado. Worker deshabilitado por defecto.

## Comportamiento implementado
- `ProvisionalBookingExpiryService`: proceso periódico opcional, sin ejecutarse si falta habilitación expresa. Configuración obligatoria al habilitarlo:
  - `PROVISIONAL_BOOKING_EXPIRY_ENABLED=true`
  - `PROVISIONAL_BOOKING_EXPIRY_TTL_MINUTES` de 10 a 240
  - `PROVISIONAL_BOOKING_EXPIRY_POLL_MS` de 15000 a 3600000
  - `PROVISIONAL_BOOKING_EXPIRY_BATCH_SIZE` de 1 a 100
- Selecciona de forma limitada citas `REQUESTED` fuera del plazo y con factura `OPEN`, sin abonos ni responsabilidad aseguradora. Descarta intentos PSP `PROCESSING`/`SUCCEEDED`, cualquier recibo y cualquier comprobación de elegibilidad o autorización previa.
- Bloquea la cita con `SELECT ... FOR UPDATE`, vuelve a verificar toda la evidencia dentro de una transacción serializable, marca `CANCELLED` con razón `PAYMENT_WINDOW_EXPIRED` y decrementa exactamente una vez la disponibilidad. Un trigger PostgreSQL existente cambia automáticamente la factura impagada a `VOID`. El cambio y la solicitud de auditoría se escriben en la misma transacción.
- `BillingService.createPaymentIntent` bloquea esa misma cita y registra el intento `PROCESSING` antes de llamar al gateway, impidiendo la carrera con el expirador. Rechaza un checkout tardío cuando la política está habilitada; una cita cancelada/factura VOID no acepta nuevos pagos. No se modifican reembolsos ni operaciones LIVE.

## Pruebas sobre PostgreSQL sombra
- `services/api/test/v4-provisional-expiry.shadow.test.cjs`, log: `/opt/carepoint-v4/backups/uat-financial-rebaseline-20261017/provisional-expiry-shadow-integration-v4.log`.
- TypeScript: PASS; NestJS build: PASS.
- Expiración de reserva sin pago y de pago rechazado: PASS.
- Plazo de 9 minutos, menor que TTL=10: no expira, PASS.
- Reintento de expiración: no duplica liberación, PASS.
- Estado `PROCESSING` y citas `CONFIRMED`: sin cambios, PASS.
- Trigger automático `Invoice.OPEN → VOID`: PASS.
- Pago después de expiración: rechazado antes de llamada al gateway, PASS.
- Pago en ventana válida: llega al gateway de prueba y registra FAILED, PASS.
- Auditoría: la prueba verificó dos invocaciones a `writeInTransaction` mediante sustituto controlado. **PENDIENTE** verificar persistencia real de `AuditIntegrityRecord`, hash chain y SIEM.

## Validaciones pendientes antes de habilitar
1. **PASS en PostgreSQL sombra:** dos transacciones reales compitieron por la misma cita: checkout marcó `updatedAt` y creó intento `PROCESSING` en el mismo commit; caducidad reintentó el SQLSTATE 40001 (Prisma P2010) y mantuvo la cita `REQUESTED` sin liberar capacidad. **Pendiente:** validar callbacks PSP externos tardíos y cancelación con pasarela real.
2. Comprobar reanudación y conciliación de intentos `PROCESSING` abandonados sin retener la franja indefinidamente. No cancelar automáticamente PSP pendiente sin conciliación.
3. Comprobar seguros/copagos y solicitudes de elegibilidad iniciadas concurrentemente, con política explícita de tiempo de adjudicación.
4. Caducidad al reprogramar o cancelar, integración con listas de espera y notificaciones de solicitud provisional.
5. **PASS auditoría en sombra:** `DatabaseAuditService` real creó un único `AuditEvent` más su `AuditIntegrityRecord`, con `AuditIntegrityHead` actualizado y hash anterior correcto. **Pendiente:** regresión completa 234 pasos UAT, exportación SIEM habilitada y despliegue.
6. Pasar CI completo y revisión del PR dependiente del #38 antes del despliegue V4; no tocar V3 ni bases activas.

## Recuperación y seguridad
El respaldo SQL `postgres-v4-before-financial-rebaseline.dump` y los scripts de reset guardados corresponden a un entorno de pruebas sin datos clínicos reales. Toda operación de expiración usada en las pruebas se limitó a PostgreSQL sombra; la base activa V4 no fue modificada. Sin la configuración de habilitación el worker no se ejecuta.


## Evidencia adicional de concurrencia y auditoría — 18 oct 2026
- `services/api/test/v4-provisional-expiry-race.shadow.test.cjs`: **PASS** al competir dos transacciones PostgreSQL. Se detectó y corrigió una carrera real por instantánea: un simple `SELECT FOR UPDATE` en checkout no obliga al lector SERIALIZABLE a ver un nuevo intento de pago. Checkout ahora actualiza `Appointment.updatedAt` exclusivamente si `REQUESTED` y crea el intento `PROCESSING` en el mismo commit. El expirador maneja específicamente `P2034` y `P2010` con `meta.code=40001`, reintentando como máximo 3 veces; no oculta otros fallos.
- `services/api/test/v4-provisional-expiry-audit.shadow.test.cjs`: **PASS** con `DatabaseAuditService` real (no mock). Evento, registro hash y cabecera se enlazaron; un segundo intento no generó duplicado. La exportación SIEM externa estaba deshabilitada expresamente en esta prueba.
- Log firmado por la ejecución en VPS: `/opt/carepoint-v4/backups/uat-financial-rebaseline-20261017/provisional-expiry-concurrency-audit-v4.log`. TypeScript y compilación NestJS **PASS**.
- **Bloqueos restantes:** finalización/timeout conciliado de PSP `PROCESSING`, arbitraje de autorizaciones de seguro en vuelo, políticas de reembolso y notificaciones, pruebas reales de frontend, CI, 234 pasos UAT. **No habilitar el worker** hasta el cierre de estos puntos.
