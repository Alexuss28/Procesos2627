# Mi SaaS — Organizador de turnos

Aplicación web SaaS para que pequeños negocios organicen los turnos de sus empleados, gestionen grupos de trabajo, tramiten cambios de turno y consulten las horas realizadas.

- **Aplicación desplegada:** https://procesos2627.onrender.com
- **Repositorio:** https://github.com/Alexuss28/Procesos2627
- **Documentación:** [`docs/README.md`](docs/README.md)

> Render puede suspender el servicio gratuito tras un periodo de inactividad. La primera petición puede tardar cerca de un minuto.

## Funcionalidades disponibles

### Cuentas y acceso
- Registro con correo y contraseña. Las contraseñas se almacenan mediante hash con `bcryptjs`.
- Confirmación de cuenta por correo mediante Brevo. En la aplicación desplegada está activada; el usuario debe confirmar su dirección antes de iniciar sesión. La opción se controla con `REQUIERE_CONFIRMACION`.
- Reenvío del correo de confirmación.
- Inicio y cierre de sesión con sesiones mantenidas mediante cookies `httpOnly`.
- Registro e inicio de sesión con Google OAuth 2.0 cuando está configurado.
- Roles de usuario y administrador de la aplicación.
- El administrador puede consultar usuarios, comprobar si están activos y eliminar cuentas. Un usuario normal puede eliminar su propia cuenta.
- Protección de rutas y comprobación de permisos en el servidor.

### Grupos de trabajo
- Crear y consultar grupos. Quien lo crea pasa a ser su encargado.
- Una misma cuenta puede pertenecer a varios grupos y tener distintos roles en cada uno.
- Invitar a personas mediante correo electrónico, incluso si todavía no tienen cuenta: la invitación queda pendiente hasta que se registren.
- Consultar, aceptar o rechazar invitaciones recibidas.
- Consultar y cancelar invitaciones de un grupo.
- El encargado puede expulsar empleados y eliminar el grupo; los empleados pueden abandonar el grupo.
- Límites de producto: hasta 5 grupos como encargado y 50 miembros por grupo.
- Los permisos se basan en la pertenencia al grupo. Los usuarios ajenos no pueden consultar sus datos.

### Turnos, calendario y disponibilidad
- El encargado crea, edita y elimina turnos de los empleados de su grupo.
- Los empleados consultan sus turnos y el calendario del equipo en una vista semanal.
- Los turnos pueden incluir una nota visible para el encargado y el empleado propietario.
- Validación de fechas, duración máxima y solapamientos. Se impiden solapamientos del mismo empleado incluso entre grupos distintos.
- Consulta de disponibilidad: permite comprobar qué empleados del grupo están libres en una franja, teniendo en cuenta sus turnos en todos los grupos.
- Los turnos que cruzan medianoche se representan repartidos entre los días correspondientes del calendario; las horas de cada tramo se contabilizan en el día/semana que corresponda.

### Solicitudes de cambio
- Un empleado puede solicitar ceder un turno a otro compañero o intercambiarlo por uno de sus turnos.
- El encargado del grupo puede aprobar o rechazar solicitudes.
- Los empleados pueden cancelar sus solicitudes cuando el estado lo permite.
- Se comprueban los solapamientos al solicitar y de nuevo al aprobar.
- La aprobación de un intercambio se realiza de forma atómica en PostgreSQL para evitar cambios parciales.
- Las solicitudes se muestran a las personas afectadas y al encargado del grupo.

### Horas trabajadas
- Cada empleado puede consultar sus horas por mes, sumadas entre sus grupos y desglosadas por grupo.
- El encargado puede consultar las horas de los empleados de su grupo.
- Los turnos que cruzan de mes se reparten entre ambos meses usando la zona horaria de Madrid.

### Notificaciones
- Avisos internos sobre eventos relevantes de grupos, turnos y solicitudes.
- Bandeja de notificaciones, marcado individual y marcado de todas como leídas.
- Envío de correos de invitación y otros avisos cuando el servicio de correo está configurado.

### Sincronización con el calendario del móvil (iCalendar)
- Cada usuario puede generar una URL privada para sus turnos desde **Mi cuenta → Calendario del móvil**.
- El enlace genera un feed iCalendar (`.ics`) compatible con Google Calendar, Calendario de Apple y Outlook.
- Incluye los turnos de todos los grupos del usuario, con nombre del grupo y nota.
- Los cambios de turnos se reflejan cuando la aplicación de calendario vuelve a consultar el feed.
- Se puede generar un enlace nuevo o desactivar la sincronización; ambas acciones invalidan el enlace anterior.
- El token es aleatorio, solo se muestra al generarlo y en la base de datos se conserva su hash.

## Tecnologías

| Tecnología | Uso |
|---|---|
| Node.js 20 o superior | Entorno de ejecución |
| Express | Servidor web y API HTTP |
| HTML, CSS y JavaScript | Interfaz sin framework de cliente |
| PostgreSQL / Supabase | Persistencia de usuarios, grupos, turnos y demás datos |
| `pg` | Acceso a PostgreSQL |
| `bcryptjs` | Hash de contraseñas |
| `express-session` y `connect-pg-simple` | Sesiones y persistencia de sesiones en PostgreSQL |
| Brevo | Correo transaccional |
| Google OAuth 2.0 | Registro e inicio de sesión con Google |
| `node:test` | Pruebas automatizadas |
| GitHub Actions | Integración continua |
| Render | Despliegue de la aplicación |

## Arquitectura

El proyecto está organizado por capas:

- `cliente/`: interfaz web y módulos de presentación.
- `cliente/rest.js`: comunicación HTTP con la API.
- `servidor/api.js`: rutas, sesiones, autenticación, autorización y tratamiento de errores.
- `servidor/logica*.js`: reglas de negocio separadas por dominio (usuarios, grupos, turnos, solicitudes, horas, notificaciones y calendario).
- `servidor/datos*.js`: repositorios en memoria y PostgreSQL.
- `servidor/correo.js` y `servidor/google.js`: integraciones externas.
- `servidor/logger.js`: registro de actividad.

La lógica de negocio recibe repositorios y servicios como dependencias, por lo que puede probarse sin depender directamente de Express o PostgreSQL. La interfaz se comunica con el servidor mediante la API `/api/...`.

## Puesta en marcha local

Requisitos: Node.js 20 o superior. Para persistencia real se necesita una base PostgreSQL. Brevo y Google OAuth son necesarios para probar los respectivos flujos externos.

```bash
git clone https://github.com/Alexuss28/Procesos2627.git
cd Procesos2627
npm install
```

Copia `.env.example` a `.env` y configura las variables necesarias. Después:

```bash
npm start
```

Abre http://localhost:3000.

Si no se define `DATABASE_URL`, el servidor usa repositorios en memoria para desarrollo; los datos se pierden al reiniciar. La aplicación desplegada tiene activada la confirmación de cuentas por correo. Para reproducir ese comportamiento en local, configura `REQUIERE_CONFIRMACION=true`, `BREVO_API_KEY`, `MAIL_FROM` y `APP_URL`. Google requiere `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` y `APP_URL`.

## Pruebas

```bash
npm test
```

El comando ejecuta las pruebas automatizadas con el test runner integrado de Node.js (`node --test`). La suite cubre la lógica de usuarios, grupos, turnos, solicitudes, horas, notificaciones y calendario, incluidos escenarios de error y regresión.

## Variables de entorno

Los valores secretos no deben subirse al repositorio. Consulta `.env.example`.

| Variable | Descripción |
|---|---|
| `PORT` | Puerto HTTP; por defecto `3000` (Render proporciona el suyo). |
| `NODE_ENV` | Entorno de ejecución (`development` o `production`). |
| `DATABASE_URL` | Cadena de conexión PostgreSQL. |
| `SESSION_SECRET` | Secreto para firmar las sesiones. |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` | Credenciales para crear el administrador inicial si todavía no existe. |
| `REQUIERE_CONFIRMACION` | `true` exige confirmar la cuenta por correo. |
| `BREVO_API_KEY` | Clave de API de Brevo. |
| `MAIL_FROM` | Remitente verificado en Brevo. |
| `MAIL_FROM_NAME` | Nombre del remitente (opcional). |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | Credenciales OAuth de Google. |
| `APP_URL` | URL base pública usada en enlaces de correo y OAuth. |

## Evolución del proyecto

- **Sprint 1:** cuentas, sesiones, roles, persistencia y administración básica de usuarios.
- **Sprint 2:** confirmación de cuenta, Google OAuth, grupos, invitaciones, turnos, calendario semanal, disponibilidad, solicitudes de cambio y cálculo de horas.
- **Sprint 3:** mejoras y correcciones del calendario y de las invitaciones por correo; sincronización de turnos con calendarios externos mediante iCalendar; ampliación de pruebas y documentación.

### Issues y contribuciones del Sprint 3

Las issues públicas del repositorio incluyen:
- **#13 — Turnos nocturnos que cruzan el límite semanal:** la vista semanal debe distribuir las horas entre los días reales del turno. La implementación actual divide cada turno por días antes de representarlo y sumar las horas de la semana.
- **#19 — Invitación por correo a personas aún no registradas:** el servicio de grupos contempla el envío de invitación mediante el servicio de correo y conserva la invitación pendiente para cuando el destinatario se registre.
- **#17 — Sincronización de turnos con el calendario del móvil:** implementada mediante el feed iCalendar descrito arriba; la PR asociada es la **#18**.
- **#12 — Plantillas de turnos recurrentes o exportación de horas:** propuesta de mejora; no se presenta como funcionalidad implementada en esta versión.

### Estado del repositorio en GitHub (10/12/2026)

- **Pull requests:** 14 en total; las 14 están cerradas. De ellas, **13 están fusionadas (*merged*)** y una, la **#10**, está cerrada sin fusionar. No hay pull requests abiertas.
- **Issue #22 — Confirmación de correo:** cerrada. Se corrigió la configuración del despliegue y la confirmación de correo ya funciona en la aplicación publicada.
- **Issue #12 — Plantillas recurrentes o exportación de horas:** sigue abierta como propuesta de mejora futura. No se va a implementar en esta entrega y no forma parte de las funcionalidades disponibles.

El detalle de las pull requests y de las issues relacionadas con el proyecto está en [docs/issues-pull-requests.md](docs/issues-pull-requests.md). Los estados pueden cambiar; consulta [Issues](https://github.com/Alexuss28/Procesos2627/issues) y [Pull requests](https://github.com/Alexuss28/Procesos2627/pulls) para ver el estado más reciente.

## Calidad y despliegue

- Se trabaja mediante GitHub Flow: cambios en ramas y revisión mediante pull requests.
- GitHub Actions ejecuta `npm ci` y `npm test` en pull requests y cambios en `main`.
- Render despliega automáticamente los cambios integrados en `main`.
