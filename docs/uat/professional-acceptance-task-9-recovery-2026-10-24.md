# CarePoint V4 — Task 9: recuperación y conciliación de compensaciones

**Fecha:** 2026-10-24 (Asia/Beirut)  
**Rama:** `feature/v4-professional-acceptance` (worktree aislado)  
**Base:** Task 8, `a8028d89d524f1ee97a02c3236213a9a40b1ae3e`  
**Destino de este cambio:** solo código, pruebas y evidencia. Sin despliegue ni activación de compensaciones.

## Comportamiento entregado

1. `ProfessionalDeclineCompensationWorkerService` despierta únicamente si se cumplen **simultáneamente** las tres variables `CAREPOINT_DEPLOYMENT_TARGET=v4`, `CAREPOINT_V4_PROFESSIONAL_ACCEPTANCE_ENABLED=true` y `CAREPOINT_V4_COMPENSATION_WORKER_ENABLED=true`. El último flag está desactivado si no se configura. No se habilitan compensaciones en V3 ni en el V4 desplegado.
2. Cada trabajo `PENDING` adquiere un arrendamiento (`PROCESSING`, `leaseUntil`) y aumenta `attemptCount` antes de contactar a la pasarela. Una respuesta tardía de un intento anterior no puede reconocer éxito tras una nueva reclamación: los cambios de estado incluyen el número de intento. Un fallo o caída de proceso deja un trabajo durable recuperable al expirar el arrendamiento.
3. El worker recupera arrendamientos expirados, respeta `nextAttemptAt`, programa reintentos con espera exponencial y límite de intentos, conserva fallos permanentes sin repetir llamadas, y registra auditoría de agotamiento de intentos. Un error temporal al consultar la base de datos no termina el timer.
4. La reversión de seguro y el reembolso de copago son **dos trabajos independientes**. Una pata completada no oculta la otra fallida: el resumen por decisión indica `PARTIAL`, cantidades exactas y estados de cada origen.
5. Rechazamos definitivamente la falsa conciliación de aseguradora sin referencia externa: incluso si responde `CANCELLED`, la autorización local permanece `APPROVED` y el trabajo pasa a `FAILED` (`INSURANCE_REVERSAL_REFERENCE_MISSING`). Se añadió una prueba RED→GREEN para este caso.
6. Se añadió `GET /admin/finance/decline-compensations` con controles de rol Admin y permisos `FINANCE_OPERATE` + `REVENUE_CYCLE_OPERATE`, hasta 250 trabajos abiertos por consulta, recuento total y todas las patas relacionadas para calcular correctamente el agregado. Endpoint **solo lectura**, sin cancelar autorizaciones, alterar estados, emitir reembolsos ni reencolar trabajos.
7. El portal Admin incluye enlace en Finanzas, ruta web `/finance/decline-compensations`, proxy GET autenticado y tabla paginada de incidencias con identificadores abreviados, origen, importes/moneda, estado, intentos, errores, evidencia de referencia externa y siguiente acción. Traducciones EN/ES/FR/AR y dirección RTL para árabe. No incluye botones que muten dinero.
8. La prueba de contrato de acceso a teleconsulta se actualizó para validar el comportamiento vigente: el estado de pago y el permiso de inicio asistencial pueden evaluarse en paralelo, pero **ambos** deben autorizar antes de habilitar `canJoin`. No hubo cambio de comportamiento del servicio de teleconsulta.

## Pruebas ejecutadas y resultados

| Comprobación en contenedor aislado `--network none` | Resultado | Notas |
|---|---|---|
| Suite profesional backend completa, 22 archivos | **124 PASS / 0 FAIL** | Incluye rechazo profesional, estados, políticas, HTTP contracts, teleconsulta, cobertura/seguro, compensación, recuperación, conciliación y RED→GREEN de referencia ausente |
| Scripts Admin: nueva cola y cancelar reembolso | **11 PASS / 0 FAIL** | Tres contratos de pantalla GET/RTL/solo lectura y ocho pruebas de cancelar/importe de reembolso |
| TypeScript backend completo `tsc --noEmit --incremental false` | **PASS / 0 diagnósticos** | Cliente Prisma 6.19.3 generado usando **directorio multifichero** `services/api/prisma` dentro de un contenedor efímero sin red ni conexiones DB |
| Transpilación/sintaxis de ocho archivos TS/TSX afectados | **PASS / 0 errores sintácticos** | No sustituye la compilación Next.js |
| TypeScript Admin completo | **NO CERTIFICADO** | Imagen API disponible carece de módulos `next/*` y tipos CSS Next; 105 errores globales `Cannot find module 'next/...'`, incluyendo páginas preexistentes; solo tres errores del componente nuevo corresponden a esas dependencias ausentes |
| Compilación Next.js + captura visual autenticada + UAT contra PostgreSQL real | **PENDIENTE** | Requiere imagen/dependencias web completas y validación integrada en entorno independiente antes de promover |

**Ejecución segura:** se montó el worktree de solo lectura en contenedores efímeros, se desactivó la red, y la generación de Prisma ocurrió solo en el sistema de archivos temporal del contenedor (sin migración ni conexión a base de datos). Las pruebas de negocio utilizan dobles de Prisma y pasarelas. No representan todavía pruebas reales de reembolso/seguro ni atención en producción.

## Límites, criterios de promoción y continuación

- `INSURANCE_GATEWAY_PROVIDER=external` carece aún de contrato auditado de reversión y falla de manera cerrada. No habilitar el worker con aseguradora real sin implementar/verificar reconciliación externa y tratamiento de resultados desconocidos.
- Confirmar la configuración efectiva de los tres flags en el entorno V4 solo después de E2E/CI, migración Prisma y verificación de rollback. Los flags seguirán **OFF** en la rama actual y en el entorno desplegado.
- Ejecutar build/lint de Admin con sus dependencias Next.js, tests browser de los cuatro idiomas/RTL, permisos por rol, y simulación completa con PostgreSQL sintético y pasarelas; incluir evidencia en el ledger UAT.
- Verificar en Forgejo el CI y someter los cambios a revisión antes de fusionar con `Development` o actualizar `Entorno-V4`; no realizar pushes directos a `main` protegido.
- Los casos de incidencias con resultado externo incierto permanecen visibles para conciliación operativa; ningún operador obtiene aquí un botón para forzar un supuesto reembolso exitoso.

**No se modificaron V3, `main`, la rama `Entorno-V4`, datos persistentes de las aplicaciones desplegadas, puertos, servicios, ni contenedores existentes.**
