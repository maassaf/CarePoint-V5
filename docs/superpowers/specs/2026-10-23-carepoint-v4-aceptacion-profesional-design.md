# CarePoint V4 — Especificación de aceptación profesional independiente

**Fecha:** 23 de octubre de 2026  
**Estado:** propuesta escrita para revisión del propietario; diseño conceptual aprobado el 22 de octubre de 2026  
**Ámbito:** CarePoint V4 (API NestJS/Prisma, Doctor, Provider, Patient, UAT)  
**Exclusiones:** V3, producción, cambios directos sobre `main`, transporte y nuevas integraciones de pago externas

## 1. Finalidad y decisión arquitectónica

El paciente solo puede iniciar una prestación si **se han cumplido de forma independiente** la autorización financiera y la **aceptación explícita del profesional asignado**, además de las condiciones específicas de modalidad, horario, consentimiento y disponibilidad.

Se adopta una dimensión de decisión profesional separada de `Appointment.status`. Se **conservan** los estados existentes de cita —por ejemplo `REQUESTED`, `CONFIRMED`, `CANCELLED`— y la semántica de liquidación o cobertura de la factura. No se reutiliza `CONFIRMED` para simular que el profesional ha aceptado.

Los datos de las pruebas UAT son sintéticos. No se deben borrar ni modificar las citas históricas para introducir la nueva característica.

### Hechos inspeccionados que motivan el cambio

- `services/api/prisma/schema.prisma`: `Appointment` no contiene decisión profesional explícita.
- `services/api/src/modules/scheduling/scheduling.module.ts`: `GET /provider/appointments` permite consultar; no se encontró endpoint para aceptar/rechazar la cita.
- `services/api/src/modules/scheduling/scheduling.service.ts`: la agenda profesional y las reservas actuales se consultan por proveedor; existe una ruta antigua de reserva que puede generar directamente `CONFIRMED` y deberá integrarse o retirarse según se confirme su uso.
- `services/api/src/modules/telehealth/telehealth.service.ts`: comprueba `CONFIRMED`, limpieza financiera, consentimiento, preparación y ventana horaria, pero no aceptación profesional.
- `services/api/src/modules/provider-workflow/provider-workflow.service.ts`: el evento de llegada domiciliaria comprueba `CONFIRMED`, pero no aceptación profesional separada; existe aceptación de transporte, que no se equipara a la aceptación clínica.
- Los escenarios `MED-C01`, `OTH-C01`, `OTH-H01` y `OTH-I01` tienen evidencia financiera, pero la aceptación profesional explícita continúa pendiente. `MED-T04` completó vídeo y auditoría con las reglas anteriores.

**Límite de certeza:** estas rutas y comportamientos fueron inspeccionados en la versión desplegada V4 identificada por SHA `953dc805d97d67510a9759d2ad9410497ff08124`. Antes de modificar código se debe comparar con la rama `Development` vigente en Forgejo y revalidar controladores, modelos y migraciones; no se presupone que un mecanismo de reversión de seguros o reembolso ya exista.

## 2. Alcance funcional

| Actor | Comportamiento exigido |
|---|---|
| Paciente | Solicita cita, obtiene el estado financiero y ve si la aceptación profesional está pendiente, concedida o rechazada. No puede iniciar visita por pagar la factura solamente. |
| Médico | Ve exclusivamente citas asignadas y puede aceptar/rechazar de modo autenticado y auditado. |
| Otro proveedor | Igual que médico para sus servicios de laboratorio, clínica y domicilio, con controles de propiedad y capacidad. |
| Administración | Consulta auditoría y gestiona incidencias de compensación financiera con permisos pertinentes. No se atribuye una decisión clínica al administrador. |
| Motor de atención | Impide iniciar vídeo, registrar llegada domiciliaria o comenzar prestación clínica mientras falte aprobación o financiación. |

No se obliga a aceptar una cita ya finalizada, no se altera retrospectivamente un resultado UAT y no se inicia automáticamente ningún servicio.

## 3. Modelo de datos y compatibilidad

### 3.1 Decisión persistente

Nueva enumeración lógica: `ProfessionalDecisionStatus = PENDING | ACCEPTED | DECLINED`.

Modelo recomendado, con los nombres finales adaptables a las convenciones de Prisma:

- `Appointment.professionalDecisionStatus` nullable y sin valor por defecto en la migración inicial; `null` se interpreta **únicamente** como `LEGACY_UNRECORDED` para citas creadas antes de activar la característica.
- `Appointment.professionalDecidedAt` nullable.
- `Appointment.professionalDecidedByUserId` nullable.
- `Appointment.professionalDeclineReason` nullable.
- `Appointment.professionalDecisionVersion` entero para control de concurrencia, si el patrón de Prisma existente no permite actualización condicional por el estado.
- Tabla inmutable `AppointmentProfessionalDecisionEvent`: identificador, `appointmentId`, `providerId`, usuario actor, decisión, motivo opcional, clave idempotente, fecha y metadatos de auditoría mínimos. Una única primera decisión terminal por cita, protegida por índice único y transacción.

El flujo de **creación de citas nuevas**, en todos sus puntos de entrada activos, escribirá `PENDING` de forma explícita. Las citas históricas no reciben una aceptación ficticia. Las citas históricas terminadas permanecen accesibles solo para consulta y auditoría. Para citas previas al despliegue aún no atendidas se aplicará una política de transición explícita: solicitar decisión real antes de iniciar atención, sin cambiar automáticamente sus finanzas ni su estado clínico.

### 3.2 Reglas de dominio

1. `PENDING → ACCEPTED` o `PENDING → DECLINED` una sola vez; no existe reapertura silenciosa.
2. Una aceptación solo corresponde al `providerId` realmente asignado. Un usuario de otro proveedor, un paciente o un administrador sin delegación clínica formal recibe `403` o `404` sin revelar información de terceros.
3. `CANCELLED`, cita caducada/finalizada o atención ya iniciada rechazan nuevas decisiones (`409`).
4. Reintento con **misma clave y mismo contenido** devuelve el resultado ya persistido, sin duplicar eventos. Reintento contradictorio —misma clave con cuerpo diferente, o intento opuesto tras decisión terminal— devuelve `409`.
5. La decisión queda enlazada con el mismo `appointmentId` en las agendas y la auditoría. La operación es atómica con la inserción del evento.
6. `ACCEPTED` no liquida una factura, no aprueba un seguro y no modifica por sí sola el saldo.
7. `DECLINED` bloquea la atención inmediatamente, aun cuando el pago esté autorizado; la compensación financiera se procesa y se audita por separado.

## 4. API y permisos

Contrato orientativo **versionado en el módulo `provider/appointments`**:

`POST /api/v1/provider/appointments/{appointmentId}/decision`

```json
{
  "decision": "ACCEPTED",
  "reason": null,
  "idempotencyKey": "uuid-del-cliente-para-esta-decision"
}
```

Para rechazo, `decision="DECLINED"` exige `reason` no vacío, con longitud y limpieza de caracteres controladas. La respuesta contiene `appointmentId`, `professionalDecisionStatus`, `decidedAt`, `decidedBy`, `appointmentStatus`, `financialClearance`, `canStartCare` y, cuando corresponda, estado de compensación. Nunca devuelve secretos, datos de pago sensibles o información clínica no pertinente.

La API exige JWT válido, permisos específicos de decisión clínica y que el proveedor asociado sea exactamente el asignado. La autorización se comprueba en el backend, no solo mediante botones. Registrar en auditoría acción, actor, resultado, cita, correlación e instante; evitar información clínica real en trazas.

`GET /provider/appointments` y los endpoints de agenda del paciente incluirán el nuevo estado con una representación coherente. El DTO y la documentación OpenAPI tendrán tests de contrato. No introducir una API incompatible sin versionado o negociación de capacidad.

## 5. Protección del inicio de atención

Servicio central `CareStartEligibility` o equivalente, con una única decisión de dominio reutilizable:

```text
canStartCare =
  appointment.status == CONFIRMED
  AND financialClearance.cleared == true
  AND professionalDecision.status == ACCEPTED
  AND modalityRequirementsSatisfied
  AND notCancelledOrEnded
```

- **Vídeo:** evaluar la regla tanto al consultar `canJoin` como al emitir credencial/token de LiveKit; el consentimiento, los permisos, la preparación y la ventana horaria siguen siendo obligatorios. Una decisión antigua no autoriza usar un token nuevo si se ha cancelado la cita.
- **Domicilio:** ejecutar la regla dentro de `arriveHomeVisit` y antes de cualquier estado `IN_PROGRESS` o equivalente; no depender de la aplicación móvil.
- **Clínica:** localizar todos los endpoints reales de check-in/inicio/atención y aplicar el mismo control. Si no existe una acción inequívoca para iniciar atención, añadir un contrato de dominio probado antes de afirmar cobertura completa.
- **Búsquedas y listados:** mostrar los dos estados al usuario; el frontend no tiene autoridad para calcular el permiso final.

Para registros antiguos con decisión `null`, no inventar `ACCEPTED`. Las atenciones ya finalizadas no se vuelven a evaluar; las aún pendientes requieren aceptación explícita antes del inicio, controlada por activación gradual y comprobación de migración.

## 6. Rechazo, cancelación y compensación financiera

El rechazo debe ejecutarse en transacción junto a:

1. Persistir `DECLINED` y evento de auditoría inmutable.
2. Impedir inmediatamente el inicio de la prestación y nuevos tokens.
3. Cancelar/liberar la reserva y su capacidad según las reglas vigentes, evitando dobles liberaciones.
4. Si hay financiación capturada o cobertura autorizada, persistir un **trabajo de compensación** en outbox idempotente antes de confirmar la transacción.

El procesador de compensación realizará, según el caso:

| Estado financiero al rechazo | Comportamiento exigido |
|---|---|
| Sin cobro ni autorización | Cerrar la cita sin crear reembolso o recibo ficticio. |
| Tarjeta cobrada | Crear una sola devolución ligada al cargo original; conservar asientos y recibos históricos y marcar `REFUND_PENDING`, `REFUNDED` o `REFUND_FAILED` según respuesta real del simulador. |
| Seguro 100 % autorizado | Revocar/liberar la autorización, o revertir un cargo de aseguradora ya contabilizado, sin crear PaymentIntent de importe cero. |
| Seguro parcial + copago | Resolver por separado la reversión de cobertura y el reembolso del copago. Un éxito parcial permanece visible como incidencia. |

Si el proveedor financiero falla, **no** se vuelve a permitir la visita ni se marca devolución completada. Retries con backoff, clave idempotente por (`appointmentId`, tipo de compensación, registro original), reanudación tras caída, alertas administrativas y conciliación diaria. Se debe verificar la implementación real del simulador/reembolso antes de escoger adaptador o tabla; no asumir capacidades inexistentes.

## 7. Experiencia en aplicaciones e idiomas

### Médico y proveedor

- Listar citas recibidas con estados de aceptación, finanzas, fecha, modalidad y paciente ficticio.
- En `PENDING`: acciones **Aceptar** y **Rechazar**; el rechazo abre motivo obligatorio y se cancela sin efectos al cerrar diálogo.
- En `ACCEPTED`/`DECLINED`: mostrar actor y fecha; ocultar acciones no válidas; renderizar errores `401`, `403`, `409`, reintentos y estados de red.
- Prohibir clicks repetidos durante envío; la idempotencia del servidor sigue siendo definitiva.

### Paciente

- Separar visualmente `Finanzas: autorizadas` de `Profesional: pendiente`.
- Mostrar una confirmación de reserva financiera sin presentar la consulta como lista para comenzar.
- En rechazo, informar de cancelación y estado real de reembolso/cobertura, sin prometer devolución completada antes de acreditarla.

Textos necesarios en EN/ES/FR/AR con RTL en árabe; `Sign out` y los menús no deben solaparse. Las capturas UAT deberán comprobar textos, alineación, contraste, estados vacíos y accesibilidad básica en tamaños móviles y escritorio.

## 8. Seguridad, concurrencia y tratamiento de errores

- Decisión dentro de transacción de base de datos con actualización condicional y restricción única, con manejo de dos profesionales/requests concurrentes.
- Validación de `appointmentId`, proveedor activo, vinculación de servicio, status de cita, rol y motivo del rechazo.
- `401` sin JWT; `403/404` para ámbito ajeno según convención antienumeración; `409` si decisión incompatible, cita cancelada o comienzo ya efectuado; `422/400` por datos inválidos; `5xx` trazable sin duplicar efectos.
- Auditoría con correlación de identidad del actor y de la entidad clínica, sin secretos de tokens, contraseñas, tarjetas ni contenido sensible innecesario.
- El rechazo debe ser seguro frente a caídas entre cambio de cita, actualización de slot y envío al gateway; no se realizan devoluciones externas dentro de una transacción DB larga.

## 9. Plan de pruebas exigido antes de activar la característica

| Capa | Prueba mínima / evidencia |
|---|---|
| Unitarias | Matriz decisión PENDING/ACCEPTED/DECLINED × finanzas pendientes/autorizadas/denegadas × modalidad; rechazos por estado inválido. |
| Seguridad | Actor asignado y activo; paciente, otro profesional, proveedor ajeno y token expirado no deciden. |
| Idempotencia | Repetir misma solicitud = un evento; decisiones opuestas concurrentes = una gana, la otra `409`. |
| Consistencia | Respuesta y readback coinciden en paciente, doctor/proveedor, factura, eventos, slot, ledger y auditoría. |
| Pago | Tarjeta exacta, seguro 100 %, seguro 70/30 y sin copago; rechazo antes y después de finanzas; no duplicados. |
| Compensación | Gateway que falla/timeout, retry, caída intermedia, éxito parcial seguro/copago, recuperación y alertas. |
| Teleconsulta | Sin aceptación `canJoin=false`/token denegado; con aceptación + condiciones se conecta; fin `ENDED` auditado. |
| Clínica | El inicio de atención falla antes de aceptación y funciona después, sin saltarse check-in. |
| Domicilio | `arriveHomeVisit` denegado sin aceptación o sin finanzas; aceptado y financiado progresa con actor correcto. |
| UI | Capturas reales paciente/médico/proveedor; estados y traducción ES/EN/FR/AR, RTL árabe. |
| Regresión | Revalidar `MED-T04`, `MED-C01`, `OTH-C01`, `OTH-H01`, `OTH-I01` con citas **nuevas** y no con histórico de solo lectura. |

Cada paso UAT conserva `PASS/FAIL/BLOCKED`, descripción observada, hora local, IDs sintéticos y ruta de evidencia. `PASS` requiere verificaciones reales, no inferencias del código o banner visual. Mantener los escenarios antiguos como baseline, con el SHA anterior y su evidencia.

## 10. Despliegue controlado y criterios de salida

1. Reconocer la rama `Development` actual de Forgejo, su SHA, estado de trabajo y divergencias con la versión de pruebas; no editar el directorio desplegado ni `main`.
2. Preparar rama aislada `feature/v4-professional-acceptance` desde base validada; registrar SHA; no tocar servicios, datos, puertos o contenedores V3.
3. Aplicar migración **aditiva** en V4 y compatibilidad de DTOs. Hacer respaldo verificable de PostgreSQL V4 antes de migrar; no truncar datos UAT existentes.
4. Implementar con pruebas RED→GREEN: modelo y servicio, API/RBAC, gates de atención, compensación, interfaz Flutter y localizaciones.
5. CI obligatorio Forgejo, revisión de código, pruebas de migración, seguridad, integridad e idempotencia. Mantener `main` protegido; abrir PR.
6. Desplegar en `Entorno-V4` solo tras aprobar puertas CI y comprobar configuración; activar bandera de aceptación profesional para **nuevas citas** después de tener API/UI compatibles.
7. Ejecutar nuevos UAT fin-a-fin, reconciliar financiero y atención; verificar `health/ready`, versiones, logs, ramas, auditoría y ausencia de efectos en V3.
8. Documentar rollback: desactivar bandera, revertir imagen de API/UI V4 sin borrar columnas; trabajo de compensación en curso debe quedar reanudable. No deshacer manualmente abonos ya ejecutados.

**Criterio de finalización:** las modalidades clínica, domicilio y vídeo exigen simultáneamente financiación adecuada y decisión `ACCEPTED` del profesional asignado, con pruebas positivas y negativas, compensación de rechazos probada, pantallas autenticadas y ledger sin contradicciones. Ningún escenario se declara cerrado por aprobar únicamente los pasos financieros.

## 11. Decisiones de alcance frente a alternativas

- **Elegida:** campo/registro profesional independiente + API de decisión + control único de inicio. Conserva las reglas de pago actualmente validadas y soporta auditoría.
- **Descartada:** ampliar `Appointment.status` con estados de aceptación; mezclaría agenda, pagos y clínica, rompiendo contratos existentes.
- **Descartada:** aceptar con un evento de la pantalla sin persistencia autoritativa; permitiría discrepancias o saltos al llamar directamente a la API.

**Dependencia por reconfirmar antes de programar:** localizar contratos reales de reversión de seguro/reembolso y todos los puntos de inicio de atención en la rama de desarrollo actual. El diseño exige el comportamiento y las pruebas, pero evita inventar nombres de métodos o esquemas no comprobados.
