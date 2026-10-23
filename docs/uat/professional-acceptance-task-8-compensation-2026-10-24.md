# CarePoint V4 — Task 8: compensación tras rechazo profesional

**Fecha:** 2026-10-24 (Asia/Beirut)  
**Rama aislada:** `feature/v4-professional-acceptance`  
**Base antes de la tarea:** `cd344dd81b2c74fdd58d478baf49ab27fc9903ff`  
**Destino:** código fuente solamente; no se ha desplegado ni habilitado el flag V4.

## Contrato implementado

- `ProfessionalDeclineCompensationService.compensateDecline(jobId)` consume un trabajo de compensación ya persistido con la decisión `DECLINED`; no existe un endpoint público que permita elegir trabajos arbitrarios.
- `CARD_PAYMENT` usa `PaymentGatewayService.refund()` con clave estable derivada del evento, fuente y cargo. Crea/reutiliza `PaymentRefund` y emplea la conciliación **existente** `BillingService.settleSuccessfulRefund` para actualizar factura y asiento negativo en `ProviderLedgerEntry` dentro de una transacción SERIALIZABLE. Una repetición posterior a una caída verifica asiento, importe, moneda, referencia e importe acumulado en factura antes de afirmar éxito.
- `INSURANCE_AUTHORIZATION` usa `InsuranceGatewayService.releasePriorAuthorization()`. El simulador devuelve una referencia determinista de reversión. Solo una respuesta `CANCELLED` permite actualizar conjuntamente `PriorAuthorization.status=CANCELLED` y el outbox a `SUCCEEDED` en una misma transacción. **El adaptador externo real carece aún de contrato de reversión verificado y responde explícitamente como no implementado**; nunca se marca éxito.
- Las dos fuentes son trabajos distintos. La vista agregada reporta `PENDING`, `SUCCEEDED`, `FAILED` o `PARTIAL` según los estados; cero trabajos para una decisión `DECLINED` existente equivale a ninguna compensación necesaria. Una decisión inexistente no puede mostrarse como pagada/devuelta.
- Los trabajos `PROCESSING` y `FAILED` no son reclamados automáticamente por invocaciones duplicadas. La política de arrendamientos, reintentos, alertas y reconciliación automática corresponde a la **tarea 9**, todavía pendiente.
- Se rechazan importes no positivos, fuentes incongruentes con cita/proveedor/moneda o referencias asociadas a otra pasarela. Los estados `PENDING` de PSP no generan falsos recibos, devoluciones ni asientos de éxito.

## Matriz RED → GREEN observada

| Escenario | Resultado local aislado | Conciliación esperada |
|---|---|---|
| Tarjeta 15.500 minor SAR | PASS | Una devolución PSP, una `PaymentRefund`, un asiento de `-15.500` |
| Seguro 100 % 15.500; copago 0 | PASS | Anulación de autorización; cero cargos ficticios del paciente |
| Seguro 11.900 + copago 5.100 | PASS | Estado agregado `PARTIAL` tras primera pata; `SUCCEEDED` tras ambas; asiento de `-5.100` |
| Cita sin pago / importe cero | PASS | Sin llamada al proveedor ni `PaymentIntent` artificial |
| Reintento exacto después de éxito | PASS | Sin segunda llamada PSP ni segundo asiento |
| PSP devuelve `PENDING` | PASS | Trabajo y reembolso pendientes; factura no reembolsada |
| Cargo de otra pasarela y seguro de otro adaptador | PASS | Rechazo sin enviar operación al proveedor incorrecto |
| Decisión desconocida | PASS | No se presenta falsamente como compensada |
| Reembolso con asiento borrado/incongruente | PASS | Error de conciliación, no se confirma éxito |
| Caída entre asiento durable y ack del trabajo | PASS | Se reutiliza reembolso asentado, sin duplicados |
| Seguro real sin API de liberación configurada | PASS | Error explícito, sin éxito simulado |

**Comprobación fresca:** `docker run --rm --network none --read-only ... node --test` sobre el worktree, **88 PASS, 0 FAIL, 17 archivos de pruebas**. Cuatro ficheros TypeScript modificados superaron una comprobación de transpilación/sintaxis sin diagnósticos. Esta última **no es** el typecheck completo del proyecto. Todas las pruebas nuevas usan simuladores/dobles de Prisma; **no constituyen** validación real PostgreSQL+JWT+gateway.

## Decisiones y riesgos que continúan abiertos

1. **Ruling — reversión externa:** el gateway de seguros existente no expone una API contractual de cancelación. Se implementa exclusivamente la simulación V4 y se falla de forma cerrada para el proveedor externo. Coste si se activara prematuramente: trabajos `FAILED`, que requieren resolución operativa, nunca una falsa compensación.
2. **Tarea 9 obligatoria:** arrendamiento persistente de trabajadores, recuperación tras timeout, reintento seguro de trabajos `FAILED`/`PROCESSING`, conciliación del estado mixto 70/30, auditoría y cola de excepciones Admin; cancelar el diálogo de motivo no debe realizar efectos.
3. **Antes de activar:** typecheck/lint y build completos, base PostgreSQL sintética real, pruebas E2E autenticadas, conciliación con aseguradora/simulador, CI de Forgejo, capturas Flutter/UAT y despliegue controlado solo a `Entorno-V4`.

**No se modificaron V3 ni servicios, bases de datos, contenedores, puertos, ramas `main` o `Entorno-V4` desplegadas.**
