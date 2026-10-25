# CarePoint V4 — control de predespliegue de aceptación profesional (25-10-2026)

Estado: **NO-GO para despliegue/activación**. Este documento registra pruebas previas, no constituye una liberación ni una aceptación UAT firmada.

## Identidad y aislamiento

- Repositorio: Forgejo `netctc/CarePoint-V4`.
- Rama de trabajo aislada: `feature/v4-professional-acceptance`.
- SHA de referencia al iniciar este control: `349be03ecbec28e2c99f48c9dff1d0091419ab7f`.
- Referencias observadas: `main=c0cbd542882038e17be2cd075f92df1b515450a2`; `origin/entorno-v4=08bc93ed5728a86a132ff1246ebf886b9a496e51`.
- Tags de recuperación verificados: `carepoint-v4-pre-profacc-20261023-main`, `carepoint-v4-pre-profacc-20261023-entorno-v4`, `carepoint-v4-pre-profacc-20261023-development`.
- No se aplicaron migraciones a V3 ni V4 activos, no se cambió ningún servicio publicado y no se activó `PROFESSIONAL_ACCEPTANCE_REQUIRED`.

## Evidencias técnicas observadas

| Puerta | Resultado | Límite de la prueba |
|---|---|---|
| Agente UAT staged | PASS, 36/36 tests | Pruebas de contrato; **no** son los 36 escenarios UAT reales |
| Contratos API profesional | PASS, 98/98 | Node 22, dependencias del contenedor, sin red |
| Integración profesional con PostgreSQL sintético | PASS, 6/6 | Tras corregir el fixture para crear cobertura de seguro referenciada por FK |
| Prisma schema multifichero | PASS | Se validó `--schema services/api/prisma`, no un fichero parcial |
| Prisma generate + API `tsc --noEmit` | PASS | En imagen temporal Node 22 |
| API `npm run build` | PASS | Contenedor de prueba Node 22 aislado, generación Prisma previa, código 0 |
| API `npm test` (129 comandos) | 128/129 PASS en contenedor + C10 PASS en checkout real | `npm test` agregado no salió 0 porque la imagen de ejecución no contiene `git`; no se considera puerta global verde |
| Migraciones completas en PostgreSQL desechable | PASS, 133/133 | Base desechable, red interna y cero migraciones inconclusas |
| Doctor Flutter `pub get/test/analyze` | PASS/PASS/PASS | Imagen Flutter 3.44.0, contenedor temporal |
| Provider Flutter `pub get/test/analyze` | PASS/PASS/PASS | Imagen Flutter 3.44.0, contenedor temporal |
| Patient Flutter `pub get/test/analyze` | PASS/PASS/PASS | Imagen Flutter 3.44.0, contenedor temporal |
| Web release Flutter (Doctor/Provider/Patient) | PASS, 3/3 | `flutter build web --release --no-pub`, tres compilaciones en contenedor desechable, 420 s |
| Contratos clínicos de CI | PASS, 25/25 | Contratos Node locales |
| Política Forgejo, lockfile y scanner de seguridad | PASS | Verificación local, no sustituye required check ejecutado por Forgejo |
| Contrato de evidencias UAT | PASS | Plantilla, con `productionAcceptance=false` |
| Comprobación origen despliegue | PASS | Self-test; ningún despliegue ejecutado |

La API declara una cadena de **129 comandos** en `npm test`, pero no scripts `lint` ni `test:e2e` en `services/api/package.json`. Tras compilar en una copia aislada del monorepositorio, **128/129 comandos individuales pasaron** en Node 22 sin red. El comando **64/129, `c10:static-security`**, no se pudo ejecutar allí porque la imagen API carece del binario `git` (`spawnSync git ENOENT`); ese **mismo contrato C10** terminó con código 0 sobre el worktree real con Git disponible, y su escáner recorrió **1.970 archivos de texto versionados** sin incidencias. El agregado único `npm test` **no tiene salida 0 verificada** en la imagen mínima; no se sustituye este hecho por la suma de pruebas independientes. Quedan pendientes la puerta de lint/e2e aplicable, el required check efectivo de Forgejo y la UAT real. Las tres compilaciones web release Flutter no sustituyen esos controles.

## Respaldo exclusivo de PostgreSQL V4

- Base: `carepoint_v4_test` del contenedor `carepoint-v4-test-postgres-1` (sana durante el respaldo).
- Archivo: `/opt/carepoint-v4/backups/professional-acceptance-predeploy-20261025-349be03/carepoint-v4-test.pgcustom`.
- Formato custom `PGDMP`; 13.811.901 bytes.
- SHA-256: `b0aa7f4f640a2ab0e373cad6eccf8a29d7210f3262a3b09a228fd1104ce1f8a9`.
- `pg_restore --list` PASS con 2.259 entradas; carpeta modo `0700`, archivo y manifiesto `0600`.
- **Ensayo de restauración completa PASS (25-10-2026)**: copia SHA-256 verificada dentro del contenedor desechable `carepoint-profacc-restore-drill-20261025`, PostgreSQL 16 sin red ni puertos publicados. `pg_restore --no-owner --no-acl --exit-on-error --jobs=4 -d profacc_restore_drill` finalizó con código 0. Lectura posterior: **264 tablas**, **132 migraciones registradas**, **132 finalizadas**, **0 inconclusas**, **118 MB** de base restaurada. El contenedor y su volumen anónimo exclusivo se eliminaron al terminar; el archivo de respaldo original permanece intacto y protegido. Este ensayo no sustituyó ni modificó V3, V4 activo o Forgejo. Conservar el respaldo hasta superar la ventana de reversión y autorizar su limpieza.

## Digest de imágenes V4 antes del cambio

| Servicio | Digest SHA-256 |
|---|---|
| API | `432e1ef3c5ae1505a238e7476bce4e01d431a2f3b295ebb1e7393d9c2b945320` |
| Admin | `a262c2b0e4a48e4a4dfba83b2394d6b77065b30ec69a5c8ea89e302ed69c9382` |
| Patient | `02b53552767d4bdc2024574114e52745d1ac825889eadaf399b140f1fdd28644` |
| Doctor | `179900e99b52ad415d1d342ea986f538e204801eb359085116957cb6106c4833` |
| Provider | `9108bb5daffd296edf108beba386f1c89a9f5bce70b39e130f6970c433277422` |
| Transport Provider | `fff3832f8c1b6781e1df3b5b7070b74211055c4b0516bac56368e379b7dda3a5` |

## PR de aceptación profesional y repetición del control de Forgejo

- PR abierto: `#47`, `feature/v4-professional-acceptance` → `entorno-v4`, ver `https://forgejo.167.86.92.207.nip.io/netctc/CarePoint-V4/pulls/47`. La rama origen desciende del SHA actual de `entorno-v4` (`953dc805d97d67510a9759d2ad9410497ff08124`) con 41 commits adicionales y 0 divergentes al abrirlo; esto no constituye autorización de fusión.
- Primer resultado del required check sobre `13a12ea10bd6ad0311256ae7ae67e8e70a7e2a1d`: **FAIL**. La reproducción local aisló dos contratos de integridad rechazando seis SHA-256 antiguos en `ops/ci/V4_INTEGRATION_EXECUTION_MATRIX.json`; el inventario `V4_SMOKE_COVERAGE.json` ya contenía los seis SHA actuales correctos.
- Se revisaron los diffs de los seis smoke scripts: adaptan cita provisional, pago previo, notificación y comprobación de recibo idempotente. Solo se repinaron seis hashes de la matriz; no se ejecutaron los 44 scripts de integración ni se modificaron sus estados `BLOCKED_ISOLATED_API_NOT_READY`.
- Tras el cambio, los 17 controles principales y los 21 contratos auxiliares del workflow pasaron localmente: **38/38 PASS**; sintaxis e integridad de integración **44/44 PASS**; `git diff --check` PASS. Falta el **nuevo required check de Forgejo** sobre el commit actualizado y revisión independiente; se mantiene **NO-GO**.

## Reglas de avance y bloqueos

1. **Ruling — dependencia Task 12/13:** los 36 casos funcionales completos precisan una versión V4 candidata desplegada, aunque el plan coloca Task 12 antes del rollout. Se permiten preflight y backup de Task 13, pero **Task 12 permanece NOT_RUN** y no es una autorización de despliegue automático.
2. Pendiente: CI obligatoria de Forgejo sobre PR, batería completa API/lint aplicable y revisión de rama; las compilaciones Flutter locales no sustituyen estos controles.
3. Pendiente: PR revisado hacia `entorno-v4`, migración únicamente V4 con SHA fijado, rollout API/UI compatible, activación posterior de flag solo para nuevas citas.
4. Pendiente: UAT autenticado y evidencias visuales reales de 36/36 modalidades × financiación × decisiones, incluidas devoluciones y seguro mixto, y regresión negativa en teleconsulta/clínica/domicilio.
5. Pendiente: ensayo de rollback por digest, sin rollback destructivo de datos, con compensaciones recuperables; manifiesto de release final y revisión independiente.

**Decisión actual:** mantener el flag apagado y no promover a `main` ni `entorno-v4` hasta que las puertas pendientes estén probadas.
