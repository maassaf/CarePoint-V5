# CarePoint V4 — Task 10: aceptación profesional en Flutter

- **Fecha:** 2026-10-24 (Asia/Beirut)
- **Rama:** `feature/v4-professional-acceptance` (worktree aislado en VPS)
- **Base inicial:** Task 9, `0df4041b1c71a513b64103ae4ee78cab956d9356`
- **Alcance:** código Flutter de Médico/Otros Proveedores, pruebas automatizadas y este registro; **sin desplegar ni habilitar flags**.

## Ajuste de rutas frente al plan

La inspección confirmó que `apps/doctor-mobile` y `apps/provider-mobile` no tienen dos agendas independientes: ambas montan `ProviderWorkspace` desde `packages/mobile_core/lib/provider_workspace.dart`, y comparten `CarePointApi` en `packages/mobile_core/lib/carepoint_api.dart`. Por tanto, la implementación principal reside en `packages/mobile_core/lib/professional_decision.dart` y en esos dos módulos compartidos. Cada aplicación incorpora además su prueba de integración de paquete en `apps/*-mobile/test/professional_decision_test.dart`, con `flutter_test` como dependencia de desarrollo.

Esto conserva las rutas y barreras de credenciales/capacidades existentes; no se reescribe la navegación ni se duplica el cliente.

## Contrato y comportamiento

1. Una cita clínica `REQUESTED` o `CONFIRMED` con `professionalDecisionStatus=PENDING` presenta dos acciones explícitas: **Aceptar** y **Rechazar**. Nunca se muestran para citas canceladas, completadas, estados terminales ni modalidades ajenas a telemedicina, clínica o domicilio.
2. Rechazar abre un diálogo con motivo obligatorio (máximo 500 caracteres, sin caracteres de control). Cancelar o confirmar vacío no envía petición alguna. Se envía el motivo normalizado por espacio en los extremos.
3. Ambas acciones envían `POST /api/v1/provider/appointments/:id/decision`, con bearer existente, `decision`, `idempotencyKey` y `reason` solo en `DECLINED`. No se acepta identidad de profesional desde el cliente: el API vuelve a comprobar rol, asignación y vigencia.
4. Doble pulsación bloqueada durante la operación; un reintento del **mismo payload** tras fallo ambiguo reutiliza la misma clave. Un éxito recarga la agenda desde el servidor. Estados `ACCEPTED` y `DECLINED` aparecen como solo lectura.
5. Los errores 401, 403, 409 y de red reciben mensajes localizados, sin exhibir mensajes internos del servidor; al fallar se vuelven a habilitar controles para actualización/reintento. La invalidez de sesión sigue usando el mecanismo compartido.
6. Las acciones clínicas y la entrada a teleconsulta dejan de aparecer en la agenda únicamente por `status=CONFIRMED`: ahora la UI requiere además aceptación profesional y `financialClearance.cleared=true`. El **backend sigue siendo la autoridad definitiva** al iniciar cuidado o emitir credenciales de teleconsulta.
7. Se incluyen copias EN, ES, FR y AR, `Directionality` RTL para árabe, `Wrap` adaptable y presentación separada de la situación de compensaciones financieras `PENDING/FAILED/PARTIAL/SUCCEEDED`.

## TDD y verificación observada

| Prueba | Resultado | Evidencia/alcance |
|---|---|---|
| RED inicial: botón Aceptar ausente | **RED observado** | Flutter test encontró 0 widgets con `professional-accept-appointment-1` aunque la cita cargó correctamente |
| GREEN inicial | **PASS** | Botones integrados en `ProviderWorkspace`, primera prueba verde |
| RED extra: cita cancelada aún muestra acción | **RED observado** | `CANCELLED` con decisión `PENDING` mostraba erróneamente un botón Aceptar |
| GREEN extra | **PASS** | Decisión permitida en UI solo para `REQUESTED` / `CONFIRMED` |
| `packages/mobile_core`: suite completa | **228/228 PASS** | Flutter 3.47.2, incluye aceptación, rechazo, 401/403/409, reintento idéntico, cancelación sin POST y RTL estrecho |
| `packages/mobile_core`: `flutter analyze --no-pub` | **PASS · 0 issues** | Imagen CI `carepoint/forgejo-flutter-android:3.47.2` |
| `apps/doctor-mobile`: `flutter test --no-pub` y `flutter analyze --no-pub` | **1/1 PASS · 0 issues** | Enlace del paquete, aceptación e idempotencia |
| `apps/provider-mobile`: `flutter test --no-pub` y `flutter analyze --no-pub` | **1/1 PASS · 0 issues** | Rechazo, cancelación cero llamadas, árabe RTL |

Se usó un contenedor efímero basado en la imagen Flutter de CI. `flutter pub get` necesitó red para preparar una caché temporal dedicada; las pruebas y análisis posteriores se realizaron sin red y sobre el worktree aislado. No se conectó a PostgreSQL, al backend desplegado ni a pasarelas reales. Las respuestas API de las pruebas UI son sintéticas, por lo que **no equivalen a UAT autenticada**.

## Pendientes antes de promover

- Task 11: estado independiente de financiación y aceptación en Pacientes, incluyendo inicio asistencial deshabilitado según respuesta del servidor y reembolso.
- Task 12: capturas reales y reconciliación UAT en V4 de MED-T04/MED-C01/OTH-C01/OTH-H01/OTH-I01 con datos sintéticos aislados.
- Task 13: CI/build final, backup verificable PostgreSQL V4, migración aditiva V4, revisión de rama y activación gradual tras UAT; flags aún **OFF**.
- Revisar el diff de lockfiles: conservar solo las dependencias necesarias para pruebas de ambas apps y no incluir cambios de versiones temporales en `packages/mobile_core/pubspec.lock`.

**Sin cambios en V3, `main`, `entorno-v4`, datos persistentes, puertos, servicios ni contenedores de las aplicaciones desplegadas.**
