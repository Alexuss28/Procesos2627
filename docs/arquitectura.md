# Arquitectura

## Organización por capas

La aplicación separa presentación, API, lógica de negocio y persistencia.

### Cliente (`cliente/`)

- `index.html`: estructura de la interfaz.
- `app.js`: inicialización y coordinación de vistas.
- `ui.js`: utilidades de interfaz y creación de elementos.
- `rest.js`: comunicación HTTP con la API.
- `calendario.js`, `turnos.js`, `grupos.js`, `equipo.js`, `solicitudes.js`, `horas.js` y `notificaciones.js`: módulos de interfaz por funcionalidad.
- `estilos.css`: presentación visual.

### Servidor (`servidor/`)

- `api.js`: configuración de Express, rutas HTTP, sesiones, autenticación, autorización y errores.
- `logica.js`: reglas de cuentas y usuarios.
- `logica-grupos.js`: grupos, membresías e invitaciones.
- `logica-turnos.js`: validación y operaciones de turnos.
- `logica-solicitudes.js`: flujo de solicitudes de cambio.
- `logica-horas.js`: cálculo de horas.
- `logica-notificaciones.js`: bandeja de notificaciones.
- `logica-calendario.js`: generación y validación del feed iCalendar.
- `datos*.js`: repositorios en memoria y PostgreSQL.
- `correo.js`: integración de correo con Brevo.
- `google.js`: integración de Google OAuth.
- `logger.js`: registro de actividad.

## Principios

- El cliente consume la API `/api/...`; no accede directamente a la base de datos.
- La lógica de negocio se mantiene separada de Express y de PostgreSQL.
- Los servicios reciben repositorios y colaboradores como dependencias.
- La autorización se realiza en el servidor.
- Las operaciones que requieren consistencia se implementan con transacciones en PostgreSQL.

## Persistencia

Con `DATABASE_URL` configurada se inicializan los repositorios PostgreSQL y el almacén de sesiones. Sin ella, la aplicación utiliza repositorios en memoria para desarrollo, cuyos datos desaparecen al reiniciar.
