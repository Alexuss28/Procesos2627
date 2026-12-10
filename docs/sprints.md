# Evolución por sprints

## Sprint 1 — Base SaaS, usuarios y sesiones

- Estructura inicial de la aplicación web y API.
- Registro e inicio/cierre de sesión.
- Hash de contraseñas y sesiones.
- Roles de usuario y administrador.
- Protección de rutas y administración básica de cuentas.
- Persistencia y registro de actividad.

## Sprint 2 — Grupos y organización de turnos

- Confirmación de cuenta mediante correo.
- Acceso con Google OAuth.
- Grupos de trabajo, miembros e invitaciones.
- Gestión de turnos por grupo.
- Calendario semanal y disponibilidad.
- Solicitudes de cesión e intercambio.
- Cálculo mensual de horas trabajadas.
- Notificaciones internas y correos asociados.

## Sprint 3 — Correcciones, sincronización y colaboración

- Corrección de la representación de turnos nocturnos que cruzan el límite entre semanas: el turno se divide por días y las horas se asignan al día correspondiente (issue #13).
- Mejora del envío de invitaciones a correos que todavía no tienen una cuenta (issue #19): la invitación queda pendiente y el flujo de correo se integra con el servicio de correo configurado.
- Sincronización de turnos con calendarios externos mediante iCalendar (issue #17 y pull request #18).
- Corrección de la configuración de producción para exigir la confirmación del correo al registrarse (issue #22, cerrada el 10/12/2026).
- Ampliación de pruebas y documentación del proyecto.

### Propuestas no implementadas

La issue #12 propone plantillas recurrentes de turnos o exportación de horas. Se mantiene abierta como posible mejora futura, no se va a implementar ahora y no forma parte de las funcionalidades descritas como disponibles.
