# Funcionalidades

## Identidad y cuentas

- Registro local con correo y contraseña.
- Hash de contraseñas mediante `bcryptjs`.
- Confirmación de cuenta y reenvío del correo de confirmación mediante Brevo, si se configura.
- Inicio de sesión, cierre de sesión y consulta de sesión.
- Inicio de sesión y registro con Google OAuth 2.0, si se configura.
- Roles de usuario y administrador.
- Administración de usuarios: listado, comprobación de estado y eliminación según permisos.

## Grupos e invitaciones

- Crear grupos y consultar los grupos a los que pertenece el usuario.
- El creador se convierte en encargado.
- Invitar por correo a personas registradas o no registradas.
- Las invitaciones pendientes pueden aceptarse o rechazarse.
- Consultar y cancelar invitaciones emitidas.
- Expulsar empleados, abandonar un grupo y eliminar un grupo.
- Máximo de 5 grupos como encargado y 50 miembros por grupo.
- Protección de la información: solo los miembros autorizados pueden acceder a los datos del grupo.

## Turnos y calendario

- Crear, modificar y eliminar turnos desde la gestión del grupo.
- Consultar los turnos propios y los del equipo en una vista semanal.
- Consultar disponibilidad para una franja concreta.
- Validar que el turno tenga un intervalo correcto, no supere la duración máxima y no se solape con otros turnos.
- Comprobar solapamientos incluso cuando los turnos pertenecen a grupos diferentes.
- Mantener las notas de turno visibles solo para el encargado y el empleado propietario.
- Distribuir visualmente los turnos que cruzan medianoche entre los días correspondientes.

## Solicitudes

- Solicitar la cesión de un turno o el intercambio por otro turno propio.
- Cancelar solicitudes cuando proceda.
- Aprobar o rechazar solicitudes como encargado.
- Revalidar los solapamientos al aprobar.
- Aplicar los cambios de forma atómica en PostgreSQL.

## Horas y notificaciones

- Consultar horas propias por mes y por grupo.
- Consultar las horas del equipo como encargado.
- Repartir turnos que cruzan de mes entre los meses correspondientes, usando la hora de Madrid.
- Consultar notificaciones, marcar una como leída o marcarlas todas.

## Calendario externo

- Generar un enlace privado iCalendar para sus turnos.
- Suscribirse al feed `.ics` desde Google Calendar, Calendario de Apple u Outlook.
- Regenerar o desactivar el enlace para invalidar el anterior.
- El token secreto se almacena como hash y no se registra en los logs.

## Fuera del alcance actual

Las plantillas de turnos recurrentes y la exportación de horas a CSV/PDF aparecen como propuestas en la issue #12. No deben presentarse como funciones disponibles mientras no se integren en la aplicación.
