# Instalación y configuración

## Requisitos

- Node.js 20 o superior.
- PostgreSQL para persistencia real (por ejemplo, un proyecto Supabase).
- Brevo para correo transaccional y Google OAuth para probar esos accesos externos.

## Instalación

```bash
git clone https://github.com/Alexuss28/Procesos2627.git
cd Procesos2627
npm install
```

Copia `.env.example` a `.env` y completa las variables necesarias. Arranca:

```bash
npm start
```

Abre http://localhost:3000.

## Variables

| Variable | Descripción |
|---|---|
| `PORT` | Puerto HTTP; predeterminado 3000. |
| `NODE_ENV` | `development` o `production`. |
| `DATABASE_URL` | Conexión a PostgreSQL. |
| `SESSION_SECRET` | Secreto de firma de sesión. |
| `ADMIN_EMAIL` | Correo del administrador inicial. |
| `ADMIN_PASSWORD` | Contraseña del administrador inicial. |
| `REQUIERE_CONFIRMACION` | `true` exige confirmación por correo. |
| `BREVO_API_KEY` | Clave de Brevo. |
| `MAIL_FROM` | Remitente verificado. |
| `MAIL_FROM_NAME` | Nombre del remitente, opcional. |
| `GOOGLE_CLIENT_ID` | ID de cliente OAuth. |
| `GOOGLE_CLIENT_SECRET` | Secreto OAuth. |
| `APP_URL` | URL base usada para enlaces de correo y callback OAuth. |

Para activar confirmación por correo se necesitan `REQUIERE_CONFIRMACION=true`, `BREVO_API_KEY`, `MAIL_FROM` y `APP_URL`. Para Google OAuth se necesitan `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` y `APP_URL`.

## Notas de desarrollo

- Sin `DATABASE_URL`, los datos se guardan en memoria y se pierden al reiniciar.
- Si no se configura Brevo, el correo no estará disponible.
- Si no se configura Google OAuth, el acceso con Google no estará operativo.
- No compartas ni subas el archivo `.env` ni secretos reales.
