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
| Migraciones completas en PostgreSQL desechable | PASS, 133/133 | Base desechable, red interna y cero migraciones inconclusas |
| Doctor Flutter `pub get/test/analyze` | PASS/PASS/PASS | Imagen Flutter 3.44.0, contenedor temporal |
| Provider Flutter `pub get/test/analyze` | PASS/PASS/PASS | Imagen Flutter 3.44.0, contenedor temporal |
| Patient Flutter `pub get/test/analyze` | PASS/PASS/PASS | Imagen Flutter 3.44.0, contenedor temporal |
| Web release Flutter (Doctor/Provider/Patient) | PASS, 3/3 | `flutter build web --release --no-pub`, tres compilaciones en contenedor desechable, 420 s |
| Contratos clínicos de CI | PASS, 25/25 | Contratos Node locales |
| Política Forgejo, lockfile y scanner de seguridad | PASS | Verificación local, no sustituye required check ejecutado por Forgejo |
| Contrato de evidencias UAT | PASS | Plantilla, con `productionAcceptance=false` |
| Comprobación origen despliegue | PASS | Self-test; ningún despliegue ejecutado |

La API no declara un script `lint` en `services/api/package.json`; queda pendiente resolver explícitamente la puerta de lint en la CI final. La batería completa de API no está validada; las tres compilaciones web release de Flutter sí terminaron correctamente, pero no sustituyen la UAT real ni la CI exigida por Forgejo.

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

## Reglas de avance y bloqueos

1. **Ruling — dependencia Task 12/13:** los 36 casos funcionales completos precisan una versión V4 candidata desplegada, aunque el plan coloca Task 12 antes del rollout. Se permiten preflight y backup de Task 13, pero **Task 12 permanece NOT_RUN** y no es una autorización de despliegue automático.
2. Pendiente: CI obligatoria de Forgejo sobre PR, batería completa API/lint aplicable y revisión de rama; las compilaciones Flutter locales no sustituyen estos controles.
3. Pendiente: PR revisado hacia `entorno-v4`, migración únicamente V4 con SHA fijado, rollout API/UI compatible, activación posterior de flag solo para nuevas citas.
4. Pendiente: UAT autenticado y evidencias visuales reales de 36/36 modalidades × financiación × decisiones, incluidas devoluciones y seguro mixto, y regresión negativa en teleconsulta/clínica/domicilio.
5. Pendiente: ensayo de rollback por digest, sin rollback destructivo de datos, con compensaciones recuperables; manifiesto de release final y revisión independiente.

**Decisión actual:** mantener el flag apagado y no promover a `main` ni `entorno-v4` hasta que las puertas pendientes estén probadas.
