require('dotenv').config();
const express = require('express');
const session = require('express-session');
const path = require('path');
const crypto = require('crypto');
const { crearServicioUsuarios, ErrorApp, calcularEstadoUsuario } = require('./logica');
const { crearRepoMemoria, crearRepoPostgres } = require('./datos');
const { crearRepoTurnosMemoria, crearRepoTurnosPostgres } = require('./datos-turnos');
const { crearServicioTurnos } = require('./logica-turnos');
const { crearRepoGruposMemoria, crearRepoGruposPostgres } = require('./datos-grupos');
const { crearServicioGrupos } = require('./logica-grupos');
const { crearRepoSolicitudesMemoria, crearRepoSolicitudesPostgres } = require('./datos-solicitudes');
const { crearServicioSolicitudes } = require('./logica-solicitudes');
const { crearServicioHoras } = require('./logica-horas');
const { crearRepoNotificacionesMemoria, crearRepoNotificacionesPostgres } = require('./datos-notificaciones');
const { crearServicioNotificaciones } = require('./logica-notificaciones');
const { crearServicioCalendario } = require('./logica-calendario');
const { crearCorreoBrevo } = require('./correo');
const { crearGoogle } = require('./google');
const { log } = require('./logger');

function crearApp({
  servicio, turnos, grupos, solicitudes, horas, notificaciones, calendario, store, google = null, urlBase = '',
}) {
  const app = express();
  const produccion = process.env.NODE_ENV === 'production';
  if (produccion) app.set('trust proxy', 1); // Render va detrás de un proxy HTTPS

  app.use(express.json());

  // Log de cada petición
  app.use((req, res, next) => {
    res.on('finish', () => log('info', 'petición', {
      metodo: req.method,
      // sin query string: el token y el código OAuth no deben quedar en los logs.
      // Por lo mismo se oculta el token de la URL del calendario, que va en la ruta.
      ruta: req.path.replace(/^(\/api\/calendario\/feed\/)[^/]+/, '$1***'),
      estado: res.statusCode,
    }));
    next();
  });

  app.use(session({
    store, // undefined => MemoryStore (solo desarrollo)
    secret: process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex'),
    resave: false,
    saveUninitialized: false,
    cookie: { httpOnly: true, sameSite: 'lax', secure: produccion, maxAge: 1000 * 60 * 60 * 24 * 7 },
  }));
  app.use(express.static(path.join(__dirname, '..', 'cliente')));

  const wrap = (fn) => (req, res, next) => fn(req, res).catch(next);
  const guardarSesion = (req) => new Promise((ok, ko) => req.session.save((e) => (e ? ko(e) : ok())));
  const regenerarSesion = (req) => new Promise((ok, ko) => req.session.regenerate((e) => (e ? ko(e) : ok())));

  function requiereSesion(req, res, next) {
    if (!req.session.usuarioId) {
      return next(new ErrorApp('NO_AUTENTICADO', 'Debes iniciar sesión', 401));
    }
    next();
  }

  // ---------------------------------------------------------------- Cuentas y acceso
  app.post('/api/registro', wrap(async (req, res) => {
    res.status(201).json(await servicio.registrar(req.body || {}));
  }));

  // Endpoint público (sin sesión): solo lee la petición, llama a la lógica y responde
  app.post('/api/prueba/estado', (req, res) => {
    try {
      res.status(200).json(calcularEstadoUsuario(req.body || {}));
    } catch (e) {
      if (e instanceof ErrorApp) return res.status(400).json({ error: e.message });
      throw e;
    }
  });

  // Confirmación de cuenta: POST (y no GET) para que un escáner de correo
  // que abra el enlace no active la cuenta por sí solo
  app.post('/api/confirmar', wrap(async (req, res) => {
    const usuario = await servicio.confirmarCuenta((req.body || {}).token);
    res.json({ email: usuario.email, estado: usuario.estado });
  }));

  app.post('/api/reenviar-confirmacion', wrap(async (req, res) => {
    await servicio.reenviarConfirmacion((req.body || {}).email);
    res.status(204).end();
  }));

  app.post('/api/login', wrap(async (req, res) => {
    const usuario = await servicio.iniciarSesion(req.body || {});
    await regenerarSesion(req);
    req.session.usuarioId = usuario.id;
    res.json(usuario);
  }));

  // Acceso con Google (son navegaciones del navegador, por eso redirigen en lugar de devolver JSON)
  app.get('/api/auth/google', async (req, res) => {
    if (!google) return res.redirect('/?error=oauth_no_configurado');
    try {
      const state = crypto.randomBytes(24).toString('hex');
      const nonce = crypto.randomBytes(24).toString('hex');
      const { url, codeVerifier } = await google.iniciar({ state, nonce });
      req.session.oauth = { state, nonce, codeVerifier };
      await guardarSesion(req); // la sesión debe estar guardada antes de salir hacia Google
      res.redirect(url);
    } catch (e) {
      log('error', 'no se pudo iniciar el acceso con Google', { motivo: e.message });
      res.redirect('/?error=oauth_error');
    }
  });

  app.get('/api/auth/google/callback', async (req, res) => {
    const fallo = (codigo) => res.redirect(`/?error=${codigo}`);
    try {
      const guardado = req.session.oauth;
      delete req.session.oauth; // uso único
      if (req.query.error) return fallo('oauth_cancelado');
      if (!google || !guardado
          || typeof req.query.state !== 'string' || req.query.state !== guardado.state
          || typeof req.query.code !== 'string') {
        log('warn', 'callback de Google con estado inválido');
        return fallo('oauth_invalido');
      }
      const identidad = await google.identificar({
        code: req.query.code,
        codeVerifier: guardado.codeVerifier,
        nonce: guardado.nonce,
      });
      const usuario = await servicio.iniciarSesionConProveedor({
        proveedor: 'google',
        proveedorId: identidad.id,
        email: identidad.email,
        emailVerificado: identidad.emailVerificado,
      });
      await regenerarSesion(req);
      req.session.usuarioId = usuario.id;
      res.redirect('/');
    } catch (e) {
      if (e instanceof ErrorApp) return fallo(e.codigo.toLowerCase());
      log('error', 'fallo en el acceso con Google', { motivo: e.message });
      fallo('oauth_error');
    }
  });

  app.post('/api/logout', wrap(async (req, res) => {
    await new Promise((ok) => req.session.destroy(() => ok()));
    res.clearCookie('connect.sid');
    res.status(204).end();
  }));

  app.get('/api/sesion', requiereSesion, wrap(async (req, res) => {
    try {
      res.json(await servicio.obtenerActor(req.session.usuarioId));
    } catch (e) {
      await new Promise((ok) => req.session.destroy(() => ok()));
      throw e;
    }
  }));

  // ---------------------------------------------------------------- Usuarios
  app.get('/api/usuarios', requiereSesion, wrap(async (req, res) => {
    res.json(await servicio.listar(req.session.usuarioId));
  }));

  app.get('/api/usuarios/:id/activo', requiereSesion, wrap(async (req, res) => {
    res.json({ activo: await servicio.estaActivo(req.session.usuarioId, req.params.id) });
  }));

  app.delete('/api/usuarios/:id', requiereSesion, wrap(async (req, res) => {
    await servicio.eliminar(req.session.usuarioId, req.params.id);
    if (req.params.id === req.session.usuarioId) {
      await new Promise((ok) => req.session.destroy(() => ok()));
      res.clearCookie('connect.sid');
    }
    res.status(204).end();
  }));

  // ---------------------------------------------------------------- Turnos
  // Las rutas solo leen la petición, llaman a la lógica y devuelven la respuesta.
  // Los turnos viven dentro de un grupo: los permisos salen de la pertenencia al grupo.
  app.get('/api/turnos/mios', requiereSesion, wrap(async (req, res) => {
    res.json(await turnos.listarMios(req.session.usuarioId, {
      desde: req.query.desde, hasta: req.query.hasta,
    }));
  }));

  app.get('/api/grupos/:id/turnos', requiereSesion, wrap(async (req, res) => {
    res.json(await turnos.listarEquipo(req.session.usuarioId, req.params.id, {
      desde: req.query.desde, hasta: req.query.hasta,
    }));
  }));

  app.get('/api/grupos/:id/disponibilidad', requiereSesion, wrap(async (req, res) => {
    res.json(await turnos.disponibilidad(req.session.usuarioId, req.params.id, {
      inicio: req.query.inicio, fin: req.query.fin,
    }));
  }));

  app.post('/api/grupos/:id/turnos', requiereSesion, wrap(async (req, res) => {
    res.status(201).json(await turnos.crearTurno(req.session.usuarioId, req.params.id, req.body || {}));
  }));

  app.put('/api/turnos/:id', requiereSesion, wrap(async (req, res) => {
    res.json(await turnos.editarTurno(req.session.usuarioId, req.params.id, req.body || {}));
  }));

  app.delete('/api/turnos/:id', requiereSesion, wrap(async (req, res) => {
    await turnos.eliminarTurno(req.session.usuarioId, req.params.id);
    res.status(204).end();
  }));

  // ---------------------------------------------------------------- Grupos e invitaciones
  app.get('/api/grupos', requiereSesion, wrap(async (req, res) => {
    res.json(await grupos.listarMisGrupos(req.session.usuarioId));
  }));

  app.post('/api/grupos', requiereSesion, wrap(async (req, res) => {
    res.status(201).json(await grupos.crearGrupo(req.session.usuarioId, req.body || {}));
  }));

  app.get('/api/grupos/:id', requiereSesion, wrap(async (req, res) => {
    res.json(await grupos.obtenerGrupo(req.session.usuarioId, req.params.id));
  }));

  app.delete('/api/grupos/:id', requiereSesion, wrap(async (req, res) => {
    await grupos.eliminarGrupo(req.session.usuarioId, req.params.id);
    res.status(204).end();
  }));

  app.post('/api/grupos/:id/salir', requiereSesion, wrap(async (req, res) => {
    await grupos.salir(req.session.usuarioId, req.params.id);
    res.status(204).end();
  }));

  app.delete('/api/grupos/:id/miembros/:usuarioId', requiereSesion, wrap(async (req, res) => {
    await grupos.expulsar(req.session.usuarioId, req.params.id, req.params.usuarioId);
    res.status(204).end();
  }));

  app.get('/api/grupos/:id/invitaciones', requiereSesion, wrap(async (req, res) => {
    res.json(await grupos.listarInvitacionesDeGrupo(req.session.usuarioId, req.params.id));
  }));

  app.post('/api/grupos/:id/invitaciones', requiereSesion, wrap(async (req, res) => {
    res.status(201).json(await grupos.invitar(req.session.usuarioId, req.params.id, req.body || {}));
  }));

  app.delete('/api/grupos/:id/invitaciones/:invitacionId', requiereSesion, wrap(async (req, res) => {
    await grupos.cancelarInvitacion(req.session.usuarioId, req.params.id, req.params.invitacionId);
    res.status(204).end();
  }));

  app.get('/api/invitaciones', requiereSesion, wrap(async (req, res) => {
    res.json(await grupos.listarMisInvitaciones(req.session.usuarioId));
  }));

  app.post('/api/invitaciones/:id/aceptar', requiereSesion, wrap(async (req, res) => {
    res.json(await grupos.aceptarInvitacion(req.session.usuarioId, req.params.id));
  }));

  app.post('/api/invitaciones/:id/rechazar', requiereSesion, wrap(async (req, res) => {
    await grupos.rechazarInvitacion(req.session.usuarioId, req.params.id);
    res.status(204).end();
  }));

  // ---------------------------------------------------------------- Solicitudes de cambio y horas
  app.get('/api/grupos/:id/solicitudes', requiereSesion, wrap(async (req, res) => {
    res.json(await solicitudes.listarSolicitudes(req.session.usuarioId, req.params.id, {
      estado: req.query.estado,
    }));
  }));

  app.post('/api/grupos/:id/solicitudes', requiereSesion, wrap(async (req, res) => {
    res.status(201).json(await solicitudes.crearSolicitud(req.session.usuarioId, req.params.id, req.body || {}));
  }));

  app.post('/api/solicitudes/:id/cancelar', requiereSesion, wrap(async (req, res) => {
    res.json(await solicitudes.cancelarSolicitud(req.session.usuarioId, req.params.id));
  }));

  app.post('/api/solicitudes/:id/aprobar', requiereSesion, wrap(async (req, res) => {
    res.json(await solicitudes.aprobarSolicitud(req.session.usuarioId, req.params.id, req.body || {}));
  }));

  app.post('/api/solicitudes/:id/rechazar', requiereSesion, wrap(async (req, res) => {
    res.json(await solicitudes.rechazarSolicitud(req.session.usuarioId, req.params.id, req.body || {}));
  }));

  app.get('/api/horas', requiereSesion, wrap(async (req, res) => {
    res.json(await horas.horasMias(req.session.usuarioId, { mes: req.query.mes }));
  }));

  app.get('/api/grupos/:id/horas', requiereSesion, wrap(async (req, res) => {
    res.json(await horas.horasDelGrupo(req.session.usuarioId, req.params.id, { mes: req.query.mes }));
  }));

  // ---------------------------------------------------------------- Notificaciones
  app.get('/api/notificaciones', requiereSesion, wrap(async (req, res) => {
    res.json(await notificaciones.listar(req.session.usuarioId, { limite: req.query.limite }));
  }));

  app.post('/api/notificaciones/leer-todas', requiereSesion, wrap(async (req, res) => {
    await notificaciones.marcarTodasLeidas(req.session.usuarioId);
    res.status(204).end();
  }));

  app.post('/api/notificaciones/:id/leer', requiereSesion, wrap(async (req, res) => {
    await notificaciones.marcarLeida(req.session.usuarioId, req.params.id);
    res.status(204).end();
  }));

  // ---------------------------------------------------------------- Calendario del móvil (iCal)
  app.get('/api/calendario', requiereSesion, wrap(async (req, res) => {
    res.json(await calendario.estado(req.session.usuarioId));
  }));

  // Genera una URL secreta nueva (la anterior deja de funcionar). Se muestra solo esta vez.
  app.post('/api/calendario', requiereSesion, wrap(async (req, res) => {
    res.status(201).json(await calendario.generarEnlace(req.session.usuarioId, {
      urlBase: urlBase || `${req.protocol}://${req.get('host')}`,
    }));
  }));

  app.delete('/api/calendario', requiereSesion, wrap(async (req, res) => {
    res.json(await calendario.desactivar(req.session.usuarioId));
  }));

  // Público (sin sesión): lo piden Google Calendar, Apple Calendar u Outlook. El token es la credencial.
  app.get('/api/calendario/feed/:token.ics', wrap(async (req, res) => {
    const ics = await calendario.feed(req.params.token);
    res.set({
      'Content-Type': 'text/calendar; charset=utf-8',
      'Content-Disposition': 'inline; filename="mis-turnos.ics"',
      'Cache-Control': 'private, max-age=300',
      'X-Robots-Tag': 'noindex',
    });
    res.send(ics);
  }));

  // ---------------------------------------------------------------- Errores
  app.use((err, req, res, next) => {
    if (err.type === 'entity.parse.failed') {
      return res.status(400).json({ error: 'El cuerpo no es un JSON válido' });
    }
    if (err instanceof ErrorApp) {
      return res.status(err.estado).json({ error: { codigo: err.codigo, mensaje: err.message } });
    }
    log('error', 'error interno', { mensaje: err.message });
    res.status(500).json({ error: { codigo: 'ERROR_INTERNO', mensaje: 'Error interno del servidor' } });
  });

  return app;
}

async function arrancar() {
  let repo, repoGrupos, repoTurnos, repoSolicitudes, repoNotificaciones, store;

  if (process.env.DATABASE_URL) {
    repo = crearRepoPostgres(process.env.DATABASE_URL);
    await repo.inicializar();                    // primero usuarios; después grupos y turnos
    repoGrupos = crearRepoGruposPostgres(repo.pool);
    await repoGrupos.inicializar();
    repoTurnos = crearRepoTurnosPostgres(repo.pool);
    await repoTurnos.inicializar();
    repoSolicitudes = crearRepoSolicitudesPostgres(repo.pool);
    await repoSolicitudes.inicializar();
    repoNotificaciones = crearRepoNotificacionesPostgres(repo.pool);
    await repoNotificaciones.inicializar();
    const PgSession = require('connect-pg-simple')(session);
    store = new PgSession({ pool: repo.pool, createTableIfMissing: true });
  } else {
    log('warn', 'DATABASE_URL no definida: usando datos en memoria (solo desarrollo)');
    repo = crearRepoMemoria();
    repoGrupos = crearRepoGruposMemoria();
    repoTurnos = crearRepoTurnosMemoria();
    repoSolicitudes = crearRepoSolicitudesMemoria({ repoTurnos });
    repoNotificaciones = crearRepoNotificacionesMemoria();
  }

  const requiereConfirmacion = process.env.REQUIERE_CONFIRMACION === 'true';
  const urlBase = (process.env.APP_URL || '').replace(/\/+$/, '');

  let correo = null;
  if (process.env.BREVO_API_KEY && process.env.MAIL_FROM) {
    correo = crearCorreoBrevo({
      apiKey: process.env.BREVO_API_KEY,
      remitente: process.env.MAIL_FROM,
      nombreRemitente: process.env.MAIL_FROM_NAME || 'Mi aplicación',
    });
  }
  // Falla al arrancar, no en el primer registro, si la configuración está incompleta
  if (requiereConfirmacion && (!correo || !urlBase)) {
    throw new Error('REQUIERE_CONFIRMACION=true exige BREVO_API_KEY, MAIL_FROM y APP_URL');
  }

  let google = null;
  if (process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET && urlBase) {
    google = crearGoogle({
      clientId: process.env.GOOGLE_CLIENT_ID,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET,
      urlBase,
    });
  } else {
    log('warn', 'Google OAuth no configurado (GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET y APP_URL): el botón no funcionará');
  }

  const servicio = crearServicioUsuarios({ repo, correo, urlBase, log, requiereConfirmacion });
  const notificaciones = crearServicioNotificaciones({ repo: repoNotificaciones, repoUsuarios: repo, log });
  const { notificar } = notificaciones; // los demás servicios lo usan para avisar de lo que pasa
  const turnos = crearServicioTurnos({ repo: repoTurnos, repoGrupos, repoUsuarios: repo, notificar, log });
  const grupos = crearServicioGrupos({
    repo: repoGrupos,
    repoUsuarios: repo,
    repoTurnos,
    notificar,
    servicioCorreo: correo,
    urlBase,
    log
  });
  const solicitudes = crearServicioSolicitudes({
    repo: repoSolicitudes, repoTurnos, repoGrupos, repoUsuarios: repo, notificar, log,
  });
  const horas = crearServicioHoras({ repoTurnos, repoGrupos, repoUsuarios: repo });
  const calendario = crearServicioCalendario({ repoUsuarios: repo, repoTurnos, repoGrupos, log });

  if (process.env.ADMIN_EMAIL && process.env.ADMIN_PASSWORD) {
    await servicio.asegurarAdministrador(process.env.ADMIN_EMAIL, process.env.ADMIN_PASSWORD);
  } else {
    log('warn', 'ADMIN_EMAIL/ADMIN_PASSWORD no definidas: no se crea administrador');
  }

  const puerto = process.env.PORT || 3000;
  crearApp({
    servicio, turnos, grupos, solicitudes, horas, notificaciones, calendario, store, google, urlBase,
  }).listen(puerto, () => log('info', 'servidor arrancado', { puerto }));
}

if (require.main === module) {
  arrancar().catch((e) => { console.error(e); process.exit(1); });
}

module.exports = { crearApp };