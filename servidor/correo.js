// Adaptador de correo: usa la API HTTPS de Brevo (el SMTP está bloqueado en Render gratis).
function crearCorreoBrevo({ apiKey, remitente, nombreRemitente = 'Mi aplicación' }) {
  return {
    async enviarConfirmacion({ email, enlace }) {
      const res = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: {
          'api-key': apiKey,
          'content-type': 'application/json',
          accept: 'application/json',
        },
        body: JSON.stringify({
          sender: { name: nombreRemitente, email: remitente },
          to: [{ email }],
          subject: 'Confirma tu cuenta',
          htmlContent:
            `<p>Hola,</p>` +
            `<p>Para activar tu cuenta pulsa el siguiente enlace (válido durante 24 horas):</p>` +
            `<p><a href="${enlace}">Confirmar mi cuenta</a></p>` +
            `<p>Si no has creado esta cuenta, ignora este mensaje.</p>`,
          textContent: `Para activar tu cuenta abre este enlace (válido 24 horas): ${enlace}`,
        }),
        signal: AbortSignal.timeout(10000),
      });
      if (!res.ok) {
        const detalle = await res.text().catch(() => '');
        throw new Error(`Brevo respondió ${res.status}: ${detalle.slice(0, 200)}`);
      }
    },

    async enviarInvitacion({ email, grupoNombre, enlace }) {
      const escapar = (texto) => String(texto).replace(/[&<>"']/g, (c) => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
      })[c]);

      const grupo = escapar(grupoNombre);
      const url = escapar(enlace);

      const res = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: {
          'api-key': apiKey,
          'content-type': 'application/json',
          accept: 'application/json',
        },
        body: JSON.stringify({
          sender: { name: nombreRemitente, email: remitente },
          to: [{ email }],
          subject: `Te han invitado al grupo ${grupoNombre}`,
          htmlContent:
            `<p>Hola,</p>` +
            `<p>Te han invitado a unirte al grupo <strong>${grupo}</strong>.</p>` +
            `<p>Para aceptar la invitación, crea una cuenta con esta dirección de correo electrónico:</p>` +
            `<p><a href="${url}">Crear mi cuenta</a></p>` +
            `<p>Una vez registrado, podrás aceptar la invitación desde la aplicación.</p>`,
          textContent:
            `Te han invitado al grupo ${grupoNombre}. ` +
            `Regístrate con este correo electrónico en ${enlace} ` +
            `para poder aceptar la invitación.`,
        }),
        signal: AbortSignal.timeout(10000),
      });

      if (!res.ok) {
        const detalle = await res.text().catch(() => '');
        throw new Error(`Brevo respondió ${res.status}: ${detalle.slice(0, 200)}`);
      }
    },
  };
}

module.exports = { crearCorreoBrevo };