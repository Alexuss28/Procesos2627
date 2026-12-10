# Pruebas y calidad

## Ejecutar la suite

Desde la raíz del proyecto:

```bash
npm test
```

El script ejecuta `node --test`, el test runner integrado de Node.js.

## Cobertura funcional

La carpeta `servidor/` contiene pruebas para los servicios y reglas de negocio, entre ellas:

- Usuarios, registro, confirmación y autenticación.
- Grupos, membresías e invitaciones.
- Creación, edición, eliminación y validación de turnos.
- Solicitudes de cesión e intercambio.
- Cálculo de horas.
- Notificaciones.
- Calendario y reglas de fechas.
- Casos de error y permisos.

## Integración continua

El workflow `.github/workflows/ci.yml` instala dependencias con `npm ci` y ejecuta `npm test` en pull requests y cambios en `main`.

El despliegue de Render se realiza al integrar cambios en la rama principal, según la configuración del servicio.
