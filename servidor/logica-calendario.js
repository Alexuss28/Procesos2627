const crypto = require('crypto');
const { ErrorApp } = require('./logica');

// Sincronización con el calendario del móvil (Google Calendar, Apple Calendar, Outlook...).
// Cada usuario puede activar una URL secreta que devuelve sus turnos en formato iCalendar (RFC 5545).
// El calendario se suscribe una vez a esa URL y la vuelve a pedir cada cierto tiempo, así que los
// cambios de turno (ediciones, cesiones, intercambios aprobados) aparecen solos en el móvil.
//
// La URL no puede llevar la cookie de sesión (la piden los servidores de Google o Apple), así que el
// token ES la credencial: se guarda solo su hash, como el token de confirmación, y solo se muestra
// una vez al generarlo. Si se filtra, se genera uno nuevo y el anterior deja de funcionar.

const DIAS_ATRAS = 31;     // el calendario también enseña los turnos del último mes
const DIAS_ADELANTE = 186; // y los de los próximos seis meses
const MS_DIA = 24 * 60 * 60 * 1000;
const RUTA_FEED = '/api/calendario/feed';

const hashToken = (token) => crypto.createHash('sha256').update(token).digest('hex');

// ---------------------------------------------------------------- iCalendar (funciones puras)

// 2026-12-02T09:00:00.000Z -> 20261202T090000Z (siempre en UTC: cada calendario lo pasa a su hora local)
const fechaIcs = (fecha) => new Date(fecha).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

// En los textos hay que escapar \ ; , y los saltos de línea (RFC 5545, 3.3.11)
const escaparTexto = (texto) => String(texto)
  .replace(/\\/g, '\\\\')
  .replace(/;/g, '\\;')
  .replace(/,/g, '\\,')
  .replace(/\r\n|\r|\n/g, '\\n');

// Las líneas no pueden pasar de 75 octetos: se parten y la continuación empieza por un espacio (3.1).
// Se cuenta en bytes UTF-8 y nunca se corta un carácter por la mitad (tildes, ñ, emojis).
function plegarLinea(linea) {
  const trozos = [];
  let actual = '';
  let bytes = 0;
  for (const caracter of linea) {
    const tam = Buffer.byteLength(caracter, 'utf8');
    const limite = trozos.length === 0 ? 75 : 74; // las continuaciones ya gastan 1 octeto en el espacio
    if (bytes + tam > limite) {
      trozos.push(actual);
      actual = '';
      bytes = 0;
    }
    actual += caracter;
    bytes += tam;
  }
  trozos.push(actual);
  return trozos.join('\r\n ');
}

// eventos: [{ uid, inicio, fin, titulo, descripcion }]
function generarIcs(eventos, { nombre = 'Mis turnos', generadoEn = new Date() } = {}) {
  const lineas = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Procesos2627//Organizador de turnos//ES',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escaparTexto(nombre)}`,
    'X-WR-TIMEZONE:Europe/Madrid',
    // Sugerencia para que el calendario vuelva a consultar la URL cada hora
    'REFRESH-INTERVAL;VALUE=DURATION:PT1H',
    'X-PUBLISHED-TTL:PT1H',
  ];
  for (const e of eventos) {
    lineas.push(
      'BEGIN:VEVENT',
      `UID:${e.uid}`,
      `DTSTAMP:${fechaIcs(generadoEn)}`,
      `DTSTART:${fechaIcs(e.inicio)}`,
      `DTEND:${fechaIcs(e.fin)}`,
      `SUMMARY:${escaparTexto(e.titulo)}`
    );
    if (e.descripcion) lineas.push(`DESCRIPTION:${escaparTexto(e.descripcion)}`);
    lineas.push('TRANSP:OPAQUE', 'END:VEVENT');
  }
  lineas.push('END:VCALENDAR');
  return `${lineas.map(plegarLinea).join('\r\n')}\r\n`;
}

// ---------------------------------------------------------------- Servicio

function crearServicioCalendario({
  repoUsuarios, repoTurnos, repoGrupos, log = () => {}, ahora = () => new Date(),
}) {
  async function obtenerActor(actorId) {
    const actor = actorId ? await repoUsuarios.buscarPorId(actorId) : null;
    if (!actor) throw new ErrorApp('NO_AUTENTICADO', 'Debes iniciar sesión', 401);
    return actor;
  }

  const estadoPublico = (u) => ({
    activo: Boolean(u.tokenCalendario),
    activadoEn: u.tokenCalendario && u.calendarioActivadoEn ? new Date(u.calendarioActivadoEn).toISOString() : null,
  });

  return {
    async estado(actorId) {
      return estadoPublico(await obtenerActor(actorId));
    },

    // Genera una URL nueva (y anula la anterior, si había). urlBase: origen público de la app.
    async generarEnlace(actorId, { urlBase }) {
      const actor = await obtenerActor(actorId);
      const token = crypto.randomBytes(32).toString('hex');
      const activadoEn = ahora();
      await repoUsuarios.actualizar(actor.id, { tokenCalendario: hashToken(token), calendarioActivadoEn: activadoEn });
      log('info', 'enlace de calendario generado', { actorId: actor.id });

      const url = `${String(urlBase || '').replace(/\/+$/, '')}${RUTA_FEED}/${token}.ics`;
      return {
        ...estadoPublico({ tokenCalendario: token, calendarioActivadoEn: activadoEn }),
        url,
        // webcal:// hace que el iPhone, el Mac o Outlook abran directamente "Suscribirse"
        webcal: url.replace(/^https?:\/\//, 'webcal://'),
      };
    },

    async desactivar(actorId) {
      const actor = await obtenerActor(actorId);
      await repoUsuarios.actualizar(actor.id, { tokenCalendario: null, calendarioActivadoEn: null });
      log('info', 'enlace de calendario desactivado', { actorId: actor.id });
      return estadoPublico({});
    },

    // Lo piden los servidores de Google o Apple, sin sesión: el token es la única credencial
    async feed(token) {
      const valido = typeof token === 'string' && /^[0-9a-f]{64}$/.test(token);
      const usuario = valido ? await repoUsuarios.buscarPorTokenCalendario(hashToken(token)) : null;
      if (!usuario) throw new ErrorApp('NO_ENCONTRADO', 'Este enlace de calendario no existe o ya no es válido', 404);

      const momento = ahora();
      const turnos = await repoTurnos.listarPorRango({
        desde: new Date(momento.getTime() - DIAS_ATRAS * MS_DIA),
        hasta: new Date(momento.getTime() + DIAS_ADELANTE * MS_DIA),
        empleadoId: usuario.id,
      });
      const nombres = new Map((await repoGrupos.listarGruposDeUsuario(usuario.id)).map((g) => [g.id, g.nombre]));
      const eventos = turnos.map((t) => ({
        uid: `${t.id}@procesos2627`, // estable: al editar un turno se actualiza el mismo evento, no se duplica
        inicio: t.inicio,
        fin: t.fin,
        titulo: nombres.has(t.grupoId) ? `Turno · ${nombres.get(t.grupoId)}` : 'Turno',
        descripcion: t.nota || null,
      }));
      return generarIcs(eventos, { generadoEn: momento });
    },
  };
}

module.exports = { crearServicioCalendario, generarIcs, escaparTexto, plegarLinea, fechaIcs, RUTA_FEED };
