const test = require('node:test');
const assert = require('node:assert/strict');
const { crearServicioUsuarios } = require('./logica');
const { crearRepoMemoria } = require('./datos');
const { crearRepoGruposMemoria } = require('./datos-grupos');
const { crearRepoTurnosMemoria } = require('./datos-turnos');
const { crearServicioGrupos } = require('./logica-grupos');
const { crearServicioTurnos } = require('./logica-turnos');
const {
  crearServicioCalendario, generarIcs, escaparTexto, plegarLinea, fechaIcs,
} = require('./logica-calendario');
const { crearApp } = require('./api');

// "Hoy" es el 1 de diciembre de 2026
const AHORA = new Date('2026-12-01T00:00:00Z');
const f = (mes, dia, hora) =>
  `2026-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}T${String(hora).padStart(2, '0')}:00:00Z`;
const URL_BASE = 'https://turnos.ejemplo.com';
const tokenDe = (url) => /\/feed\/([0-9a-f]{64})\.ics$/.exec(url)[1];

async function unir(grupos, encargado, grupo, persona) {
  const inv = await grupos.invitar(encargado.id, grupo.id, { email: persona.email });
  await grupos.aceptarInvitacion(persona.id, inv.id);
}

// "Cafetería Sol": encargado jefe, empleados ana y luis.
// Ana tiene un turno el día 2 (con nota) y otro el día 3; Luis, uno el día 2.
async function escenario() {
  const repoUsuarios = crearRepoMemoria();
  const usuarios = crearServicioUsuarios({ repo: repoUsuarios, rondasHash: 4 });
  const registrar = (n) => usuarios.registrar({ email: `${n}@test.com`, password: 'password123' });
  const jefe = await registrar('jefe');
  const ana = await registrar('ana');
  const luis = await registrar('luis');

  const repoGrupos = crearRepoGruposMemoria();
  const repoTurnos = crearRepoTurnosMemoria();
  const grupos = crearServicioGrupos({ repo: repoGrupos, repoUsuarios, repoTurnos });
  const turnos = crearServicioTurnos({ repo: repoTurnos, repoGrupos, repoUsuarios });
  const calendario = crearServicioCalendario({ repoUsuarios, repoTurnos, repoGrupos, ahora: () => AHORA });

  const g = await grupos.crearGrupo(jefe.id, { nombre: 'Cafetería Sol' });
  await unir(grupos, jefe, g, ana);
  await unir(grupos, jefe, g, luis);
  const crear = (empleado, inicio, fin, nota) =>
    turnos.crearTurno(jefe.id, g.id, { empleadoId: empleado.id, inicio, fin, nota });
  const t1 = await crear(ana, f(12, 2, 9), f(12, 2, 13), 'Abrir la persiana; traer llaves');
  const t2 = await crear(ana, f(12, 3, 14), f(12, 3, 20));
  await crear(luis, f(12, 2, 14), f(12, 2, 18));
  return { usuarios, repoUsuarios, grupos, turnos, calendario, jefe, ana, luis, g, t1, t2, crear };
}

// Saca los VEVENT de un .ics ya "desplegado" (sin plegado de líneas)
const desplegar = (ics) => ics.replace(/\r\n /g, '');
const eventos = (ics) => desplegar(ics).split('BEGIN:VEVENT').slice(1);

// ---------------------------------------------------------------- Formato iCalendar

test('ics: fechas en UTC y textos escapados según RFC 5545', () => {
  assert.equal(fechaIcs('2026-12-02T09:00:00.000Z'), '20261202T090000Z');
  assert.equal(fechaIcs(new Date('2026-12-02T10:30:00+01:00')), '20261202T093000Z');
  assert.equal(escaparTexto('a, b; c\\d\nsigue'), 'a\\, b\\; c\\\\d\\nsigue');
});

test('ics: pliega las líneas largas a 75 octetos sin partir tildes ni emojis', () => {
  const larga = `SUMMARY:${'ñ'.repeat(60)}🙂${'a'.repeat(40)}`;
  const plegada = plegarLinea(larga);
  for (const linea of plegada.split('\r\n')) assert.ok(Buffer.byteLength(linea, 'utf8') <= 75, linea);
  assert.equal(plegada.replace(/\r\n /g, ''), larga); // al desplegar se recupera tal cual
  assert.equal(plegarLinea('SUMMARY:corta'), 'SUMMARY:corta');
});

test('ics: genera un calendario válido con un VEVENT por turno', () => {
  const ics = generarIcs([
    { uid: 'a@x', inicio: f(12, 2, 9), fin: f(12, 2, 13), titulo: 'Turno · Bar', descripcion: 'Nota' },
    { uid: 'b@x', inicio: f(12, 3, 9), fin: f(12, 3, 13), titulo: 'Turno' },
  ], { generadoEn: AHORA });
  assert.ok(ics.startsWith('BEGIN:VCALENDAR\r\nVERSION:2.0\r\n'));
  assert.ok(ics.endsWith('END:VCALENDAR\r\n'));
  assert.ok(!/[^\r]\n/.test(ics), 'todas las líneas terminan en CRLF');
  const [a, b] = eventos(ics);
  assert.match(a, /UID:a@x\r\n/);
  assert.match(a, /DTSTART:20261202T090000Z\r\nDTEND:20261202T130000Z/);
  assert.match(a, /DESCRIPTION:Nota/);
  assert.doesNotMatch(b, /DESCRIPTION/);
  assert.equal(generarIcs([]).includes('BEGIN:VEVENT'), false); // sin turnos, calendario vacío pero válido
});

// ---------------------------------------------------------------- Servicio

test('al principio la sincronización está desactivada', async () => {
  const e = await escenario();
  assert.deepEqual(await e.calendario.estado(e.ana.id), { activo: false, activadoEn: null });
  await assert.rejects(() => e.calendario.estado(null), { codigo: 'NO_AUTENTICADO' });
});

test('generar el enlace devuelve la URL secreta (https y webcal) y solo guarda su hash', async () => {
  const e = await escenario();
  const r = await e.calendario.generarEnlace(e.ana.id, { urlBase: `${URL_BASE}/` });
  assert.equal(r.activo, true);
  assert.equal(r.activadoEn, AHORA.toISOString());
  assert.match(r.url, /^https:\/\/turnos\.ejemplo\.com\/api\/calendario\/feed\/[0-9a-f]{64}\.ics$/);
  assert.equal(r.webcal, r.url.replace('https://', 'webcal://'));

  const guardado = await e.repoUsuarios.buscarPorId(e.ana.id);
  assert.notEqual(guardado.tokenCalendario, tokenDe(r.url)); // en la BD no está el token en claro
  assert.deepEqual(await e.calendario.estado(e.ana.id), { activo: true, activadoEn: AHORA.toISOString() });
});

test('el feed tiene solo los turnos del usuario, con el nombre del grupo y la nota', async () => {
  const e = await escenario();
  const { url } = await e.calendario.generarEnlace(e.ana.id, { urlBase: URL_BASE });
  const ics = await e.calendario.feed(tokenDe(url));
  const lista = eventos(ics);
  assert.equal(lista.length, 2); // los dos de Ana; el de Luis no
  assert.match(lista[0], new RegExp(`UID:${e.t1.id}@procesos2627`));
  assert.match(lista[0], /SUMMARY:Turno · Cafetería Sol/);
  assert.match(lista[0], /DESCRIPTION:Abrir la persiana\\; traer llaves/);
  assert.match(lista[1], /DTSTART:20261203T140000Z\r\nDTEND:20261203T200000Z/);
});

test('los cambios de turno se reflejan en el feed con el mismo UID (el móvil actualiza, no duplica)', async () => {
  const e = await escenario();
  const { url } = await e.calendario.generarEnlace(e.ana.id, { urlBase: URL_BASE });
  await e.turnos.editarTurno(e.jefe.id, e.t1.id, { inicio: f(12, 2, 10), fin: f(12, 2, 15) });
  await e.turnos.eliminarTurno(e.jefe.id, e.t2.id);
  const lista = eventos(await e.calendario.feed(tokenDe(url)));
  assert.equal(lista.length, 1);
  assert.match(lista[0], new RegExp(`UID:${e.t1.id}@procesos2627`));
  assert.match(lista[0], /DTSTART:20261202T100000Z\r\nDTEND:20261202T150000Z/);
});

test('el feed abarca el último mes y los próximos seis, no todo el historial', async () => {
  const e = await escenario();
  await e.crear(e.ana, f(10, 1, 9), f(10, 1, 13));  // hace dos meses: fuera
  await e.crear(e.ana, f(11, 15, 9), f(11, 15, 13)); // hace dos semanas: dentro
  const { url } = await e.calendario.generarEnlace(e.ana.id, { urlBase: URL_BASE });
  const ics = await e.calendario.feed(tokenDe(url));
  assert.equal(eventos(ics).length, 3);
  assert.ok(!ics.includes('DTSTART:20261001'));
});

test('generar un enlace nuevo anula el anterior, y desactivar anula el actual (caso de error)', async () => {
  const e = await escenario();
  const viejo = tokenDe((await e.calendario.generarEnlace(e.ana.id, { urlBase: URL_BASE })).url);
  const nuevo = tokenDe((await e.calendario.generarEnlace(e.ana.id, { urlBase: URL_BASE })).url);
  assert.notEqual(viejo, nuevo);
  await assert.rejects(() => e.calendario.feed(viejo), { codigo: 'NO_ENCONTRADO' });
  assert.ok(await e.calendario.feed(nuevo));

  assert.deepEqual(await e.calendario.desactivar(e.ana.id), { activo: false, activadoEn: null });
  await assert.rejects(() => e.calendario.feed(nuevo), { codigo: 'NO_ENCONTRADO' });
});

test('un token inventado o con formato raro no da acceso (caso de error)', async () => {
  const e = await escenario();
  await e.calendario.generarEnlace(e.ana.id, { urlBase: URL_BASE });
  for (const malo of ['0'.repeat(64), 'abc', '', undefined, `${'a'.repeat(64)}' OR 1=1`]) {
    await assert.rejects(() => e.calendario.feed(malo), { codigo: 'NO_ENCONTRADO' }, String(malo));
  }
});

// ---------------------------------------------------------------- API

test('API: activar desde la sesión y suscribirse sin sesión con text/calendar', async (t) => {
  const e = await escenario();
  const app = crearApp({
    servicio: e.usuarios, turnos: e.turnos, calendario: e.calendario, urlBase: URL_BASE,
  });
  const servidor = app.listen(0);
  t.after(() => servidor.close());
  const base = `http://127.0.0.1:${servidor.address().port}`;

  // Sin sesión no se puede activar
  assert.equal((await fetch(`${base}/api/calendario`, { method: 'POST' })).status, 401);

  const login = await fetch(`${base}/api/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'ana@test.com', password: 'password123' }),
  });
  const cookie = login.headers.get('set-cookie').split(';')[0];
  const activar = await fetch(`${base}/api/calendario`, { method: 'POST', headers: { cookie } });
  assert.equal(activar.status, 201);
  const { url } = await activar.json();
  assert.ok(url.startsWith(`${URL_BASE}/api/calendario/feed/`));

  // El calendario del móvil pide la URL sin cookie
  const feed = await fetch(`${base}/api/calendario/feed/${tokenDe(url)}.ics`);
  assert.equal(feed.status, 200);
  assert.match(feed.headers.get('content-type'), /^text\/calendar; charset=utf-8/);
  assert.equal(eventos(await feed.text()).length, 2);

  assert.equal((await fetch(`${base}/api/calendario/feed/${'0'.repeat(64)}.ics`)).status, 404);

  const estado = await (await fetch(`${base}/api/calendario`, { headers: { cookie } })).json();
  assert.equal(estado.activo, true);
});
