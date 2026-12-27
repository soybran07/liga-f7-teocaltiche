import { db, nuevoToken, iniciar, insertar, actualizar, actualizarVarios, borrar, entrar, salir, exportarJSON, importarJSON, reiniciarDemo, guardarPrivado, tokenDe, sincronizar, usuarios, sesionRestante } from './db.js';
import { vigilarInactividad, revisarInactividad } from './inactividad.js';
import { vistaPerfil, vistaCredenciales, estadoPagos, suspensionActiva, folioTxt, es17 } from './credenciales.js';
import { vistaCedula, puedeJugar } from './cedula.js';
import { vistaReglamento, qrReglamento } from './reglamento.js';
import { unirGrupos, calendarizar, enfrentamientos, acomodarEnJornadas, equilibrarLocalia } from './roundrobin.js';
const claveP = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);
import { tablaPosiciones, tablaGoleo, tablaDisciplina, jornadaEnCurso, ganadorPenales, idaVuelta, etiquetaJornada, PTS_PENALES } from './stats.js';
import { NOMBRE_LIGA } from './config.js';
import { revisarJugador, fechaDeCurp } from './validar.js';
import { TIPOS_FLYER, armarFlyers, dibujarFlyer } from './flyers.js';
import { vistaRegistro, enlazarRegistro } from './registro.js';

const $app = document.getElementById('app');
const PREF = 'f7teo-pref-v1';
const pref = (() => { try { return JSON.parse(localStorage.getItem(PREF)) || {}; } catch { return {}; } })();
const st = {
  torneoId: pref.torneoId || null,
  tabPub: 'calendario',
  tabAdmin: 'resultados',
  jornadaAdmin: null,
  abierto: null,          // partido con detalles abiertos
  equipoAbierto: null,    // equipo con plantilla abierta
  jugadorEditando: null,  // jugador en edición
  pagosAbierto: null,     // jugador con pagos/suspensiones abiertos
  credTodos: false,       // credenciales: incluir sin registro pagado
  credHoja: false,        // credenciales de todos: cada equipo en hoja nueva
  cap: null,              // captura de resultado en curso
  pagosEquipo: null,      // equipo con pagos (fianza) abiertos
  vistaPrevia: null,      // partidos generados sin guardar
  usuarios: null,         // panel de control: { cargando, lista, yo, error }
  passDe: null,           // usuario al que se le cambia la contraseña
  linkDe: null,           // equipo con el panel del link de capitán abierto
  flyers: null,           // generador de flyers: { sel: [...], formato, creando, res: [{ nombre, url, blob }] }
};
const guardarPref = () => { try { localStorage.setItem(PREF, JSON.stringify({ torneoId: st.torneoId })); } catch { } };

// ---------- utilidades ----------
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
function fmtFecha(iso) {
  if (!iso) return 'Fecha por definir';
  const [y, m, d] = iso.split('-').map(Number);
  const f = new Date(y, m - 1, d);
  return `${DIAS[f.getDay()]} ${d} ${MESES[m - 1]}`;
}
function fmtHora(h) {
  if (!h) return '';
  const [H, M] = h.split(':').map(Number);
  const ap = H >= 12 ? 'pm' : 'am';
  return `${((H + 11) % 12) + 1}:${String(M || 0).padStart(2, '0')} ${ap}`;
}
// Marcador en HTML: "4 – 4" y debajo "pen. 5-4" si el empate se definió en penales.
function marcadorHTML(p) {
  return `${p.goles_local} – ${p.goles_visita}${ganadorPenales(p) ? `<small class="pen">pen. ${p.penales_local}-${p.penales_visita}</small>` : ''}`;
}
const chipIV = txt => txt ? `<span class="chip-iv ${txt.startsWith('Vuelta') || txt.startsWith('VUELTA') ? 'vuelta' : 'ida'}">${esc(txt)}</span>` : '';
// Títulos grandes "IDA" / "VUELTA": pinta cada jornada con render(j, lista) y antepone un título
// cada vez que cambia la etiqueta (con el rango de jornadas de ese tramo).
function conTitulosIV(entradas, iv, render) {
  const et = entradas.map(([j, l]) => etiquetaJornada(l, iv));
  let html = '';
  entradas.forEach(([j, l], i) => {
    if (i === 0 || et[i] !== et[i - 1]) {
      let k = i; while (k + 1 < entradas.length && et[k + 1] === et[i]) k++;
      const desde = entradas[i][0], hasta = entradas[k][0];
      const cls = et[i] === 'VUELTA' ? 'vuelta' : et[i] === 'IDA' ? 'ida' : 'mixta';
      html += `<div class="titulo-iv ${cls}"><span>${esc(et[i])}</span><small>${desde === hasta ? `Jornada ${desde}` : `Jornadas ${desde} a ${hasta}`}</small></div>`;
    }
    html += render(j, l);
  });
  return html;
}

// Penales: '' o número >= 0. Devuelve [pl, pv] o [null, null]; lanza error si no tiene sentido.
function leerPenales(gl, gv, a, b) {
  const pl = numONull(a), pv = numONull(b);
  if (gl == null || gv == null || gl !== gv) return [null, null];
  if (pl == null && pv == null) return [null, null];
  if (pl == null || pv == null) throw new Error('Escribe los penales de los dos equipos.');
  if (pl === pv) throw new Error('En penales no puede haber empate: revisa el resultado de la tanda.');
  return [pl, pv];
}

function toast(msg, error = false) {
  const t = document.getElementById('toast');
  t.textContent = msg; t.className = 'toast' + (error ? ' error' : ''); t.hidden = false;
  clearTimeout(toast._t); toast._t = setTimeout(() => { t.hidden = true; }, error ? 6000 : 2500);
}
async function seguro(fn) {
  try { await fn(); } catch (e) { console.error(e); toast(e.message || 'Ocurrió un error', true); }
  render();
}
// Fecha de partido razonable (evita años como 0202 al teclear).
const fechaPartidoOk = f => !f || (f >= '2024-01-01' && f <= '2099-12-31');
const hoyISO = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

// ---------- selectores de datos ----------
const D = () => db.data;
const ramaDe = t => (/femen/i.test(`${t.nombre} ${t.categoria || ''}`) ? 'femenil' : 'varonil');
const torneosDe = rama => D().torneos.filter(t => !rama || ramaDe(t) === rama);
// Torneo seleccionado, limitado a la rama (varonil/femenil) que se está viendo.
const torneo = (rama = st.rama) => {
  const ts = torneosDe(rama);
  return ts.find(t => t.id === st.torneoId) || ts[0] || null;
};
const equiposDe = tid => D().equipos.filter(e => e.torneo_id === tid).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
// Amistosos: se guardan como partidos de la "jornada 0". No cuentan para tabla, goleo, multas ni suspensiones.
const esAmistoso = p => Number(p.jornada) === 0;
const amistososDe = tid => D().partidos.filter(p => p.torneo_id === tid && esAmistoso(p))
  .sort((a, b) => String(a.fecha || '9').localeCompare(String(b.fecha || '9')) || String(a.hora || '').localeCompare(String(b.hora || '')));
const partidosDe = tid => D().partidos.filter(p => p.torneo_id === tid && !esAmistoso(p))
  .sort((a, b) => a.jornada - b.jornada || String(a.fecha || '9').localeCompare(String(b.fecha || '9')) || String(a.hora || '').localeCompare(String(b.hora || '')));
const jugadoresDe = eid => D().jugadores.filter(j => j.equipo_id === eid)
  .sort((a, b) => (a.numero ?? 999) - (b.numero ?? 999) || a.nombre.localeCompare(b.nombre, 'es'));
const mapa = arr => new Map(arr.map(x => [x.id, x]));
function eventosDeTorneo(tid) {
  const ids = new Set(D().partidos.filter(p => p.torneo_id === tid && !esAmistoso(p)).map(p => p.id));
  return D().eventos.filter(e => ids.has(e.partido_id));
}
const grupos = eqs => [...new Set(eqs.map(e => (e.grupo || '').trim()).filter(Boolean))].sort();

// ---------- render principal ----------
function ruta() {
  const h = location.hash;
  if (h.startsWith('#/admin')) return 'admin';
  if (h.startsWith('#/j/')) return 'perfil';
  if (h.startsWith('#/credenciales/')) return 'credenciales';
  if (h.startsWith('#/cedula/')) return 'cedula';
  if (h.startsWith('#/registro/')) return 'registro';
  if (h.startsWith('#/reglamento')) return 'reglamento';
  if (h.startsWith('#/la-liga')) return 'laliga';
  if (h.startsWith('#/varonil')) return 'varonil';
  if (h.startsWith('#/femenil')) return 'femenil';
  return 'inicio';
}

function render() {
  const r = ruta();
  st.rama = r === 'varonil' || r === 'femenil' ? r : null;
  const t = torneo();
  if (t) st.torneoId = t.id;
  document.body.dataset.tema = st.rama || (r === 'admin' ? 'admin' : 'inicio');
  delete document.body.dataset.alerta;
  const navR = r === 'reglamento' ? 'laliga' : r;
  document.querySelectorAll('[data-nav]').forEach(a => a.classList.toggle('activo', a.dataset.nav === navR));
  pintarSesion(r);
  const aviso = document.getElementById('aviso');
  if (db.modo === 'demo') {
    aviso.hidden = false;
    aviso.textContent = 'Modo demo: los datos se guardan solo en este navegador. Conecta Supabase (ver LEEME) para guardarlos en la nube y publicarlos.';
  } else aviso.hidden = true;
  if (r === 'reglamento') { $app.innerHTML = vistaReglamento(); return; }
  if (r === 'laliga') { $app.innerHTML = vistaLaLiga(); return; }
  if (r === 'registro') { $app.innerHTML = vistaRegistro(decodeURIComponent(location.hash.slice('#/registro/'.length))); return; }
  if (r === 'perfil') { $app.innerHTML = vistaPerfil(decodeURIComponent(location.hash.slice(4))); return; }
  if (r === 'cedula') { $app.innerHTML = esStaff() ? vistaCedula(location.hash.slice('#/cedula/'.length)) : vistaAdmin(); return; }
  if (r === 'credenciales') {
    $app.innerHTML = esStaff() ? vistaCredenciales(location.hash.slice('#/credenciales/'.length), st.credTodos, st.credHoja) : vistaAdmin();
    return;
  }
  $app.innerHTML = r === 'admin' ? vistaAdmin() : r === 'inicio' ? vistaInicio() : vistaPublica();
}

function selectorTorneo(rama = st.rama) {
  const ts = torneosDe(rama);
  if (ts.length < 2) return '';
  return `<select data-cambio="torneo" style="max-width:320px">${ts.map(t =>
    `<option value="${t.id}" ${t.id === st.torneoId ? 'selected' : ''}>${esc(t.nombre)}</option>`).join('')}</select>`;
}

function tabs(lista, actual, clave) {
  return `<div class="tabs">${lista.map(([id, txt]) =>
    `<button data-act="tab" data-clave="${clave}" data-id="${id}" class="${id === actual ? 'activo' : ''}">${txt}</button>`).join('')}</div>`;
}

// ================= VISTA PÚBLICA =================
const LIGAS = {
  varonil: { nombre: 'Liga Juvenil Varonil', logo: 'img/logo-varonil.png' },
  femenil: { nombre: 'Liga Juvenil Femenil', logo: 'img/logo-femenil.png' },
};

function cifrasDe(rama) {
  const ts = new Set(torneosDe(rama).filter(t => t.activo !== false).map(t => t.id));
  const eqs = D().equipos.filter(e => ts.has(e.torneo_id));
  const eqIds = new Set(eqs.map(e => e.id));
  const ps = D().partidos.filter(p => ts.has(p.torneo_id) && !esAmistoso(p));
  const psIds = new Set(ps.map(p => p.id));
  return {
    equipos: eqs.length,
    jugadores: D().jugadores.filter(j => eqIds.has(j.equipo_id) && j.activo !== false).length,
    jugados: ps.filter(p => p.estado === 'jugado').length,
    goles: D().eventos.filter(e => e.tipo === 'gol' && psIds.has(e.partido_id)).length,
  };
}


// Regreso de la liga después del descanso de fin de año (acordado con los equipos). Se muestra hasta ese día.
const REGRESO_LIGA = '2027-01-04';
const avisoRegreso = () => hoyISO() < REGRESO_LIGA
  ? `<div class="card aviso-regreso"><span class="ar-ic">📢</span><div><b>La liga se retoma el lunes 4 de enero de 2027</b><span>Descanso de fin de año. Acuerdo con todos los equipos.</span></div></div>` : '';

// Torneo vigente de cada liga para el feed de la portada.
const torneoPortada = rama => { const ts = torneosDe(rama); return ts.find(t => t.activo !== false) || ts[0] || null; };

// Líderes de goleo (top 5) de una liga.
function goleoPortada(rama) {
  const t = torneoPortada(rama);
  const filas = t ? tablaGoleo(eventosDeTorneo(t.id), mapa(D().jugadores), mapa(equiposDe(t.id))).slice(0, 5) : [];
  const L = LIGAS[rama];
  const cuerpo = filas.length ? `<ol class="feed-lista">${filas.map((f, i) => `<li class="${i === 0 ? 'lider' : ''}">
      <span class="feed-n">${i === 0 ? '👑' : i + 1}</span>
      <span class="feed-nom"><b>${esc(f.jugador.nombre)}</b><small>${esc(f.equipo?.nombre || '')}</small></span>
      <span class="feed-val">${f.goles}<small>${f.goles === 1 ? 'gol' : 'goles'}</small></span></li>`).join('')}</ol>`
    : `<p class="feed-vacio">Todavía no hay goles registrados.</p>`;
  return `<div class="feed-col feed-${rama}"><h3><img src="${L.logo}" alt="" width="28" height="28">${rama === 'varonil' ? 'Varonil' : 'Femenil'}</h3>${cuerpo}</div>`;
}

// Porterías menos vencidas (top 3): menos goles recibidos por partido y vallas invictas.
function porterosPortada(rama) {
  const t = torneoPortada(rama), L = LIGAS[rama];
  let filas = [];
  if (t) {
    const ps = partidosDe(t.id).filter(p => p.estado === 'jugado' && p.goles_local != null && p.goles_visita != null);
    const inv = new Map();
    ps.forEach(p => {
      if (Number(p.goles_visita) === 0) inv.set(p.local_id, (inv.get(p.local_id) || 0) + 1);
      if (Number(p.goles_local) === 0) inv.set(p.visita_id, (inv.get(p.visita_id) || 0) + 1);
    });
    filas = tablaPosiciones(t, equiposDe(t.id), ps).filter(f => f.pj)
      .map(f => ({ ...f, prom: f.gc / f.pj, inv: inv.get(f.equipo.id) || 0 }))
      .sort((a, b) => a.prom - b.prom || b.inv - a.inv || a.gc - b.gc).slice(0, 3);
  }
  const n1 = v => (Math.round(v * 10) / 10).toLocaleString('es-MX');
  const cuerpo = filas.length ? `<ol class="feed-lista">${filas.map((f, i) => `<li class="${i === 0 ? 'lider' : ''}">
      <span class="feed-n">${i === 0 ? '🧤' : i + 1}</span>
      <span class="feed-nom"><b>${esc(f.equipo.nombre)}</b><small>${f.gc} goles recibidos en ${f.pj} ${f.pj === 1 ? 'partido' : 'partidos'}${f.inv ? ` · ${f.inv} sin recibir gol` : ''}</small></span>
      <span class="feed-val">${n1(f.prom)}<small>por partido</small></span></li>`).join('')}</ol>`
    : `<p class="feed-vacio">Aparece cuando se juegue el primer partido.</p>`;
  return `<div class="feed-col feed-${rama}"><h3><img src="${L.logo}" alt="" width="28" height="28">${rama === 'varonil' ? 'Varonil' : 'Femenil'}</h3>${cuerpo}</div>`;
}

// Próximos juegos (hasta 6) de una liga, incluidos amistosos.
function proximosPortada(rama) {
  const L = LIGAS[rama], hoy = hoyISO();
  const ids = new Set(torneosDe(rama).filter(t => t.activo !== false).map(t => t.id));
  const eq = mapa(D().equipos);
  const ps = D().partidos.filter(p => ids.has(p.torneo_id) && p.estado === 'programado' && (!p.fecha || String(p.fecha) >= hoy))
    .sort((a, b) => String(a.fecha || '9').localeCompare(String(b.fecha || '9')) || String(a.hora || '').localeCompare(String(b.hora || '')))
    .slice(0, 6);
  const cuerpo = ps.length ? `<ul class="feed-juegos">${ps.map(p => `<li>
      <span class="fj-cuando">${p.fecha === hoy ? '<b class="fj-hoy">HOY</b>' : esc(fmtFecha(p.fecha))}<small>${esc(fmtHora(p.hora))}${esAmistoso(p) ? ' · Amistoso' : ` · J${p.jornada}`}</small></span>
      <span class="fj-eq">${esc(eq.get(p.local_id)?.nombre || '¿?')}</span><span class="fj-vs">vs</span><span class="fj-eq">${esc(eq.get(p.visita_id)?.nombre || '¿?')}</span></li>`).join('')}</ul>`
    : `<p class="feed-vacio">Sin juegos programados por ahora.</p>`;
  return `<div class="feed-col feed-${rama}"><h3><img src="${L.logo}" alt="" width="28" height="28">${rama === 'varonil' ? 'Varonil' : 'Femenil'}</h3>${cuerpo}
    <a class="feed-mas" href="#/${rama}">Ver calendario completo →</a></div>`;
}

function vistaInicio() {
  const tarjetaLiga = rama => {
    const L = LIGAS[rama], c = cifrasDe(rama), hay = torneosDe(rama).length > 0;
    return `<a class="liga-card liga-${rama}" href="#/${rama}">
      <img src="${L.logo}" alt="Logo ${L.nombre}" width="220" height="220">
      <h2>${L.nombre}</h2>
      ${hay ? `<div class="cifras"><div><b>${c.equipos}</b><span>equipos</span></div><div><b>${c.jugadores}</b><span>jugadores</span></div>
        <div><b>${c.jugados}</b><span>partidos</span></div><div><b>${c.goles}</b><span>goles</span></div></div>`
        : `<p class="muted">Muy pronto: inscripciones y calendario.</p>`}
      <span class="liga-btn">Ver estadísticas →</span></a>`;
  };
  return `<section class="hero">
      <p class="hero-pre">Dirección de Ligas Juveniles · Teocaltiche, Jalisco</p>
      <h1>Bienvenido a la <span class="hero-f7">Liga Fútbol&nbsp;7</span></h1>
      <p class="hero-sub">Las ligas juveniles municipales de fútbol rápido de Teocaltiche. Aquí encuentras el calendario, los resultados, la tabla de posiciones y el goleo de cada liga, siempre al día.</p>
    </section>
    ${avisoRegreso()}
    <section class="ligas">${tarjetaLiga('varonil')}${tarjetaLiga('femenil')}</section>
    <section class="card feed">
      <h2 class="feed-tit"><span>⚽</span> Líderes de goleo</h2>
      <div class="feed-dos">${goleoPortada('varonil')}${goleoPortada('femenil')}</div>
    </section>
    <section class="card feed">
      <h2 class="feed-tit"><span>🧤</span> Mejores porteros</h2>
      <p class="feed-sub">Las porterías menos vencidas de cada liga: menos goles recibidos por partido.</p>
      <div class="feed-dos">${porterosPortada('varonil')}${porterosPortada('femenil')}</div>
    </section>
    <section class="card feed">
      <h2 class="feed-tit"><span>🗓️</span> Próximos juegos</h2>
      <div class="feed-dos">${proximosPortada('varonil')}${proximosPortada('femenil')}</div>
    </section>
    <section class="flyer-cancha">
      <div class="fc-velo">
        <p class="fc-pre">La cancha es de todos</p>
        <h2>Cuida la integridad<br>de tu cancha</h2>
        <p class="fc-grande">¡Mantenla limpia!</p>
        <ul class="fc-tips"><li>🗑️ Tira la basura en su lugar</li><li>🥤 Llévate tus botellas</li><li>🤝 Respeta las instalaciones</li></ul>
        <div class="fc-logos"><img src="img/logo-varonil.png" alt="" width="56" height="56"><img src="img/logo-femenil.png" alt="" width="56" height="56"></div>
      </div>
    </section>`;
}

// Pestaña "La liga": qué es, sede, días, requisitos y reglamento.
function vistaLaLiga() {
  return `<section class="hero hero-chico">
      <p class="hero-pre">Dirección de Ligas Juveniles · Teocaltiche, Jalisco</p>
      <h1>La <span class="hero-f7">Liga</span></h1>
    </section>
    <section class="card info">
      <h2>¿Qué es la Liga F7?</h2>
      <p>La Liga Juvenil de Fútbol 7 es un espacio deportivo comunitario de Teocaltiche para adolescentes y jóvenes de <b>11 a 17 años</b>. Nació para promover la convivencia sana, la actividad física y el juego limpio, y para alejar a los jóvenes de las adicciones y la violencia.</p>
      <p>La temporada 2026–2027 es la primera tras el re-empastado de la cancha, con dos ligas: la <b class="t-varonil">varonil</b> y la <b class="t-femenil">femenil</b>.</p>
      <div class="datos">
        <div><span class="ico">📍</span><b>Sede</b><span>Cancha de Fútbol 7 Lomas<br>Loma Bonita 728, Teocaltiche</span></div>
        <div><span class="ico">🗓️</span><b>Días de juego</b><span>Lunes y martes<br>7:00 a 10:00 pm</span></div>
        <div><span class="ico">⏱️</span><b>Partidos</b><span>Dos tiempos de 25 minutos<br>7 por lado (6 + portero)</span></div>
        <div><span class="ico">🛡️</span><b>Requisitos</b><span>Espinilleras desde el primer partido<br>Uniforme desde la jornada 5</span></div>
      </div>
    </section>
    <section class="card reg-promo">
      <div class="reg-promo-qr">${qrReglamento()}</div>
      <div><h2>Reglamento oficial de la liga</h2>
        <p>Reglas de juego, tarjetas, puntuación, liguilla, cuotas y la tabla completa de sanciones. Escanea el QR o ábrelo aquí.</p>
        <a class="btn" href="#/reglamento">📖 Leer el reglamento</a></div>
    </section>`;
}

function vistaPublica() {
  const t = torneo();
  const L = LIGAS[st.rama];
  if (!t) return `<div class="card vacio proximamente"><img src="${L.logo}" alt="" width="160" height="160"><h1>${L.nombre}</h1>
    <p>Muy pronto publicaremos aquí el calendario, la tabla y el goleo de esta liga.</p><a class="btn" href="#/">Volver al inicio</a></div>`;
  const cab = `<div class="liga-cab"><img src="${L.logo}" alt="" width="72" height="72"><div style="flex:1;min-width:200px"><div class="hero-pre">${L.nombre}</div><h1>${esc(t.nombre)}</h1>
    <div class="muted">${[t.categoria, t.temporada, t.sede].filter(Boolean).map(esc).join(' · ')}</div></div>${selectorTorneo()}</div>`;
  const pestañas = tabs([['calendario', 'Calendario'], ['tabla', 'Tabla'], ['goleo', 'Goleo'], ['disciplina', 'Disciplina'], ['equipos', 'Equipos']], st.tabPub, 'tabPub');
  const cuerpo = { calendario: pubCalendario, tabla: pubTabla, goleo: pubGoleo, disciplina: pubDisciplina, equipos: pubEquipos }[st.tabPub](t);
  return cab + avisoRegreso() + pestañas + cuerpo;
}

function filaPartido(p, eq) {
  const L = eq.get(p.local_id), V = eq.get(p.visita_id);
  const jugado = p.estado === 'jugado' && p.goles_local != null;
  const marc = jugado ? `<div class="marcador">${marcadorHTML(p)}</div>`
    : `<div class="marcador pend">${p.estado === 'suspendido' ? 'Susp.' : (fmtHora(p.hora) || 'vs')}</div>`;
  const meta = [fmtFecha(p.fecha), jugado ? fmtHora(p.hora) : '', p.cancha].filter(Boolean).map(esc).join(' · ');
  return `<div class="partido"><div class="loc">${esc(L?.nombre || '¿?')}</div>${marc}<div class="vis">${esc(V?.nombre || '¿?')}</div>
    <div class="meta">${meta}${p.notas ? ' · ' + esc(p.notas) : ''}</div></div>`;
}

function pubCalendario(t) {
  const ps = partidosDe(t.id).filter(p => p.estado !== 'borrador');
  const hoy = hoyISO();
  const ams = amistososDe(t.id).filter(p => p.estado !== 'borrador' && (!p.fecha || p.fecha >= hoy || p.estado === 'jugado'));
  const cardAms = ams.length ? `<div class="card"><h3 style="margin:0 0 4px">Amistosos</h3>
    <p class="muted" style="margin:0;font-size:13px">No cuentan para la tabla.</p>${ams.map(p => filaPartido(p, mapa(D().equipos))).join('')}</div>` : '';
  if (!ps.length) return cardAms + `<div class="card vacio">Aún no hay jornadas programadas.</div>`;
  const eq = mapa(equiposDe(t.id));
  const iv = idaVuelta(ps);
  const porJ = new Map();
  ps.forEach(p => { if (!porJ.has(p.jornada)) porJ.set(p.jornada, []); porJ.get(p.jornada).push(p); });
  return conTitulosIV([...porJ.entries()], iv, (j, lista) => {
    const juegan = new Set(lista.flatMap(p => [p.local_id, p.visita_id]));
    const descansan = [...eq.values()].filter(e => !juegan.has(e.id)).map(e => e.nombre);
    return `<div class="card"><div class="fila entre"><h3 style="margin:0">Jornada ${j} ${chipIV(etiquetaJornada(lista, iv))}</h3>
      ${descansan.length ? `<span class="muted" style="font-size:13px">Descansa: ${descansan.map(esc).join(', ')}</span>` : ''}</div>
      ${lista.map(p => filaPartido(p, eq)).join('')}</div>`;
  }) + cardAms;
}

function tablaHTML(filas) {
  return `<div class="tabla-wrap"><table><thead><tr><th>#</th><th class="izq">Equipo</th><th>PJ</th><th>G</th><th>E</th><th>P</th><th>GF</th><th>GC</th><th>DIF</th><th>PTS</th><th>Últimos</th></tr></thead><tbody>
  ${filas.map((f, i) => `<tr><td>${i + 1}</td><td class="izq">${esc(f.equipo.nombre)}</td><td>${f.pj}</td><td>${f.g}</td><td>${f.e}</td><td>${f.p}</td>
  <td>${f.gf}</td><td>${f.gc}</td><td>${f.dif > 0 ? '+' : ''}${f.dif}</td><td class="pts">${f.pts}</td>
  <td class="forma">${f.forma.map(x => `<span class="${x}">${x}</span>`).join('')}</td></tr>`).join('')}
  </tbody></table></div>`;
}

function pubTabla(t) {
  const eqs = equiposDe(t.id);
  if (!eqs.length) return `<div class="card vacio">Aún no hay equipos.</div>`;
  const ps = partidosDe(t.id);
  const gs = grupos(eqs);
  const pie = `<p class="muted" style="font-size:13px">Victoria ${t.pts_victoria} pts · Empate: se define en penales, el ganador se lleva ${PTS_PENALES.ganador} pts y el perdedor ${PTS_PENALES.perdedor} pt (los goles de penal no cuentan en GF, GC ni goleo). En "Últimos": GP = ganó en penales, PP = perdió en penales. Desempate: diferencia de goles, goles a favor.</p>`;
  if (!gs.length) return `<div class="card">${tablaHTML(tablaPosiciones(t, eqs, ps))}</div>${pie}`;
  return gs.map(g => {
    const de = eqs.filter(e => (e.grupo || '').trim() === g);
    const ids = new Set(de.map(e => e.id));
    return `<div class="card"><h3 style="margin-top:0">Grupo ${esc(g)}</h3>${tablaHTML(tablaPosiciones(t, de, ps.filter(p => ids.has(p.local_id) && ids.has(p.visita_id))))}</div>`;
  }).join('') + pie;
}

function pubGoleo(t) {
  const eqs = equiposDe(t.id);
  const filas = tablaGoleo(eventosDeTorneo(t.id), mapa(D().jugadores), mapa(eqs));
  if (!filas.length) return `<div class="card vacio">Todavía no hay goles registrados.</div>`;
  return `<div class="card tabla-wrap"><table><thead><tr><th>#</th><th class="izq">Jugador</th><th class="izq">Equipo</th><th>Goles</th></tr></thead><tbody>
  ${filas.map((f, i) => `<tr><td>${i + 1}</td><td class="izq">${esc(f.jugador.nombre)}</td><td class="izq">${esc(f.equipo?.nombre)}</td><td class="pts">${f.goles}</td></tr>`).join('')}
  </tbody></table></div>`;
}

function pubDisciplina(t) {
  const eqs = equiposDe(t.id);
  const filas = tablaDisciplina(t, eventosDeTorneo(t.id), mapa(D().jugadores), mapa(eqs));
  if (!filas.length) return `<div class="card vacio">Sin tarjetas registradas.</div>`;
  return `<div class="card tabla-wrap"><table><thead><tr><th class="izq">Jugador</th><th class="izq">Equipo</th>
    <th><span class="tarjeta amarilla"></span>Amarillas</th><th><span class="tarjeta roja"></span>Rojas</th><th><span class="tarjeta azul"></span>Azules</th><th>Multas</th></tr></thead><tbody>
  ${filas.map(f => `<tr><td class="izq">${esc(f.jugador.nombre)}</td><td class="izq">${esc(f.equipo?.nombre)}</td><td>${f.amarilla}</td><td>${f.roja}</td><td>${f.azul}</td><td>$${f.multa}</td></tr>`).join('')}
  </tbody></table></div><p class="muted" style="font-size:13px">Multas: amarilla $${t.multa_amarilla} · roja $${t.multa_roja} · azul $${t.multa_azul}.</p>`;
}

// Estadísticas generales por equipo (sin nombres de jugadores).
function pubEquipos(t) {
  const eqs = equiposDe(t.id);
  if (!eqs.length) return `<div class="card vacio">Aún no hay equipos.</div>`;
  const ps = partidosDe(t.id).filter(p => p.estado !== 'borrador');
  const tabla = tablaPosiciones(t, eqs, ps);
  const ids = new Set(eqs.map(e => e.id));
  const tj = new Map(eqs.map(e => [e.id, { amarilla: 0, roja: 0, azul: 0 }]));
  D().eventos.forEach(ev => { if (ev.tipo !== 'gol' && ids.has(ev.equipo_id)) tj.get(ev.equipo_id)[ev.tipo]++; });
  const filas = tabla.map((f, i) => ({ ...f, lugar: i + 1, tj: tj.get(f.equipo.id),
    prom: f.pj ? f.gf / f.pj : 0, promC: f.pj ? f.gc / f.pj : 0,
    puntosFP: (() => { const x = tj.get(f.equipo.id); return x.amarilla + x.roja * 3 + x.azul; })() }));
  const jugaron = filas.filter(f => f.pj);
  if (!jugaron.length) return `<div class="card vacio">Las estadísticas aparecen cuando se juegue el primer partido.</div>`;
  const mejor = (arr, fn, dir = -1) => [...arr].sort((a, b) => dir * (fn(a) - fn(b)) || a.lugar - b.lugar)[0];
  const n1 = v => (Math.round(v * 10) / 10).toLocaleString('es-MX');
  const dest = [
    ['⚽', 'Mejor ofensiva', mejor(jugaron, f => f.gf), f => `${f.gf} goles a favor`],
    ['🛡️', 'Mejor defensa', mejor(jugaron, f => f.gc, 1), f => `${f.gc} goles en contra`],
    ['📈', 'Más goles por partido', mejor(jugaron, f => f.prom), f => `${n1(f.prom)} por partido`],
    ['🤝', 'Juego limpio', mejor(jugaron, f => f.puntosFP, 1), f => `${f.tj.amarilla + f.tj.roja + f.tj.azul} tarjetas`],
  ];
  const destacados = `<div class="grid est-dest">${dest.map(([ic, txt, f, det]) => `<div class="card est-card"><div class="est-ic">${ic}</div>
    <div class="muted" style="font-size:13px">${txt}</div><div class="est-eq">${esc(f.equipo.nombre)}</div><div class="muted" style="font-size:13px">${det(f)}</div></div>`).join('')}</div>`;
  const ofe = [...jugaron].sort((a, b) => b.gf - a.gf || a.lugar - b.lugar);
  const def = [...jugaron].sort((a, b) => a.gc - b.gc || a.lugar - b.lugar);
  const rank = (titulo, arr, col, val) => `<div class="card"><h3 style="margin-top:0">${titulo}</h3><table><thead><tr><th>#</th><th class="izq">Equipo</th><th>PJ</th><th>${col}</th><th>Prom.</th></tr></thead><tbody>
    ${arr.map((f, i) => `<tr><td>${i + 1}</td><td class="izq">${esc(f.equipo.nombre)}</td><td>${f.pj}</td><td><b>${val(f)}</b></td><td>${n1(col === 'GF' ? f.prom : f.promC)}</td></tr>`).join('')}</tbody></table></div>`;
  const general = `<div class="card"><h3 style="margin-top:0">Estadísticas generales</h3><div class="tabla-wrap"><table><thead><tr><th>#</th><th class="izq">Equipo</th><th>PJ</th><th>G</th><th>E</th><th>P</th><th>GF</th><th>GC</th><th>Dif</th>
    <th><span class="tarjeta amarilla"></span></th><th><span class="tarjeta roja"></span></th><th><span class="tarjeta azul"></span></th><th>% victorias</th></tr></thead><tbody>
    ${filas.map(f => `<tr><td>${f.lugar}</td><td class="izq">${esc(f.equipo.nombre)}</td><td>${f.pj}</td><td>${f.g}</td><td>${f.e}</td><td>${f.p}</td><td>${f.gf}</td><td>${f.gc}</td><td>${f.dif > 0 ? '+' : ''}${f.dif}</td>
      <td>${f.tj.amarilla}</td><td>${f.tj.roja}</td><td>${f.tj.azul}</td><td>${f.pj ? Math.round(f.g / f.pj * 100) + '%' : '—'}</td></tr>`).join('')}</tbody></table></div></div>`;
  return destacados + `<div class="cap-dos est-dos">${rank('Mejor ataque', ofe, 'GF', f => f.gf)}${rank('Mejor defensa', def, 'GC', f => f.gc)}</div>` + general;
}

// ================= VISTA ADMIN =================
const esStaff = () => db.esAdmin && db.rol !== 'capitan';
const esPresidente = () => db.rol === 'admin';

function vistaAdmin() {
  if (db.modo === 'supabase' && !db.esAdmin) {
    return `<div class="card" style="max-width:380px;margin:20px auto"><h1>Entrar como administrador</h1>
      ${db.cerradaPorInactividad ? '<p class="aviso-rojo">Tu sesión se cerró por seguridad después de 30 minutos sin uso. Vuelve a entrar para continuar.</p>' : ''}
      <form data-form="login"><div class="campo"><label>Correo</label><input name="email" type="email" required autocomplete="username"></div>
      <div class="campo"><label>Contraseña</label><input name="password" type="password" required autocomplete="current-password"></div>
      <button class="btn" type="submit">Entrar</button></form></div>`;
  }
  if (db.rol === 'capitan') {
    const e = D().equipos.find(x => x.id === db.equipoId);
    const tc = e && D().torneos.find(x => x.id === e.torneo_id);
    if (!['miequipo', 'adeudos'].includes(st.tabAdmin)) st.tabAdmin = 'miequipo';
    const pest = tc ? tabs([['miequipo', 'Mi equipo'], ['adeudos', 'Adeudos de la liga']], st.tabAdmin, 'tabAdmin') : '';
    return st.tabAdmin === 'adeudos' && tc ? `<div class="fila entre"><h1>Adeudos de la liga <span class="badge">Capitán</span></h1></div>${pest}${admAdeudos(tc)}`
      : vistaCapitan(pest);
  }
  const t = torneo();
  const ramaA = t ? ramaDe(t) : 'varonil';
  document.body.dataset.tema = t ? ramaA : 'admin';
  const ROLES = { admin: 'Administrador', finanzas: 'Finanzas', captura: 'Captura de resultados' };
  const hayFem = torneosDe('femenil').length, hayVar = torneosDe('varonil').length;
  const pildora = (r, txt, hay) => hay ? `<button class="liga-pill ${r}${ramaA === r ? ' activo' : ''}" data-act="rama-admin" data-id="${r}">${txt}</button>`
    : (db.rol === 'admin' ? `<button class="liga-pill ${r} nueva" data-act="crear-liga" data-id="${r}">＋ Crear ${txt}</button>` : '');
  const ligas = `<div class="ligas-admin">${pildora('varonil', 'Liga Juvenil Varonil', hayVar)}${pildora('femenil', 'Liga Juvenil Femenil', hayFem)}</div>`;
  const cab = ligas + `<div class="fila entre"><h1>Administrar${t ? ': ' + esc(t.nombre) : ''} <span class="badge">${ROLES[db.rol] || ''}</span></h1><div class="fila">${selectorTorneo(ramaA)}
</div></div>`;
  const porRol = {
    admin: t ? [['resultados', 'Capturar juegos'], ['equipos', 'Equipos y jugadores'], ['adeudos', 'Adeudos'], ['generar', 'Generar jornadas'], ['torneos', 'Torneos'], ['usuarios', 'Panel de control'], ['respaldo', 'Respaldo']]
      : [['torneos', 'Torneos'], ['usuarios', 'Panel de control'], ['respaldo', 'Respaldo']],
    captura: t ? [['resultados', 'Capturar juegos'], ['adeudos', 'Adeudos']] : [],
    finanzas: t ? [['equipos', 'Equipos y jugadores'], ['adeudos', 'Adeudos']] : [],
  };
  const lista = porRol[db.rol] || [];
  if (!lista.length) return cab + `<div class="card vacio">Todavía no hay torneos.</div>`;
  if (!lista.some(([id]) => id === st.tabAdmin)) st.tabAdmin = lista[0][0];
  const cuerpo = { resultados: admResultados, equipos: admEquipos, generar: admGenerar, torneos: admTorneos, usuarios: admUsuarios, adeudos: admAdeudos, respaldo: admRespaldo }[st.tabAdmin](t);
  const avisoRoles = db.faltaRoles && db.rol === 'admin' ? `<div class="card" style="border-color:#f5c518"><b>Falta un paso en Supabase:</b> para los usuarios de finanzas y captura, y las jornadas en borrador, corre <code>supabase/migracion-003-roles-borrador.sql</code>.</div>` : '';
  const aviso010 = db.falta010 && db.rol === 'admin' ? `<div class="card" style="border-color:#f5c518"><b>Falta un paso en Supabase:</b> para capturar los penales de los empates corre <code>supabase/migracion-010-penales.sql</code> en Supabase &gt; SQL Editor.</div>` : '';
  const aviso = aviso010 + avisoRoles + (db.faltaMigracion ? `<div class="card" style="border-color:#f5c518"><b>Falta un paso en Supabase:</b> para usar credenciales, pagos y suspensiones corre una vez el archivo <code>supabase/migracion-002-credenciales.sql</code> en Supabase &gt; SQL Editor.</div>` : '');
  return cab + aviso + tabs(lista, st.tabAdmin, 'tabAdmin') + cuerpo;
}

// ----- Torneos -----
function formTorneo(t = {}) {
  const v = k => esc(t[k] ?? '');
  return `<form data-form="torneo" data-id="${t.id || ''}"><div class="form-grid">
    <div class="campo" style="grid-column:1/-1"><label>Nombre del torneo (si dice "Femenil", sale en la pestaña Fútbol femenil; si no, en Fútbol varonil)</label><input name="nombre" required value="${v('nombre')}" placeholder="Ej. Liga Juvenil Femenil – Apertura 2026"></div>
    <div class="campo"><label>Categoría</label><input name="categoria" value="${v('categoria')}" placeholder="Juvenil, Libre, Veteranos…"></div>
    <div class="campo"><label>Temporada</label><input name="temporada" value="${v('temporada')}" placeholder="2026-2027"></div>
    <div class="campo"><label>Sede</label><input name="sede" value="${v('sede')}" placeholder="Cancha F7 Lomas"></div>
    <div class="campo"><label>Puntos por victoria</label><input name="pts_victoria" type="number" min="0" value="${t.pts_victoria ?? 3}"></div>
    <div class="campo"><label>Puntos por empate</label><input name="pts_empate" type="number" min="0" value="${t.pts_empate ?? 1}"></div>
    <div class="campo"><label>Multa amarilla ($)</label><input name="multa_amarilla" type="number" min="0" value="${t.multa_amarilla ?? 30}"></div>
    <div class="campo"><label>Multa roja ($)</label><input name="multa_roja" type="number" min="0" value="${t.multa_roja ?? 50}"></div>
    <div class="campo"><label>Multa azul ($)</label><input name="multa_azul" type="number" min="0" value="${t.multa_azul ?? 10}"></div>
    <div class="campo"><label>Registro por jugador ($)</label><input name="cuota_registro" type="number" min="0" value="${t.cuota_registro ?? 50}"></div>
  </div><div class="fila"><button class="btn" type="submit">${t.id ? 'Guardar cambios' : 'Crear torneo'}</button><button class="btn sec" type="button" data-act="cancelar-form">Cancelar</button></div></form>`;
}

function admTorneos(t) {
  const lista = D().torneos.map(x => `<div class="fila entre" style="padding:6px 0;border-bottom:1px solid var(--borde)">
    <div><strong>${esc(x.nombre)}</strong> <span class="muted">${esc(x.categoria || '')}</span> ${x.id === st.torneoId ? '<span class="badge">seleccionado</span>' : ''}</div>
    <div class="fila">${x.id !== st.torneoId ? `<button class="btn sec chico" data-act="elegir-torneo" data-id="${x.id}">Seleccionar</button>` : ''}
    <button class="btn peligro chico" data-act="borrar-torneo" data-id="${x.id}">Borrar</button></div></div>`).join('');
  return `${t ? `<div class="card"><h2 style="margin-top:0">Editar torneo seleccionado</h2>${formTorneo(t)}</div>` : ''}
    <div class="card"><h2 style="margin-top:0">Torneos</h2>${lista || '<p class="muted">Sin torneos.</p>'}</div>
    <div class="card"><h2 style="margin-top:0">Nuevo torneo</h2>${formTorneo()}</div>`;
}

// ----- Equipos y jugadores -----
function admEquipos(t) {
  const eqs = equiposDe(t.id);
  const priv = mapa(D().jugadores_privado);
  const tarjetas = eqs.map(e => {
    const abierto = st.equipoAbierto === e.id;
    const js = jugadoresDe(e.id);
    const esAdm = db.rol === 'admin';
    const botones = `${db.faltaMigracion ? '' : `<button class="btn sec chico" type="button" data-act="pagos-equipo" data-id="${e.id}">Fianza y pagos del equipo</button>
      <a class="btn sec chico" href="#/credenciales/${e.id}">🪪 Credenciales</a>`}
      ${esAdm && db.modo === 'supabase' ? `<button class="btn sec chico" type="button" data-act="usuario-capitan" data-id="${e.id}">👤 Usuario del capitán</button>` : ''}
      ${esAdm ? `<button class="btn sec chico" type="button" data-act="link-abrir" data-id="${e.id}">🔗 Link para capitán</button>` : ''}`;
    return `<div class="card eq-card${abierto ? ' abierto' : ''}">
      <button type="button" class="eq-cab" data-act="plantilla" data-id="${e.id}" aria-expanded="${abierto}">
        <span class="eq-titulo">${esc(e.nombre)}${e.grupo ? ` <span class="badge">Grupo ${esc(e.grupo)}</span>` : ''}</span>
        <span class="eq-info muted">${js.length} jugador${js.length === 1 ? '' : 'es'} <span class="eq-flecha">${abierto ? '▲' : '▼'}</span></span></button>
      ${db.faltaMigracion ? '' : resumenEquipo(e)}
      ${!abierto ? '' : `${esAdm ? '' : `<div class="fila" style="margin-bottom:8px">${botones}</div>`}
      ${st.pagosEquipo === e.id ? panelPagosEquipo(e) : ''}
      ${st.linkDe === e.id ? panelLink(e) : ''}
      ${!esAdm ? '' : `<form data-form="equipo" data-id="${e.id}"><div class="form-grid">
        <div class="campo"><label>Equipo</label><input name="nombre" required value="${esc(e.nombre)}"></div>
        <div class="campo"><label>Grupo (opcional)</label><input name="grupo" value="${esc(e.grupo || '')}" placeholder="A, B…"></div>
        <div class="campo"><label>Delegado</label><input name="delegado" value="${esc(e.delegado || '')}"></div>
        <div class="campo"><label>Teléfono</label><input name="telefono" value="${esc(e.telefono || '')}"></div>
      </div><div class="fila"><button class="btn chico" type="submit">Guardar</button><button class="btn sec chico" type="button" data-act="cancelar-form">Cancelar</button>
      ${botones}
      <button class="btn peligro chico" type="button" data-act="borrar-equipo" data-id="${e.id}">Borrar equipo</button></div></form>`}
      <h3>Jugadores</h3>
        ${js.length ? `<div class="tabla-wrap"><table><thead><tr><th>Núm.</th><th class="izq">Nombre</th><th class="izq">CURP (privado)</th><th>Nacimiento (privado)</th><th class="izq">Revisión</th><th class="izq">Credencial y pagos</th><th>Activo</th></tr></thead><tbody>
        ${js.map(j => filaJugador(j, priv.get(j.id) || {}, t)).join('')}
        </tbody></table></div>` : '<p class="muted">Sin jugadores todavía.</p>'}
        ${!esAdm ? '' : `<form data-form="jugador" data-equipo="${e.id}" style="margin-top:10px"><div class="form-grid">
          <div class="campo"><label>Nombre completo</label><input name="nombre" required></div>
          <div class="campo"><label>Número</label><input name="numero" type="number" min="0"></div>
          <div class="campo"><label>CURP (privado)</label><input name="curp" maxlength="18" style="text-transform:uppercase"></div>
          <div class="campo"><label>Fecha de nacimiento (privado)</label><input name="fecha_nac" type="date"></div>
        </div><div class="fila"><button class="btn chico" type="submit">Agregar jugador</button><button class="btn sec chico" type="button" data-act="cancelar-form">Cancelar</button></div></form>
        <form data-form="jugadores-lote" data-equipo="${e.id}" style="margin-top:10px">
          <label>Agregar varios a la vez: uno por renglón, "número, nombre" (el número es opcional)</label>
          <textarea name="lista" rows="3" placeholder="10, Juan Pérez López&#10;7, Luis García"></textarea>
          <div class="fila" style="margin-top:6px"><button class="btn sec chico" type="submit">Agregar lista</button><button class="btn sec chico" type="button" data-act="cancelar-form">Cancelar</button></div></form>`}`}
    </div>`;
  }).join('');
  return `${db.rol !== 'admin' ? '' : `<div class="card"><h2 style="margin-top:0">Nuevo equipo</h2>
    <form data-form="equipo-nuevo"><div class="form-grid">
      <div class="campo"><label>Nombre del equipo</label><input name="nombre" required></div>
      <div class="campo"><label>Grupo (opcional)</label><input name="grupo" placeholder="A, B…"></div>
      <div class="campo"><label>Delegado</label><input name="delegado"></div>
      <div class="campo"><label>Teléfono</label><input name="telefono"></div>
    </div><div class="fila"><button class="btn" type="submit">Agregar equipo</button><button class="btn sec" type="button" data-act="cancelar-form">Cancelar</button></div></form></div>`}
    ${db.faltaMigracion ? '' : `<div class="card"><div class="fila entre"><div><h2 style="margin:0">Credenciales de todo el torneo</h2>
      <p class="muted" style="margin:4px 0 0">${(() => { const js = eqs.flatMap(e => jugadoresDe(e.id)).filter(j => j.activo !== false); const sin = js.filter(j => !j.folio || !priv.get(j.id)?.token).length;
        return `${js.length} jugadores activos · ${sin ? `<b style="color:#ffd166">${sin} sin folio o código QR</b>` : 'todos con folio y código QR'}`; })()}</p></div>
      <div class="fila"><button class="btn sec" data-act="generar-ids">Generar folios y códigos QR de todos</button>
      <a class="btn" href="#/credenciales/todos/${t.id}">🖨️ Imprimir credenciales de todos los equipos</a></div></div></div>`}
    ${panelPendientesLink(eqs)}
    ${resumenRevision(t, eqs, priv)}
    <p class="muted">${eqs.length} equipos. La CURP y la fecha de nacimiento solo las ve el administrador; nunca aparecen en la página pública.</p>${tarjetas}`;
}

// Da folio y código QR a todos los jugadores activos del torneo que no lo tengan (en orden de equipo y número).
async function generarIds(t) {
  if (!t) return 0;
  const js = equiposDe(t.id).flatMap(e => jugadoresDe(e.id)).filter(j => j.activo !== false);
  const priv = new Map(D().jugadores_privado.map(p => [p.id, p]));
  let n = 0;
  const nuevos = js.filter(j => !priv.has(j.id)).map(j => ({ id: j.id, token: nuevoToken() }));
  if (nuevos.length) { await insertar('jugadores_privado', nuevos); n += nuevos.length; }
  for (const j of js) { const p = priv.get(j.id); if (p && !p.token) { await actualizar('jugadores_privado', j.id, { token: nuevoToken() }); n++; } }
  let max = Math.max(0, ...D().jugadores.map(j => Number(j.folio) || 0));
  for (const j of js) if (!j.folio) { await actualizar('jugadores', j.id, { folio: ++max }); n++; }
  return n;
}

// ----- Link de registro para capitanes -----
const privDe = id => D().jugadores_privado.find(p => p.id === id);
const linkDe = eid => (D().equipo_links || []).find(l => l.equipo_id === eid);
const urlLink = l => `${location.origin}${location.pathname}#/registro/${l.token}`;
const tokenLink = () => (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(16).slice(2) + Date.now().toString(16)).replace(/-/g, '').slice(0, 16);
function panelLink(e) {
  if (db.falta008) return `<div class="card" style="border-color:#f5c518"><b>Falta un paso en Supabase:</b> corre <code>supabase/migracion-008-links-capitanes.sql</code> para usar los links de capitán.</div>`;
  const l = linkDe(e.id);
  const url = l ? urlLink(l) : '';
  const wa = l ? `https://wa.me/?text=${encodeURIComponent(`Link para registrar jugadores de ${e.nombre} (Liga F7 Teocaltiche): ${url}`)}` : '';
  return `<div class="card link-cap"><h3 style="margin-top:0">🔗 Link para el capitán de ${esc(e.nombre)}</h3>
    <p class="muted" style="margin-top:0">Con este link el capitán agrega jugadores (entran "por revisar" y con el registro pendiente), ve sus jugadores activos, reporta bajas y descarga cada credencial una sola vez. No necesita cuenta.</p>
    ${!l ? `<button class="btn" data-act="link-crear" data-id="${e.id}">Generar link</button>`
      : `<div class="link-url ${l.activo ? '' : 'apagado'}">${esc(url)}</div>
        <p style="margin:6px 0">${l.activo ? '<b style="color:var(--verde)">● Encendido</b>' : '<b style="color:var(--rojo)">● Apagado</b>: nadie puede usarlo'}</p>
        <div class="fila">${l.activo ? `<button class="btn chico" data-act="link-copiar" data-id="${e.id}">Copiar link</button>
          <a class="btn sec chico" href="${wa}" target="_blank" rel="noopener">Mandar por WhatsApp</a>` : ''}
          <button class="btn sec chico" data-act="link-encender" data-id="${e.id}" data-on="${l.activo ? '0' : '1'}">${l.activo ? 'Apagar link' : 'Encender link'}</button>
          <button class="btn sec chico" data-act="link-crear" data-id="${e.id}">Cambiar link</button></div>
        <p class="muted" style="font-size:12px;margin-bottom:0">"Cambiar link" crea uno nuevo y el anterior deja de servir.</p>`}</div>`;
}
function panelPendientesLink(eqs) {
  if (db.rol !== 'admin' && db.rol !== 'finanzas') return '';
  const ids = new Set(eqs.map(e => e.id)), eq = mapa(eqs);
  const nuevos = D().jugadores.filter(j => ids.has(j.equipo_id) && j.por_revisar && j.activo !== false);
  const bajas = (D().bajas || []).filter(b => ids.has(b.equipo_id) && b.estado === 'pendiente');
  if (!nuevos.length && !bajas.length) return '';
  const jug = mapa(D().jugadores);
  return `<div class="card" style="border-color:#f5c518"><h2 style="margin-top:0">Pendientes de los capitanes</h2>
    ${nuevos.length ? `<h3>Jugadores nuevos por revisar (${nuevos.length})</h3><div class="tabla-wrap"><table class="pend"><tbody>${nuevos.map(j => `<tr>
      <td>${j.numero ?? ''}</td><td class="izq"><b>${esc(j.nombre)}</b><div class="muted" style="font-size:12px">${esc(eq.get(j.equipo_id)?.nombre)} · ${estadoPagos(j).registro ? 'registro pagado' : '<span style="color:#ffd166">debe registro</span>'}</div></td>
      <td class="izq"><button class="btn chico" data-act="jug-aprobar" data-id="${j.id}">Aprobar</button>
        <button class="btn sec chico" data-act="ir-jugador" data-id="${j.id}" data-equipo="${j.equipo_id}">Revisar datos</button>
        ${privDe(j.id)?.curp ? `<button class="btn sec chico" data-act="curp-renapo" data-id="${j.id}">Verificar CURP en RENAPO</button>` : ''}</td></tr>`).join('')}</tbody></table></div>
      <p class="muted" style="font-size:12px">La página ya revisó que la CURP sea válida y que no esté repetida. "Verificar CURP en RENAPO" la copia y abre la consulta oficial del gobierno: pégala y compara nombre y fecha. Al aprobar deja de estar "por revisar"; para jugar además necesita su registro pagado.</p>` : ''}
    ${bajas.length ? `<h3>Bajas reportadas (${bajas.length})</h3><div class="tabla-wrap"><table class="pend"><tbody>${bajas.map(b => `<tr>
      <td class="izq"><b>${esc(jug.get(b.jugador_id)?.nombre || '¿?')}</b><div class="muted" style="font-size:12px">${esc(eq.get(b.equipo_id)?.nombre)}${b.motivo ? ` · “${esc(b.motivo)}”` : ''}</div></td>
      <td class="izq">${db.rol === 'admin' ? `<button class="btn peligro chico" data-act="baja-aprobar" data-id="${b.id}">Dar de baja</button>
        <button class="btn sec chico" data-act="baja-rechazar" data-id="${b.id}">Rechazar</button>` : '<span class="muted">Lo resuelve el presidente</span>'}</td></tr>`).join('')}</tbody></table></div>` : ''}
  </div>`;
}

function resumenEquipo(e) {
  const pg = D().pagos.filter(g => g.equipo_id === e.id && !g.jugador_id);
  const fz = pg.filter(g => g.concepto === 'fianza');
  const fianza = !fz.length ? '<span class="muted">sin registrar</span>'
    : fz.every(g => g.pagado) ? `<b style="color:var(--verde)">$${fz.reduce((a, g) => a + Number(g.monto), 0)} pagada</b>`
    : `<b style="color:#ffd166">$${fz.filter(g => !g.pagado).reduce((a, g) => a + Number(g.monto), 0)} pendiente</b>`;
  const debeEq = pg.filter(g => !g.pagado).reduce((a, g) => a + Number(g.monto), 0);
  const ids = new Set(jugadoresDe(e.id).map(j => j.id));
  const debeJug = D().pagos.filter(g => ids.has(g.jugador_id) && !g.pagado).reduce((a, g) => a + Number(g.monto), 0);
  const sinReg = jugadoresDe(e.id).filter(j => j.activo !== false && !estadoPagos(j).registro).length;
  return `<div class="fila" style="gap:14px;font-size:13px;margin:6px 0 8px">
    <span>Fianza: ${fianza}</span><span>Adeudo del equipo: <b>${debeEq ? '$' + debeEq : 'ninguno'}</b></span>
    <span>Adeudo de jugadores: <b>${debeJug ? '$' + debeJug : 'ninguno'}</b></span><span>Sin registro pagado: <b>${sinReg}</b></span></div>`;
}

function panelPagosEquipo(e) {
  const pg = D().pagos.filter(g => g.equipo_id === e.id && !g.jugador_id).sort((a, b) => String(a.fecha).localeCompare(String(b.fecha)));
  return `<div class="card" style="margin:6px 0 10px"><h3 style="margin-top:0">Fianza y pagos de ${esc(e.nombre)}</h3>
    ${pg.length ? `<table><thead><tr><th class="izq">Concepto</th><th>Monto</th><th>Fecha</th><th>Pagado</th><th class="izq">Notas</th><th></th></tr></thead><tbody>
      ${pg.map(g => `<tr><td class="izq">${CONCEPTOS[g.concepto] || g.concepto}</td><td>$${g.monto}</td><td>${esc(g.fecha || '')}</td>
        <td><input type="checkbox" data-act="pago-pagado" data-id="${g.id}" ${g.pagado ? 'checked' : ''}></td><td class="izq">${esc(g.notas || '')}</td>
        <td>${esPresidente() ? `<button class="btn peligro chico" data-act="borrar-pago" data-id="${g.id}">x</button>` : ''}</td></tr>`).join('')}</tbody></table>` : '<p class="muted">Sin cargos del equipo.</p>'}
    <form data-form="pago-equipo" data-equipo="${e.id}" style="margin-top:8px"><div class="form-grid">
      <div class="campo"><label>Concepto</label><select name="concepto">${['fianza', 'inscripcion', 'arbitraje', 'otro'].map(k => `<option value="${k}">${CONCEPTOS[k]}</option>`).join('')}</select></div>
      <div class="campo"><label>Monto ($)</label><input name="monto" type="number" min="0" required></div>
      <div class="campo"><label>Notas</label><input name="notas" placeholder="Ej. fianza temporada 2026-27"></div>
      <div class="campo"><label style="display:flex;gap:5px;align-items:center"><input type="checkbox" name="pagado"> Ya pagado</label><div class="fila"><button class="btn chico" type="submit">Agregar cargo</button><button class="btn sec chico" type="button" data-act="cancelar-form">Cancelar</button></div></div>
    </div></form></div>`;
}

function filaJugador(j, p, t) {
  if (st.jugadorEditando === j.id) {
    const f = `form="ej-${j.id}"`;
    return `<tr><td><input ${f} class="num" name="numero" type="number" min="0" value="${j.numero ?? ''}"></td>
      <td class="izq"><input ${f} name="nombre" required value="${esc(j.nombre)}" style="min-width:180px"></td>
      <td class="izq"><input ${f} name="curp" maxlength="18" value="${esc(p.curp || '')}" style="text-transform:uppercase;min-width:190px"></td>
      <td><input ${f} name="fecha_nac" type="date" value="${esc(p.fecha_nac || '')}"></td>
      <td colspan="3" class="izq"><form id="ej-${j.id}" data-form="jugador-editar" data-id="${j.id}" class="fila" style="flex-wrap:nowrap">
        <button class="btn chico" type="submit">Guardar cambios</button><button class="btn sec chico" type="button" data-act="editar-jugador" data-id="">Cancelar</button></form>
        <div class="muted" style="white-space:normal;font-size:12px;margin-top:4px">Si dejas la fecha vacía se toma la de la CURP.</div></td></tr>`;
  }
  const avisos = revisarJugador(p, t.categoria);
  const bajaPend = (D().bajas || []).some(b => b.jugador_id === j.id && b.estado === 'pendiente');
  return `<tr><td>${j.numero ?? ''}</td><td class="izq">${esc(j.nombre)}${es17(j) ? ' <span class="sello17-mini" title="Tiene 17 años: solo puede haber uno en la cancha">17</span>' : ''}
    ${j.por_revisar ? ` <span class="chip ambar">Por revisar</span>${db.rol === 'admin' || db.rol === 'finanzas' ? ` <button class="btn chico" data-act="jug-aprobar" data-id="${j.id}">Aprobar</button>` : ''}` : ''}
    ${bajaPend ? ' <span class="chip mal">Baja reportada</span>' : ''}
    ${db.rol === 'admin' ? `<div class="fila" style="gap:4px;margin-top:4px;flex-wrap:nowrap"><button class="btn sec chico" data-act="editar-jugador" data-id="${j.id}">Editar</button>
    <button class="btn peligro chico" data-act="borrar-jugador" data-id="${j.id}">Quitar</button></div>` : ''}</td><td class="izq">${esc(p.curp || '')}</td><td>${esc(p.fecha_nac || '')}</td>
    <td class="izq" style="white-space:normal;font-size:12px;${avisos.length ? 'color:var(--rojo)' : 'color:var(--verde)'}">${avisos.length ? avisos.map(esc).join('<br>') : '✓ OK'}</td>
    <td class="izq">${celdaCredencial(j)}</td>
    <td><input type="checkbox" data-act="activo-jugador" data-id="${j.id}" ${j.activo !== false ? 'checked' : ''} ${db.rol === 'admin' ? '' : 'disabled'}></td></tr>
    ${st.pagosAbierto === j.id ? `<tr><td colspan="7" class="izq" style="white-space:normal">${panelPagos(j, t)}</td></tr>` : ''}`;
}

function celdaCredencial(j) {
  if (db.faltaMigracion) return '<span class="muted" style="font-size:12px">Falta migración</span>';
  const pg = estadoPagos(j), susp = suspensionActiva(j);
  return `<div style="display:flex;flex-direction:column;gap:3px;font-size:12px">
    <label style="margin:0;display:flex;gap:5px;align-items:center;color:inherit"><input type="checkbox" data-act="registro" data-id="${j.id}" ${pg.registro ? 'checked' : ''}> Registro pagado</label>
    <label style="margin:0;display:flex;gap:5px;align-items:center;color:inherit"><input type="checkbox" data-act="docs" data-id="${j.id}" ${j.docs_verificados ? 'checked' : ''}> Docs verificados</label>
    <span>${pg.adeudo ? `<b style="color:#ffd166">Debe $${pg.adeudo}</b>` : '<span style="color:var(--verde)">Sin adeudo</span>'}${susp ? ` · <b style="color:var(--rojo)">Susp. ${susp.restantes}</b>` : ''} · ${folioTxt(j)}</span>
    <div class="fila" style="gap:4px;flex-wrap:nowrap"><button class="btn sec chico" data-act="pagos" data-id="${j.id}">Pagos</button>
      <button class="btn sec chico" data-act="ver-perfil" data-id="${j.id}">Perfil</button>
      <a class="btn sec chico" href="#/credenciales/j/${j.id}">Imprimir</a></div>
    ${j.cred_descargas > 0 && db.rol === 'admin' ? `<span class="muted">El capitán ya descargó su credencial · <button class="btn sec chico" data-act="cred-reponer" data-id="${j.id}">Darle otra descarga</button></span>` : ''}</div>`;
}

const CONCEPTOS = { registro: 'Registro', inscripcion: 'Inscripción', arbitraje: 'Arbitraje', multa: 'Multa', fianza: 'Fianza', otro: 'Otro' };
function panelPagos(j, t) {
  const pg = D().pagos.filter(g => g.jugador_id === j.id).sort((a, b) => String(a.fecha).localeCompare(String(b.fecha)));
  const ss = D().suspensiones.filter(x => x.jugador_id === j.id);
  const susp = suspensionActiva(j);
  return `<div class="card" style="margin:6px 0">
    <h3 style="margin-top:0">Pagos y adeudos de ${esc(j.nombre)}</h3>
    ${pg.length ? `<table><thead><tr><th class="izq">Concepto</th><th>Monto</th><th>Fecha</th><th>Pagado</th><th class="izq">Notas</th><th></th></tr></thead><tbody>
      ${pg.map(g => `<tr><td class="izq">${CONCEPTOS[g.concepto] || g.concepto}</td><td>$${g.monto}</td><td>${esc(g.fecha || '')}</td>
        <td><input type="checkbox" data-act="pago-pagado" data-id="${g.id}" ${g.pagado ? 'checked' : ''}></td><td class="izq">${esc(g.notas || '')}</td>
        <td>${esPresidente() ? `<button class="btn peligro chico" data-act="borrar-pago" data-id="${g.id}">x</button>` : ''}</td></tr>`).join('')}</tbody></table>` : '<p class="muted">Sin cargos.</p>'}
    <form data-form="pago" data-jugador="${j.id}" style="margin-top:8px"><div class="form-grid">
      <div class="campo"><label>Concepto</label><select name="concepto">${Object.entries(CONCEPTOS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></div>
      <div class="campo"><label>Monto ($)</label><input name="monto" type="number" min="0" required></div>
      <div class="campo"><label>Notas</label><input name="notas"></div>
      <div class="campo"><label style="display:flex;gap:5px;align-items:center"><input type="checkbox" name="pagado"> Ya pagado</label><div class="fila"><button class="btn chico" type="submit">Agregar cargo</button><button class="btn sec chico" type="button" data-act="cancelar-form">Cancelar</button></div></div>
    </div></form>
    <h3>Suspensiones ${susp ? `<span class="badge" style="background:rgba(255,80,80,.3)">vigente: faltan ${susp.restantes}</span>` : ''}</h3>
    ${ss.length ? `<ul style="margin:0 0 8px;padding-left:18px">${ss.map(x => `<li>${x.partidos} partido(s) · ${esc(x.motivo || '')} · desde ${esc(x.fecha || '')}
      ${esPresidente() ? `<button class="btn peligro chico" data-act="borrar-susp" data-id="${x.id}">x</button>` : ''}</li>`).join('')}</ul>` : '<p class="muted">Sin suspensiones.</p>'}
    <form data-form="suspension" data-jugador="${j.id}"><div class="form-grid">
      <div class="campo"><label>Partidos de suspensión</label><input name="partidos" type="number" min="1" value="1" required></div>
      <div class="campo"><label>Motivo</label><input name="motivo" placeholder="Ej. agresión verbal"></div>
      <div class="campo"><div class="fila"><button class="btn chico" type="submit">Agregar suspensión</button><button class="btn sec chico" type="button" data-act="cancelar-form">Cancelar</button></div></div>
    </div></form>
    <p class="muted" style="font-size:12px">Las multas por tarjeta y las suspensiones por roja o doble amarilla se crean solas al capturar el partido. La suspensión se da por cumplida cuando su equipo juega esos partidos.</p>
  </div>`;
}

function resumenRevision(t, eqs, priv) {
  const problemas = eqs.flatMap(e => jugadoresDe(e.id).filter(j => j.activo !== false).map(j => ({ e, j, avisos: revisarJugador(priv.get(j.id) || {}, t.categoria) })))
    .filter(x => x.avisos.length);
  if (!problemas.length) return '';
  return `<div class="card" style="border-color:var(--rojo)"><h2 style="margin-top:0">Revisión de edades y CURP: ${problemas.length} jugador${problemas.length === 1 ? '' : 'es'} con avisos</h2>
    <div class="tabla-wrap"><table><tbody>${problemas.map(x => `<tr><td class="izq">${esc(x.j.nombre)}</td><td class="izq muted">${esc(x.e.nombre)}</td>
      <td class="izq" style="white-space:normal;color:var(--rojo);font-size:13px">${x.avisos.map(esc).join(' · ')}</td>
      <td><button class="btn sec chico" data-act="ir-jugador" data-id="${x.j.id}" data-equipo="${x.e.id}">Corregir</button></td></tr>`).join('')}</tbody></table></div>
    <p class="muted" style="font-size:13px">Verifica con la consulta gratuita de CURP en gob.mx o con el acta de nacimiento.</p></div>`;
}

// ----- Flyers para redes -----
function botonFlyers() {
  return `<div class="fila" style="justify-content:flex-end;margin:0 0 10px"><button class="btn" data-act="flyers-abrir">🖼️ ${st.flyers ? 'Cerrar flyers' : 'Generar flyers'}</button></div>`;
}
function panelFlyers(t) {
  const fl = st.flyers;
  if (!fl) return '';
  const opciones = TIPOS_FLYER.map(([id, txt]) => `<label class="flyer-op"><input type="checkbox" name="flyer-tipo" value="${id}" ${fl.sel.includes(id) ? 'checked' : ''}> ${txt}</label>`).join('');
  const formatos = [['post', 'Publicación (4:5)'], ['historia', 'Historia / estado (9:16)']].map(([id, txt]) =>
    `<label class="flyer-op"><input type="radio" name="flyer-formato" value="${id}" ${fl.formato === id ? 'checked' : ''}> ${txt}</label>`).join('');
  const res = fl.res?.length ? `<div class="flyers-res">${fl.res.map((r, i) => `<figure>
      <a href="${r.url}" target="_blank" rel="noopener"><img src="${r.url}" alt="${esc(r.nombre)}"></a>
      <div class="fila" style="justify-content:center"><a class="btn chico" href="${r.url}" download="${esc(r.archivo)}">Descargar</a>
      ${navigator.canShare ? `<button class="btn sec chico" data-act="flyers-compartir" data-id="${i}">Compartir</button>` : ''}</div></figure>`).join('')}</div>` : '';
  const jornadas = [...new Set(partidosDe(t.id).filter(p => p.estado !== 'borrador').map(p => p.jornada))].sort((a, b) => a - b);
  const selJ = `<select name="flyer-jornada" style="width:auto;min-width:220px"><option value="">Jornada actual (automática)</option>
    ${jornadas.map(j => `<option value="${j}" ${String(fl.jornada) === String(j) ? 'selected' : ''}>Jornada ${j}</option>`).join('')}</select>`;
  const otra = otraLigaDe(t);
  const mezcla = otra ? `<label class="flyer-op" style="margin-top:8px"><input type="checkbox" name="flyer-mezcla" ${fl.mezcla ? 'checked' : ''}>
    Juntar en el mismo flyer los partidos (y amistosos) de la ${ramaDe(otra) === 'femenil' ? 'Liga Juvenil Femenil (contorno lila)' : 'Liga Juvenil Varonil (contorno verde)'} de esa semana</label>` : '';
  return `<div class="card"><h2 style="margin-top:0">Generar flyers · ${esc(t.nombre)}</h2>
    <p class="muted" style="margin-top:0">¿De qué quieres sacar la información? Puedes elegir varias y sale un flyer de cada una.</p>
    <div class="flyer-ops">${opciones}</div>
    <p style="margin:12px 0 6px"><b>Jornada</b> <span class="muted" style="font-size:13px">(los partidos y resultados son de esa jornada; las tablas cuentan hasta esa jornada)</span></p>
    ${selJ}${mezcla ? `<div class="flyer-ops">${mezcla}</div>` : ''}
    <p style="margin:12px 0 6px"><b>Tamaño</b></p><div class="flyer-ops">${formatos}</div>
    <div class="fila" style="margin-top:12px"><button class="btn" data-act="flyers-generar" ${fl.creando ? 'disabled' : ''}>${fl.creando ? 'Creando…' : 'Crear flyers'}</button>
      <button class="btn sec" data-act="flyers-todos">Elegir todas</button></div>
    ${res}</div>`;
}
// Torneo activo de la otra rama (para juntar varonil y femenil en el flyer de partidos).
function otraLigaDe(t) {
  const r = ramaDe(t) === 'femenil' ? 'varonil' : 'femenil';
  return torneosDe(r).find(x => x.activo !== false) || null;
}
function limpiarFlyers() { st.flyers?.res?.forEach(r => URL.revokeObjectURL(r.url)); }
async function generarFlyers(t) {
  const fl = st.flyers;
  if (!fl.sel.length) { toast('Elige al menos una opción', true); return; }
  fl.creando = true; render();
  try {
    const eqs = equiposDe(t.id);
    const datos = armarFlyers(fl.sel, {
      torneo: t, rama: ramaDe(t), equipos: eqs, partidos: partidosDe(t.id).filter(p => p.estado !== 'borrador'),
      eventos: eventosDeTorneo(t.id), jugadores: D().jugadores.filter(j => eqs.some(e => e.id === j.equipo_id)),
      jornada: fl.jornada ? Number(fl.jornada) : null,
      amistosos: amistososDe(t.id), eqTodos: D().equipos,
      extra: (() => { const o = fl.mezcla && otraLigaDe(t); return o ? { rama: ramaDe(o), equipos: equiposDe(o.id), partidos: partidosDe(o.id).filter(p => p.estado !== 'borrador'), amistosos: amistososDe(o.id) } : null; })(),
    });
    limpiarFlyers();
    const res = [];
    for (const f of datos) {
      const blob = await dibujarFlyer(f, { rama: ramaDe(t), torneo: t, formato: fl.formato });
      const nombre = f.titulo.charAt(0) + f.titulo.slice(1).toLowerCase();
      const archivo = `flyer-${f.titulo.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}.png`;
      res.push({ nombre, archivo, blob, url: URL.createObjectURL(blob) });
    }
    fl.res = res;
    toast(res.length === 1 ? 'Flyer listo' : `${res.length} flyers listos`);
  } catch (e) { console.error(e); toast(e.message || 'No se pudieron crear los flyers', true); }
  fl.creando = false; render();
}

// ----- Generar jornadas -----
function siguienteLunes(desdeISO) {
  const d = desdeISO ? new Date(desdeISO + 'T12:00:00') : new Date();
  d.setDate(d.getDate() + ((8 - d.getDay()) % 7 || 7));
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// ----- Reanudar la liga: recorre los partidos pendientes semanas completas para que empiecen en la fecha elegida -----
function sumarDias(iso, n) { const [y, m, d] = iso.split('-').map(Number); const f = new Date(y, m - 1, d + n);
  return `${f.getFullYear()}-${String(f.getMonth() + 1).padStart(2, '0')}-${String(f.getDate()).padStart(2, '0')}`; }
function diasEntre(a, b) { const [y1, m1, d1] = a.split('-').map(Number), [y2, m2, d2] = b.split('-').map(Number);
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86400000); }
function planReanudar(tid, fecha) {
  if (!tid || !fecha) return null;
  const pend = D().partidos.filter(p => p.torneo_id === tid && (p.estado === 'programado' || p.estado === 'borrador') && p.fecha);
  if (!pend.length) return { mover: [], dias: 0 };
  const primera = pend.map(p => p.fecha).sort()[0];
  // Semanas completas: se respeta el día (lunes sigue en lunes, martes en martes).
  const lunes = f => sumarDias(f, -((new Date(f + 'T12:00').getDay() + 6) % 7));
  const dias = diasEntre(lunes(primera), lunes(fecha));
  if (dias <= 0) return { mover: [], dias: 0, primera };
  return { mover: pend, dias, primera, nuevaPrimera: sumarDias(primera, dias), jornadas: [...new Set(pend.map(p => p.jornada))].sort((a, b) => a - b) };
}
function cajaReanudar(t) {
  if (!esPresidente()) return '';
  const r = planReanudar(t.id, REGRESO_LIGA);
  return `<div class="card"><h2 style="margin-top:0">Reanudar la liga</h2>
    <p class="muted" style="margin-top:0">Recorre todos los partidos pendientes (programados y borradores) semanas completas, para que la primera jornada pendiente empiece en la fecha que elijas. Lunes sigue en lunes y martes en martes. Los partidos ya jugados no se tocan.</p>
    ${r?.mover?.length ? `<p>Ahora la primera jornada pendiente es el <b>${fmtFecha(r.primera)}</b>. Con el regreso del <b>${fmtFecha(REGRESO_LIGA)}</b> se moverían <b>${r.mover.length} partidos</b> (${r.jornadas.length > 1 ? `jornadas ${r.jornadas[0]} a ${r.jornadas[r.jornadas.length - 1]}` : `jornada ${r.jornadas[0]}`}) ${r.dias / 7} semanas.</p>`
      : `<p class="muted">${r?.primera ? `La primera jornada pendiente ya está el ${fmtFecha(r.primera)}, no hace falta moverla.` : 'No hay partidos pendientes con fecha.'}</p>`}
    <form data-form="reanudar" class="fila"><label style="margin:0">Se retoma el</label><input type="date" name="fecha" value="${REGRESO_LIGA}" required><button class="btn" type="submit">Mover partidos pendientes</button></form></div>`;
}

function admGenerar(t) {
  const eqs = equiposDe(t.id);
  const ps = partidosDe(t.id);
  const publicados = ps.filter(p => p.estado !== 'borrador');
  const borradores = ps.filter(p => p.estado === 'borrador');
  const cuenta = enfrentamientos(ps);
  let faltanIda = 0;
  for (let i = 0; i < eqs.length; i++) for (let k = i + 1; k < eqs.length; k++) if (!cuenta.get(claveP(eqs[i].id, eqs[k].id))) faltanIda++;
  const maxJ = Math.max(0, ...ps.map(p => p.jornada));
  const ultimaFecha = ps.map(p => p.fecha).filter(Boolean).sort().pop();
  const gs = grupos(eqs);
  const eq = mapa(eqs);
  const iv = idaVuelta(ps);
  const porJ = new Map();
  borradores.forEach(p => { if (!porJ.has(p.jornada)) porJ.set(p.jornada, []); porJ.get(p.jornada).push(p); });
  const htmlBorr = borradores.length ? `<div class="card" style="border-color:#f5c518">
      <div class="fila entre"><h2 style="margin:0">Borradores: ${porJ.size} jornadas, ${borradores.length} partidos</h2>
        <div class="fila"><button class="btn" data-act="publicar-todo">Publicar todas</button><button class="btn peligro" data-act="borrar-borradores">Borrar borradores</button></div></div>
      <p class="muted">Nadie más las ve hasta que las publiques. Revisa y corrige fechas y horarios; con ⇄ cambias quién es local. Cada jornada y cada partido dice si es de <b>IDA</b> (primera vez que se enfrentan) o de <b>VUELTA</b> (ya se enfrentaron antes).</p>
      ${conTitulosIV([...porJ.entries()].sort((a, b) => a[0] - b[0]), iv, (j, l) => `<div class="card" style="margin:10px 0"><div class="fila entre"><h3 style="margin:0">Jornada ${j} ${chipIV(etiquetaJornada(l, iv))}</h3>
          <button class="btn chico" data-act="publicar-jornada" data-j="${j}">Publicar jornada ${j}</button></div>
        <div class="tabla-wrap"><table><tbody>${l.map(p => `<tr>
          <td class="izq">${esc(eq.get(p.local_id)?.nombre)}</td><td><button class="btn sec chico" data-act="b-invertir" data-id="${p.id}" title="Cambiar localía">⇄</button></td>
          <td class="izq">${esc(eq.get(p.visita_id)?.nombre)}</td>
          <td>${chipIV(iv.get(p.id))}</td>
          <td><input type="date" value="${esc(p.fecha || '')}" data-cambio="b-fecha" data-id="${p.id}"></td>
          <td><input type="time" value="${esc(p.hora || '')}" data-cambio="b-hora" data-id="${p.id}"></td>
          <td><button class="btn peligro chico" data-act="borrar-partido" data-id="${p.id}">x</button></td></tr>`).join('')}</tbody></table></div></div>`)}
    </div>` : '';
  return botonFlyers() + panelFlyers(t) + cajaReanudar(t) + `<div class="card"><h2 style="margin-top:0">Generar jornadas que faltan</h2>
    <p class="muted">${eqs.length} equipos · ${publicados.length} partidos publicados hasta la jornada ${Math.max(0, ...publicados.map(p => p.jornada))}.
      ${faltanIda ? `Faltan <b>${faltanIda}</b> cruces de la ida (equipos que todavía no se enfrentan).` : 'Ya se enfrentaron todos en la ida.'}
      Se arman jornadas con rivales que no se han enfrentado y, si marcas la vuelta, después se repite todo con la localía invertida. Todo queda en <b>borrador</b> hasta que lo publiques.</p>
    <form data-form="generar"><div class="form-grid">
      <div class="campo"><label>Fecha de la primera jornada nueva</label><input name="inicio" type="date" required value="${siguienteLunes(ultimaFecha)}"></div>
      <div class="campo"><label>Horarios (separados por coma)</label><input name="horas" value="19:00, 20:00, 21:00"></div>
      <div class="campo"><label>Cancha</label><input name="cancha" value="${esc(t.sede || '')}"></div>
      <div class="campo"><label>Semanas entre jornadas</label><input name="semanas" type="number" min="1" value="1"></div>
    </div>
    <div class="campo"><label>Días de juego</label><div class="chips">${DIAS.map((d, i) => `<label><input type="checkbox" name="dias" value="${i}" ${i === 1 || i === 2 ? 'checked' : ''}> ${d}</label>`).join('')}</div></div>
    <div class="chips" style="margin-bottom:12px">
      <label><input type="checkbox" name="vuelta" checked> Incluir la vuelta</label>
      ${gs.length ? `<label><input type="checkbox" name="porGrupo" checked> Solo partidos dentro de cada grupo</label>` : ''}
    </div>
    <button class="btn" type="submit" ${eqs.length < 2 ? 'disabled' : ''}>Generar en borrador</button><button class="btn sec" type="button" data-act="cancelar-form">Cancelar</button>
    <span class="muted" style="margin-left:8px;font-size:13px">Las nuevas empiezan en la jornada ${maxJ + 1}.</span></form></div>
    ${htmlBorr}
    <div class="card"><h2 style="margin-top:0">Agregar un partido suelto</h2>
      <form data-form="partido-manual"><div class="form-grid">
        <div class="campo"><label>Jornada</label><input name="jornada" type="number" min="1" required value="${Math.max(1, maxJ)}"></div>
        <div class="campo"><label>Local</label><select name="local_id" required>${eqs.map(e => `<option value="${e.id}">${esc(e.nombre)}</option>`).join('')}</select></div>
        <div class="campo"><label>Visitante</label><select name="visita_id" required>${eqs.map((e, i) => `<option value="${e.id}" ${i === 1 ? 'selected' : ''}>${esc(e.nombre)}</option>`).join('')}</select></div>
        <div class="campo"><label>Fecha</label><input name="fecha" type="date" min="2024-01-01" max="2099-12-31"></div>
        <div class="campo"><label>Hora</label><input name="hora" type="time"></div>
      </div><div class="fila"><button class="btn" type="submit">Agregar partido</button><button class="btn sec" type="button" data-act="cancelar-form">Cancelar</button></div></form></div>` + panelAmistosos(t);
}

function generarJornadas(f, d) {
  const fd = new FormData(f);
  const dias = fd.getAll('dias').map(Number);
  const horas = d.horas.split(',').map(h => h.trim()).filter(h => /^\d{1,2}:\d{2}$/.test(h)).map(h => h.padStart(5, '0'));
  if (!dias.length || !horas.length) { toast('Elige al menos un día y un horario válido (ej. 19:00)', true); return; }
  const eqs = equiposDe(st.torneoId);
  const gs = grupos(eqs);
  const ps = partidosDe(st.torneoId);
  const cuenta = enfrentamientos(ps);
  let bloques = [eqs];
  if (gs.length && fd.has('porGrupo')) {
    const sinGrupo = eqs.filter(e => !(e.grupo || '').trim());
    if (sinGrupo.length) { toast(`Hay equipos sin grupo: ${sinGrupo.map(e => e.nombre).join(', ')}`, true); return; }
    bloques = gs.map(g => eqs.filter(e => e.grupo.trim() === g));
  }
  const paresDe = (be, filtro) => {
    const r = [];
    for (let i = 0; i < be.length; i++) for (let k = i + 1; k < be.length; k++) if (filtro(be[i].id, be[k].id)) r.push([be[i].id, be[k].id]);
    return r;
  };
  // 1) Ida: parejas que nunca se han enfrentado.
  const ida = equilibrarLocalia(unirGrupos(bloques.map(be => acomodarEnJornadas(paresDe(be, (a, b) => !cuenta.get(claveP(a, b))), be.length))), ps);
  // 2) Vuelta: todas las parejas otra vez con la localía invertida.
  let vuelta = [];
  if (fd.has('vuelta')) {
    const yaDoble = [...cuenta.values()].some(v => v >= 2);
    if (!yaDoble) {
      const porJ = new Map();
      ps.slice().sort((a, b) => a.jornada - b.jornada).forEach(p => { if (!porJ.has(p.jornada)) porJ.set(p.jornada, []); porJ.get(p.jornada).push([p.local_id, p.visita_id]); });
      vuelta = [...porJ.values(), ...ida].map(j => j.map(([a, b]) => [b, a]));
    } else {
      const previo = new Map();
      ps.forEach(p => previo.set(claveP(p.local_id, p.visita_id), [p.local_id, p.visita_id]));
      ida.flat().forEach(([a, b]) => previo.set(claveP(a, b), [a, b]));
      const pares = [];
      bloques.forEach(be => paresDe(be, (a, b) => (cuenta.get(claveP(a, b)) || 0) + (ida.flat().some(([x, y]) => claveP(x, y) === claveP(a, b)) ? 1 : 0) === 1)
        .forEach(([a, b]) => { const [l, v] = previo.get(claveP(a, b)); pares.push([v, l]); }));
      vuelta = acomodarEnJornadas(pares, eqs.length);
    }
  }
  const todas = [...ida, ...vuelta];
  if (!todas.length) { toast('No hay cruces pendientes por generar.'); return; }
  const maxJ = Math.max(0, ...ps.map(p => p.jornada));
  const nuevos = calendarizar(todas, { inicio: d.inicio, dias, horas, cancha: d.cancha, semanasEntreJornadas: Number(d.semanas) || 1, jornadaInicial: maxJ + 1 });
  seguro(async () => {
    await insertar('partidos', nuevos.map(p => ({ ...p, torneo_id: st.torneoId, estado: 'borrador' })));
    toast(`${todas.length} jornadas en borrador (${nuevos.length} partidos): ${ida.length} de ida y ${vuelta.length} de vuelta`);
  });
}

// ----- Capturar juegos -----
const TIPOS = ['gol', 'amarilla', 'roja', 'azul'];
const MAX_TIPO = { gol: 30, amarilla: 2, roja: 1, azul: 5 };

function admResultados(t) {
  if (st.cap) return pantallaCaptura();
  const ps = partidosDe(t.id).filter(p => p.estado !== 'borrador');
  if (!ps.length) return botonFlyers() + panelFlyers(t) + `<div class="card vacio">No hay partidos publicados.${db.rol === 'admin' ? ' Ve a "Generar jornadas".' : ''}</div>` + panelAmistosos(t);
  const flyers = botonFlyers() + panelFlyers(t);
  const eq = mapa(equiposDe(t.id));
  const hoy = hoyISO();
  const pend = ps.filter(p => p.estado === 'programado').sort((a, b) => String(a.fecha || '9').localeCompare(String(b.fecha || '9')) || String(a.hora || '').localeCompare(String(b.hora || '')));
  const porCapturar = pend.filter(p => !p.fecha || p.fecha <= hoy);
  const lista = porCapturar.length ? porCapturar : pend.slice(0, 5);
  const filaPend = p => `<div class="fila entre" style="padding:8px 0;border-bottom:1px solid var(--borde)">
      <div><b>${esc(eq.get(p.local_id)?.nombre)}</b> vs <b>${esc(eq.get(p.visita_id)?.nombre)}</b>
      <div class="muted" style="font-size:13px">Jornada ${p.jornada} · ${p.fecha === hoy ? '<b style="color:var(--verde)">HOY</b>' : fmtFecha(p.fecha)} ${fmtHora(p.hora)}</div></div>
      <div class="fila"><a class="btn sec" href="#/cedula/${p.id}">📝 Crear cédula</a><button class="btn" data-act="capturar" data-id="${p.id}">Capturar resultado</button></div></div>`;
  const cabPend = lista.length ? `<div class="card"><h2 style="margin-top:0">${porCapturar.length ? `Por capturar (${porCapturar.length})` : 'Próximos juegos'}</h2>${lista.map(filaPend).join('')}</div>` : '';
  const jornadas = [...new Set(ps.map(p => p.jornada))];
  const iv = idaVuelta(ps);
  if (!jornadas.includes(st.jornadaAdmin)) st.jornadaAdmin = jornadaEnCurso(ps, hoy) ?? ps[ps.length - 1].jornada;
  const enJ = ps.filter(p => p.jornada === st.jornadaAdmin);
  const selJ = `<div class="fila" style="margin:6px 0 10px"><h2 style="margin:0">Todos los juegos</h2><select data-cambio="jornada" style="width:auto">${jornadas.map(j =>
    `<option value="${j}" ${j === st.jornadaAdmin ? 'selected' : ''}>Jornada ${j} · ${etiquetaJornada(ps.filter(p => p.jornada === j), iv)}${ps.filter(p => p.jornada === j).every(p => p.estado === 'jugado') ? ' ✓' : ''}</option>`).join('')}</select></div>`;
  const malas = ps.filter(p => !fechaPartidoOk(p.fecha));
  const avisoFechas = malas.length ? `<div class="card" style="border-color:#f5c518"><b>⚠️ Fechas con el año mal escrito:</b>
    ${malas.map(p => `<div style="font-size:14px;margin-top:4px">Jornada ${p.jornada}: ${esc(eq.get(p.local_id)?.nombre)} vs ${esc(eq.get(p.visita_id)?.nombre)} · dice ${esc(p.fecha)}</div>`).join('')}
    <div class="muted" style="font-size:13px;margin-top:6px">Ábrelo con "Fecha, estado y notas" y corrige el año.</div></div>` : '';
  return flyers + avisoFechas + cabPend + panelAmistosos(t) + selJ + enJ.map(p => {
    const L = eq.get(p.local_id), V = eq.get(p.visita_id);
    const evs = D().eventos.filter(e => e.partido_id === p.id);
    const goles = evs.filter(e => e.tipo === 'gol').length, tarj = evs.length - goles;
    return `<div class="card">
      <div class="fila" style="justify-content:center;font-weight:600;gap:12px">
        <span style="flex:1;text-align:right;min-width:90px">${esc(L?.nombre)}</span>
        <span class="marcador">${p.estado === 'jugado' ? marcadorHTML(p) : 'vs'}</span>
        <span style="flex:1;min-width:90px">${esc(V?.nombre)}</span></div>
      <div class="muted" style="text-align:center;font-size:13px;margin:4px 0 8px">${chipIV(iv.get(p.id))} ${fmtFecha(p.fecha)} ${fmtHora(p.hora)} · ${p.estado}${evs.length ? ` · ${goles} goles y ${tarj} tarjetas capturados` : ''}</div>
      <div class="fila" style="justify-content:center">${p.estado === 'jugado' && p.goles_local != null && Number(p.goles_local) === Number(p.goles_visita) && !ganadorPenales(p) ? '<div class="muted" style="width:100%;text-align:center;color:#f5c518">⚠️ Empate sin penales capturados: cuenta 1 pt a cada uno hasta que se capturen.</div>' : ''}${p.estado === 'jugado' ? '' : `<a class="btn sec" href="#/cedula/${p.id}">📝 Crear cédula</a>`}<button class="btn" data-act="capturar" data-id="${p.id}">${p.estado === 'jugado' ? 'Corregir resultado' : 'Capturar resultado'}</button>
        <button class="btn sec chico" data-act="detalles" data-id="${p.id}">${st.abierto === p.id ? 'Ocultar' : 'Fecha, estado y notas'}</button>
        ${db.rol === 'admin' ? `<button class="btn peligro chico" data-act="borrar-partido" data-id="${p.id}">Borrar</button>` : ''}</div>
      ${st.abierto === p.id ? formPartido(p, L, V) : ''}
    </div>`;
  }).join('');
}

// Formulario de marcador, fecha, hora, estado y notas de un partido (también de los amistosos).
function formPartido(p, L, V) {
  return `<form data-form="resultado" data-id="${p.id}" style="margin-top:10px">
        <div class="form-grid">
          <div class="campo"><label>Goles ${esc(L?.nombre)}</label><input name="goles_local" type="number" min="0" value="${p.goles_local ?? ''}"></div>
          <div class="campo"><label>Goles ${esc(V?.nombre)}</label><input name="goles_visita" type="number" min="0" value="${p.goles_visita ?? ''}"></div>
          <div class="campo"><label>Penales ${esc(L?.nombre)} (solo si empataron)</label><input name="penales_local" type="number" min="0" value="${p.penales_local ?? ''}"></div>
          <div class="campo"><label>Penales ${esc(V?.nombre)} (solo si empataron)</label><input name="penales_visita" type="number" min="0" value="${p.penales_visita ?? ''}"></div>
          <div class="campo"><label>Fecha</label><input name="fecha" type="date" min="2024-01-01" max="2099-12-31" value="${esc(p.fecha || '')}"></div>
          <div class="campo"><label>Hora</label><input name="hora" type="time" value="${esc(p.hora || '')}"></div>
          <div class="campo"><label>Estado</label><select name="estado">${['programado', 'jugado', 'suspendido'].map(s => `<option ${s === p.estado ? 'selected' : ''}>${s}</option>`).join('')}</select></div>
          <div class="campo"><label>Notas</label><input name="notas" value="${esc(p.notas || '')}" placeholder="Ej. ganado por default"></div>
        </div><div class="fila"><button class="btn chico" type="submit">Guardar</button><button class="btn sec chico" type="button" data-act="cancelar-form">Cancelar</button></div></form>`;
}

// ----- Partidos amistosos (cualquier liga; rivales de cualquier torneo) -----
function panelAmistosos(t) {
  const eqT = mapa(D().equipos);
  const ams = amistososDe(t.id);
  const opts = sel => D().torneos.map(tr => {
    const es = equiposDe(tr.id); if (!es.length) return '';
    return `<optgroup label="${esc(tr.nombre)}">${es.map(e => `<option value="${e.id}" ${e.id === sel ? 'selected' : ''}>${esc(e.nombre)}</option>`).join('')}</optgroup>`;
  }).join('');
  const propios = equiposDe(t.id);
  const lista = ams.map(p => {
    const L = eqT.get(p.local_id), V = eqT.get(p.visita_id);
    const jugado = p.estado === 'jugado' && p.goles_local != null;
    return `<div style="padding:10px 0;border-bottom:1px solid var(--borde)">
      <div class="fila entre"><div><b>${esc(L?.nombre || '¿?')}</b> ${jugado ? `<b>${marcadorHTML(p)}</b>` : 'vs'} <b>${esc(V?.nombre || '¿?')}</b>
        <div class="muted" style="font-size:13px">Amistoso · ${fmtFecha(p.fecha)} ${fmtHora(p.hora)}${p.cancha ? ' · ' + esc(p.cancha) : ''} · ${p.estado}</div></div>
      <div class="fila"><button class="btn sec chico" data-act="detalles" data-id="${p.id}">${st.abierto === p.id ? 'Ocultar' : 'Marcador y fecha'}</button>
        ${db.rol === 'admin' ? `<button class="btn peligro chico" data-act="borrar-partido" data-id="${p.id}">Borrar</button>` : ''}</div></div>
      ${st.abierto === p.id ? formPartido(p, L, V) : ''}</div>`;
  }).join('');
  return `<div class="card"><h2 style="margin-top:0">Partidos amistosos</h2>
    <p class="muted" style="margin-top:0">No cuentan para la tabla, el goleo, las multas ni las suspensiones. El rival puede ser de cualquier liga. Salen en el flyer "Partidos amistosos".</p>
    ${lista || '<p class="muted">Todavía no hay amistosos.</p>'}
    ${db.rol === 'admin' ? `<form data-form="amistoso" style="margin-top:12px"><div class="form-grid">
      <div class="campo"><label>Local</label><select name="local_id" required>${opts(propios[0]?.id)}</select></div>
      <div class="campo"><label>Visitante</label><select name="visita_id" required>${opts(propios[1]?.id)}</select></div>
      <div class="campo"><label>Fecha</label><input name="fecha" type="date" required min="2024-01-01" max="2099-12-31"></div>
      <div class="campo"><label>Hora</label><input name="hora" type="time"></div>
      <div class="campo"><label>Cancha</label><input name="cancha" value="${esc(t.sede || '')}"></div>
    </div><button class="btn" type="submit">Agregar amistoso</button></form>` : ''}</div>`;
}

function abrirCaptura(id) {
  const p = D().partidos.find(x => x.id === id);
  const c = {};
  D().eventos.filter(e => e.partido_id === id).forEach(e => { (c[e.jugador_id] ||= { gol: 0, amarilla: 0, roja: 0, azul: 0 })[e.tipo]++; });
  const golesEv = eqId => D().eventos.filter(e => e.partido_id === id && e.tipo === 'gol' && e.equipo_id === eqId).length;
  const manual = p.estado === 'jugado' && (Number(p.goles_local) !== golesEv(p.local_id) || Number(p.goles_visita) !== golesEv(p.visita_id));
  st.cap = { id, c, base: JSON.parse(JSON.stringify(c)), manual, gl: p.goles_local ?? 0, gv: p.goles_visita ?? 0,
    pl: p.penales_local ?? '', pv: p.penales_visita ?? '' };
  window.scrollTo?.(0, 0);
}

function marcadorCaptura(p) {
  const cap = st.cap;
  if (cap.manual) return [Number(cap.gl) || 0, Number(cap.gv) || 0];
  const suma = eqId => jugadoresDe(eqId).reduce((a, j) => a + (cap.c[j.id]?.gol || 0), 0);
  return [suma(p.local_id), suma(p.visita_id)];
}

function pantallaCaptura() {
  const p = D().partidos.find(x => x.id === st.cap.id);
  if (!p) { st.cap = null; return ''; }
  const eq = mapa(D().equipos);
  const [gl, gv] = marcadorCaptura(p);
  const columna = eqId => {
    const js = jugadoresDe(eqId).filter(j => j.activo !== false || st.cap.c[j.id]);
    return `<div class="card"><h3 style="margin-top:0">${esc(eq.get(eqId)?.nombre)}</h3>
      ${js.length ? `<div class="tabla-wrap"><table class="cap-tabla"><thead><tr><th class="izq">Jugador</th><th>⚽ Goles</th><th><span class="tarjeta amarilla"></span></th><th><span class="tarjeta roja"></span></th><th><span class="tarjeta azul"></span></th></tr></thead><tbody>
      ${js.map(j => { const v = st.cap.c[j.id] || {}; return `<tr><td class="izq"><span class="muted">${j.numero ?? ''}</span> ${esc(j.nombre)}</td>
        ${TIPOS.map(tp => `<td><div class="paso"><button type="button" data-act="cap-menos" data-id="${j.id}" data-tipo="${tp}" ${(v[tp] || 0) <= (esPresidente() ? 0 : (st.cap.base[j.id]?.[tp] || 0)) ? 'disabled' : ''}>−</button>
          <b class="${v[tp] ? 'con' : ''}">${v[tp] || 0}</b><button type="button" data-act="cap-mas" data-id="${j.id}" data-tipo="${tp}">+</button></div></td>`).join('')}</tr>`; }).join('')}
      </tbody></table></div>` : '<p class="muted">Este equipo no tiene jugadores registrados.</p>'}</div>`;
  };
  return `<div class="card cap-cab">
      <div class="muted" style="text-align:center">Jornada ${p.jornada} · ${fmtFecha(p.fecha)} ${fmtHora(p.hora)}</div>
      <div class="cap-marcador"><span>${esc(eq.get(p.local_id)?.nombre)}</span>
        ${st.cap.manual ? `<input class="num" type="number" min="0" value="${gl}" data-cambio="cap-gl"> – <input class="num" type="number" min="0" value="${gv}" data-cambio="cap-gv">`
          : `<b>${gl} – ${gv}</b>`}<span>${esc(eq.get(p.visita_id)?.nombre)}</span></div>
      <label style="display:flex;gap:6px;justify-content:center;align-items:center;margin:6px 0 0"><input type="checkbox" data-act="cap-manual" ${st.cap.manual ? 'checked' : ''}> Ajustar marcador a mano (default o autogol)</label>
      ${gl === gv ? `<div class="cap-penales"><b>Empate: tanda de penales</b>
        <div class="cap-marcador"><span>${esc(eq.get(p.local_id)?.nombre)}</span>
          <input class="num" type="number" min="0" value="${esc(st.cap.pl)}" data-cambio="cap-pl"> – <input class="num" type="number" min="0" value="${esc(st.cap.pv)}" data-cambio="cap-pv">
          <span>${esc(eq.get(p.visita_id)?.nombre)}</span></div>
        <div class="muted" style="font-size:13px">El ganador en penales suma ${PTS_PENALES.ganador} pts y el perdedor ${PTS_PENALES.perdedor} pt. Los penales no cuentan como goles.</div></div>` : ''}
    </div>
    <div class="cap-cols">${columna(p.local_id)}${columna(p.visita_id)}</div>
    <div class="fila" style="justify-content:center;margin:10px 0 20px"><button class="btn" data-act="cap-guardar">Guardar resultado</button><button class="btn sec" data-act="cap-cancelar">Cancelar</button></div>
    <p class="muted" style="text-align:center;font-size:13px">Cada tarjeta genera su multa; la roja o la segunda amarilla generan 1 partido de suspensión.${esPresidente() ? '' : '<br>Puedes agregar goles y tarjetas; para quitar algo que ya estaba guardado, pídeselo al presidente.'}</p>`;
}

// Registra un gol o tarjeta, con su multa y suspensión automática.
async function registrarEvento(p, j, tipo) {
  const [ev] = await insertar('eventos', { partido_id: p.id, jugador_id: j.id, equipo_id: j.equipo_id, tipo });
  if (tipo === 'gol' || db.faltaMigracion) return null;
  const tor = D().torneos.find(x => x.id === D().equipos.find(e => e.id === j.equipo_id)?.torneo_id);
  const monto = Number(tor?.['multa_' + tipo] ?? 0);
  const fecha = p.fecha || hoyISO();
  if (monto) await insertar('pagos', { jugador_id: j.id, evento_id: ev.id, concepto: 'multa', monto, pagado: false, fecha, notas: 'Tarjeta ' + tipo });
  const amarillas = D().eventos.filter(x => x.partido_id === p.id && x.jugador_id === j.id && x.tipo === 'amarilla').length;
  const motivo = tipo === 'roja' ? 'Tarjeta roja' : (tipo === 'amarilla' && amarillas === 2 ? 'Doble amarilla' : null);
  if (motivo && !D().suspensiones.some(s => s.jugador_id === j.id && s.partido_id === p.id && s.motivo === motivo)) {
    await insertar('suspensiones', { jugador_id: j.id, partido_id: p.id, partidos: 1, fecha, motivo });
  }
  return motivo;
}

async function guardarCaptura() {
  const p = D().partidos.find(x => x.id === st.cap.id);
  const [gl, gv] = marcadorCaptura(p);
  const [pl, pv] = leerPenales(gl, gv, st.cap.pl, st.cap.pv);
  if (gl === gv && pl == null && !confirm('Quedó empatado y no capturaste los penales. ¿Guardar así? (cuenta 1 punto a cada equipo hasta que captures la tanda)')) return;
  if (pl != null && db.falta010) throw new Error('Para guardar penales falta correr supabase/migracion-010-penales.sql en Supabase.');
  const js = [...jugadoresDe(p.local_id), ...jugadoresDe(p.visita_id)];
  const avisos = [];
  for (const j of js) {
    for (const tipo of TIPOS) {
      const ex = D().eventos.filter(e => e.partido_id === p.id && e.jugador_id === j.id && e.tipo === tipo);
      const quiero = st.cap.c[j.id]?.[tipo] || 0;
      for (let k = ex.length; k < quiero; k++) { const m = await registrarEvento(p, j, tipo); if (m) avisos.push(`${j.nombre}: ${m}`); }
      if (quiero < ex.length) await borrar('eventos', ex.slice(quiero).map(e => e.id));
    }
    const v = st.cap.c[j.id] || {};
    const quitar = D().suspensiones.filter(s => s.jugador_id === j.id && s.partido_id === p.id &&
      ((s.motivo === 'Tarjeta roja' && !v.roja) || (s.motivo === 'Doble amarilla' && (v.amarilla || 0) < 2)));
    if (quitar.length) await borrar('suspensiones', quitar.map(s => s.id));
  }
  await actualizar('partidos', p.id, { goles_local: gl, goles_visita: gv, estado: 'jugado', ...(db.falta010 ? {} : { penales_local: pl, penales_visita: pv }) });
  st.cap = null;
  toast(`Resultado guardado: ${gl} – ${gv}${pl != null ? ` (pen. ${pl}-${pv})` : ''}${avisos.length ? ' · Suspensiones: ' + avisos.join(', ') : ''}`);
}

// ----- Panel del capitán: todo sobre su equipo (solo lectura) -----
function vistaCapitan(pest = '') {
  const e = D().equipos.find(x => x.id === db.equipoId);
  const cab = `<div class="fila entre"><h1>Mi equipo${e ? ': ' + esc(e.nombre) : ''} <span class="badge">Capitán</span></h1></div>${pest}`;
  if (!e) return cab + `<div class="card vacio">Tu usuario todavía no tiene un equipo asignado. Pídele al presidente que te lo asigne en el Panel de control.</div>`;
  const t = D().torneos.find(x => x.id === e.torneo_id);
  document.body.dataset.tema = ramaDe(t);
  const fem = ramaDe(t) === 'femenil';
  const eqs = equiposDe(t.id), eq = mapa(eqs);
  const ps = partidosDe(t.id).filter(p => p.estado !== 'borrador');
  const tabla = tablaPosiciones(t, eqs, ps);
  const pos = tabla.findIndex(f => f.equipo.id === e.id), yo = tabla[pos];
  const js = jugadoresDe(e.id);
  const activos = js.filter(j => j.activo !== false);
  const info = activos.map(j => ({ j, ep: estadoPagos(j), pj: puedeJugar(j), tj: { gol: 0, amarilla: 0, roja: 0, azul: 0 } }));
  D().eventos.forEach(ev => { const x = info.find(i => i.j.id === ev.jugador_id); if (x) x.tj[ev.tipo]++; });
  const sinReg = info.filter(x => !x.ep.registro);
  const pgEq = D().pagos.filter(g => g.equipo_id === e.id && !g.jugador_id);
  const debeEq = pgEq.filter(g => !g.pagado).reduce((a, g) => a + Number(g.monto), 0);
  const debeJug = info.reduce((a, x) => a + x.ep.adeudo, 0) + sinReg.length * 0;
  const cuotaReg = Number(t.cuota_registro ?? 50);
  const faltaReg = sinReg.filter(x => !x.ep.pendientes.some(g => g.concepto === 'registro')).length * cuotaReg;
  const pueden = info.filter(x => x.pj.ok).length;
  const $ = n => '$' + Number(n).toLocaleString('es-MX');
  const cifra = (v, txt, mal) => `<div><b style="${mal ? 'color:#ffb3b3' : ''}">${v}</b><span>${txt}</span></div>`;
  const resumen = `<div class="card perfil-cifras cap-cifras">${cifra(yo ? pos + 1 + '°' : '—', 'Lugar en la tabla')}${cifra(yo?.pts ?? 0, 'Puntos')}
    ${cifra(activos.length, 'Jugadores')}${cifra(pueden, 'Pueden jugar')}${cifra(sinReg.length, 'Sin registro pagado', sinReg.length)}${cifra($(debeEq + debeJug + faltaReg), 'Adeudo total', debeEq + debeJug + faltaReg)}</div>`;
  const CONC = { registro: 'Registro', inscripcion: 'Inscripción', arbitraje: 'Arbitraje', multa: 'Multa', fianza: 'Fianza', otro: 'Otro' };
  const lineaPago = g => `<tr><td class="izq">${CONC[g.concepto] || g.concepto}${g.notas ? ` <span class="muted">· ${esc(g.notas)}</span>` : ''}</td><td>${$(g.monto)}</td><td>${esc(g.fecha ? fmtFecha(g.fecha) : '')}</td><td>${g.pagado ? '<b style="color:#3fe39b">Pagado</b>' : '<b style="color:#ffd166">Pendiente</b>'}</td></tr>`;
  const pagosEquipo = `<div class="card"><h2 style="margin-top:0">Pagos del equipo</h2>
    ${pgEq.length ? `<div class="tabla-wrap"><table><thead><tr><th class="izq">Concepto</th><th>Monto</th><th>Fecha</th><th>Estado</th></tr></thead><tbody>${pgEq.map(lineaPago).join('')}</tbody></table></div>` : '<p class="muted">No hay cargos del equipo (fianza, inscripción, arbitraje).</p>'}
    <p style="margin:8px 0 0">Adeudo del equipo: <b>${debeEq ? $(debeEq) : 'ninguno'}</b></p></div>`;
  const filas = info.sort((a, b) => (a.j.numero ?? 999) - (b.j.numero ?? 999)).map(x => {
    const debe = x.ep.pendientes.map(g => `${CONC[g.concepto] || g.concepto}${g.notas && g.concepto === 'multa' ? ' (' + esc(g.notas.replace(/^Tarjeta /, '')) + ')' : ''} ${$(g.monto)}`);
    if (!x.ep.registro && !x.ep.pendientes.some(g => g.concepto === 'registro')) debe.unshift(`Registro ${$(cuotaReg)}`);
    return `<tr><td>${x.j.numero ?? ''}</td><td class="izq">${esc(x.j.nombre)}</td>
      <td>${x.ep.registro ? '<span style="color:#3fe39b">Pagado</span>' : '<span style="color:#ffd166">Pendiente</span>'}</td>
      <td class="izq" style="font-size:13px">${debe.length ? debe.join('<br>') : '<span class="muted">—</span>'}</td>
      <td>${x.tj.gol}</td><td>${x.tj.amarilla}</td><td>${x.tj.roja}</td><td>${x.tj.azul}</td>
      <td class="izq" style="font-size:13px">${x.pj.ok ? '<b style="color:#3fe39b">Sí</b>' : `<b style="color:#ffb3b3">No</b> <span class="muted">${esc(x.pj.motivos.join(', '))}</span>`}</td></tr>`;
  }).join('');
  const alta = `<div class="card"><h2 style="margin-top:0">Dar de alta ${fem ? 'jugadoras' : 'jugadores'}</h2>
    <p class="muted" style="margin-top:0;font-size:13px">Registra a cada ${fem ? 'jugadora' : 'jugador'} con su fecha de nacimiento o CURP (la liga es de 11 a 17 años y solo puede haber ${fem ? 'una' : 'uno'} de 17 en la cancha).
      Una vez dado de alta ya no se puede borrar ni cambiar desde aquí; si hay un error, avísale a la mesa de control. Para poder jugar falta pagar el registro con tesorería.</p>
    <form data-form="jugador" data-equipo="${e.id}"><div class="form-grid">
      <div class="campo"><label>Nombre completo</label><input name="nombre" required></div>
      <div class="campo"><label>Número de playera</label><input name="numero" type="number" min="0"></div>
      <div class="campo"><label>Fecha de nacimiento</label><input name="fecha_nac" type="date" required></div>
      <div class="campo"><label>CURP (opcional)</label><input name="curp" maxlength="18" style="text-transform:uppercase"></div>
    </div><div class="fila"><button class="btn" type="submit">Dar de alta</button><button class="btn sec" type="button" data-act="cancelar-form">Cancelar</button></div></form>
    <p class="muted" style="font-size:12px;margin:8px 0 0">La fecha de nacimiento y la CURP son privadas: solo las ve la mesa de control y tú.</p></div>`;
  const jugadores = `<div class="card"><h2 style="margin-top:0">${fem ? 'Jugadoras' : 'Jugadores'}</h2>
    <p class="muted" style="margin-top:0;font-size:13px">Para jugar se necesita el registro pagado y no deber multas de amarilla o roja. Las azules no impiden jugar.</p>
    ${filas ? `<div class="tabla-wrap"><table><thead><tr><th>#</th><th class="izq">Jugador</th><th>Registro</th><th class="izq">Debe</th><th>⚽</th><th><span class="tarjeta amarilla"></span></th><th><span class="tarjeta roja"></span></th><th><span class="tarjeta azul"></span></th><th class="izq">¿Puede jugar?</th></tr></thead><tbody>${filas}</tbody></table></div>` : '<p class="muted">Sin jugadores registrados.</p>'}</div>`;
  const goleo = info.filter(x => x.tj.gol).sort((a, b) => b.tj.gol - a.tj.gol).slice(0, 10);
  const goleadores = `<div class="card"><h2 style="margin-top:0">Goleadores del equipo</h2>
    ${goleo.length ? `<table><tbody>${goleo.map((x, i) => `<tr><td>${i + 1}</td><td class="izq">${esc(x.j.nombre)}</td><td><b>${x.tj.gol}</b></td></tr>`).join('')}</tbody></table>` : '<p class="muted">Todavía sin goles.</p>'}</div>`;
  const misPs = ps.filter(p => p.local_id === e.id || p.visita_id === e.id);
  const prox = misPs.filter(p => p.estado === 'programado' && (!p.fecha || p.fecha >= hoyISO())).sort((a, b) => String(a.fecha || '9').localeCompare(String(b.fecha || '9'))).slice(0, 3);
  const jug = misPs.filter(p => p.estado === 'jugado').sort((a, b) => b.jornada - a.jornada);
  const partidos = `<div class="card"><h2 style="margin-top:0">Próximos partidos</h2>${prox.length ? prox.map(p => filaPartido(p, eq)).join('') : '<p class="muted">No hay partidos programados.</p>'}
    <h2>Resultados</h2>${jug.length ? jug.map(p => filaPartido(p, eq)).join('') : '<p class="muted">Todavía no hay resultados.</p>'}
    ${yo ? `<p class="muted" style="font-size:13px">PJ ${yo.pj} · G ${yo.g} · E ${yo.e} · P ${yo.p} · GF ${yo.gf} · GC ${yo.gc} · Dif ${yo.dif}</p>` : ''}</div>`;
  return cab + resumen + `<div class="cap-dos">${partidos}${goleadores}</div>` + alta + jugadores + pagosEquipo
    + `<p class="muted" style="font-size:13px;text-align:center">Para pagos o correcciones, acude con la mesa de control. Esta vista es solo de consulta.</p>`;
}

// ----- Adeudos de toda la liga: presidente y tesorería pueden quitarlos; secretario, vocales y capitanes solo consultan -----
function admAdeudos(t) {
  const eqs = equiposDe(t.id);
  const CONC = { registro: 'Registro', inscripcion: 'Inscripción', arbitraje: 'Arbitraje', multa: 'Multa', fianza: 'Fianza', otro: 'Otro' };
  const cuota = Number(t.cuota_registro ?? 50);
  const $ = n => '$' + Number(n).toLocaleString('es-MX');
  const filtro = st.adeudoEq || '';
  const cobra = db.rol === 'admin' || db.rol === 'finanzas';
  const acciones = r => !cobra ? '' : `<td class="adeudo-acc">${r.pagoId
      ? `<button class="btn chico" data-act="adeudo-pagado" data-id="${r.pagoId}">✓ Pagó</button>${db.rol === 'admin' ? ` <button class="btn sec chico" data-act="adeudo-quitar" data-id="${r.pagoId}">Quitar</button>` : ''}`
      : `<button class="btn chico" data-act="adeudo-registro" data-id="${r.jugadorId}">✓ Pagó</button>`}</td>`;
  const renglones = [];
  for (const e of eqs) {
    if (filtro && e.id !== filtro) continue;
    D().pagos.filter(g => g.equipo_id === e.id && !g.jugador_id && !g.pagado)
      .forEach(g => renglones.push({ e, quien: 'Equipo', concepto: CONC[g.concepto] || g.concepto, det: g.notas || '', monto: Number(g.monto), fecha: g.fecha, tipo: g.concepto, pagoId: g.id }));
    for (const j of jugadoresDe(e.id).filter(x => x.activo !== false)) {
      const ep = estadoPagos(j);
      ep.pendientes.forEach(g => renglones.push({ e, quien: j.nombre, num: j.numero, concepto: CONC[g.concepto] || g.concepto,
        det: g.notas || '', monto: Number(g.monto), fecha: g.fecha, tipo: g.concepto, pagoId: g.id }));
      if (!ep.registro && !ep.pendientes.some(g => g.concepto === 'registro'))
        renglones.push({ e, quien: j.nombre, num: j.numero, concepto: 'Registro', det: 'sin pagar', monto: cuota, fecha: '', tipo: 'registro', jugadorId: j.id });
    }
  }
  const total = renglones.reduce((a, r) => a + r.monto, 0);
  const porTipo = {};
  renglones.forEach(r => { const k = r.tipo === 'multa' ? (/(amarilla|roja|azul)/i.exec(r.det)?.[1]?.toLowerCase() ? 'Multa ' + /(amarilla|roja|azul)/i.exec(r.det)[1].toLowerCase() : 'Multa') : r.concepto; porTipo[k] = (porTipo[k] || 0) + r.monto; });
  const porEq = eqs.map(e => ({ e, m: renglones.filter(r => r.e.id === e.id).reduce((a, r) => a + r.monto, 0) })).filter(x => x.m);
  const resumen = `<div class="card"><div class="fila entre"><h2 style="margin:0">Adeudos ${filtro ? 'de ' + esc(eqs.find(e => e.id === filtro)?.nombre) : 'de toda la liga'}: ${$(total)}</h2>
      <select data-cambio="adeudo-eq" style="max-width:260px"><option value="">Todos los equipos</option>${eqs.map(e => `<option value="${e.id}" ${e.id === filtro ? 'selected' : ''}>${esc(e.nombre)}</option>`).join('')}</select></div>
    <div class="fila" style="gap:16px;margin-top:8px;font-size:14px">${Object.entries(porTipo).map(([k, v]) => `<span>${esc(k)}: <b>${$(v)}</b></span>`).join('') || '<span class="muted">Nadie debe nada.</span>'}</div>
    ${!filtro && porEq.length ? `<div class="fila muted" style="gap:16px;margin-top:6px;font-size:13px">${porEq.sort((a, b) => b.m - a.m).map(x => `<span>${esc(x.e.nombre)}: <b>${$(x.m)}</b></span>`).join('')}</div>` : ''}
    <p class="muted" style="font-size:13px;margin:8px 0 0">${cobra ? '“✓ Pagó” marca el adeudo como pagado (queda en su historial). ' + (db.rol === 'admin' ? '“Quitar” borra el cargo por completo (para cargos puestos por error o perdonados).' : '') : 'Solo consulta. Los pagos los registra el presidente o tesorería.'}</p></div>`;
  const quienes = eqs.filter(e => !filtro || e.id === filtro).map(e => `<optgroup label="${esc(e.nombre)}"><option value="e:${e.id}">${esc(e.nombre)} (equipo)</option>${
    jugadoresDe(e.id).filter(x => x.activo !== false).map(j => `<option value="j:${j.id}">${j.numero != null ? j.numero + ' · ' : ''}${esc(j.nombre)}</option>`).join('')}</optgroup>`).join('');
  const nuevo = !cobra ? '' : `<div class="card"><h3 style="margin-top:0">Registrar adeudo</h3>
    <form data-form="adeudo-nuevo"><div class="form-grid">
      <div class="campo"><label>¿Quién debe?</label><select name="quien" required>${quienes}</select></div>
      <div class="campo"><label>Concepto</label><select name="concepto">${['multa', 'arbitraje', 'inscripcion', 'fianza', 'registro', 'otro'].map(k => `<option value="${k}">${CONC[k]}</option>`).join('')}</select></div>
      <div class="campo"><label>Monto ($)</label><input name="monto" type="number" min="1" required></div>
      <div class="campo"><label>Notas</label><input name="notas" placeholder="Ej. tarjeta amarilla J8"></div>
      <div class="campo"><label>&nbsp;</label><button class="btn chico" type="submit">Registrar adeudo</button></div>
    </div></form>${filtro ? '' : '<p class="muted" style="font-size:12px;margin:6px 0 0">Tip: elige un equipo arriba para ver solo a sus jugadores en la lista.</p>'}</div>`;
  if (!renglones.length) return resumen + nuevo;
  const grupos = eqs.filter(e => renglones.some(r => r.e.id === e.id));
  return resumen + nuevo + grupos.map(e => {
    const rs = renglones.filter(r => r.e.id === e.id).sort((a, b) => (a.quien === 'Equipo' ? -1 : 0) - (b.quien === 'Equipo' ? -1 : 0) || (a.num ?? 999) - (b.num ?? 999) || a.quien.localeCompare(b.quien, 'es'));
    return `<div class="card"><div class="fila entre"><h3 class="eq-titulo" style="font-size:20px">${esc(e.nombre)}</h3><b>${$(rs.reduce((a, r) => a + r.monto, 0))}</b></div>
      <div class="tabla-wrap"><table><thead><tr><th class="izq">Quién</th><th class="izq">Concepto</th><th class="izq">Detalle</th><th>Monto</th><th>Desde</th>${cobra ? '<th></th>' : ''}</tr></thead><tbody>
      ${rs.map(r => `<tr><td class="izq">${r.num != null ? `<span class="muted">${r.num}</span> ` : ''}${r.quien === 'Equipo' ? '<b>Equipo</b>' : esc(r.quien)}</td><td class="izq">${esc(r.concepto)}</td>
        <td class="izq muted">${esc(r.det)}</td><td><b style="color:#ffd166">${$(r.monto)}</b></td><td>${r.fecha ? fmtFecha(r.fecha) : '—'}</td>${acciones(r)}</tr>`).join('')}</tbody></table></div></div>`;
  }).join('');
}

// ----- Panel de control: usuarios de la mesa de control -----
const CARGOS = { Presidente: 'admin', Secretario: 'captura', 'Tesorero(a)': 'finanzas', Vocal: 'captura', 'Capitán': 'capitan', Otro: 'captura' };
const ROL_TXT = { admin: 'Administrador (todo)', finanzas: 'Finanzas (pagos, registro, fianzas, credenciales)', captura: 'Captura de resultados', capitan: 'Capitán (solo ve su equipo)' };
const opEquipos = sel => D().torneos.map(t => `<optgroup label="${esc(t.nombre)}">${equiposDe(t.id).map(e => `<option value="${e.id}" ${e.id === sel ? 'selected' : ''}>${esc(e.nombre)}</option>`).join('')}</optgroup>`).join('');

function cargarUsuarios() {
  st.usuarios = { cargando: true, lista: [] };
  usuarios('listar').then(r => { st.usuarios = { lista: r.usuarios, yo: r.yo }; })
    .catch(e => { st.usuarios = { lista: [], error: e.message }; })
    .finally(() => { if (st.tabAdmin === 'usuarios') render(); });
}

function admUsuarios() {
  if (db.modo === 'demo') return `<div class="card vacio">El panel de control de usuarios funciona cuando la página está conectada a Supabase.</div>`;
  if (!st.usuarios) cargarUsuarios();
  const u = st.usuarios;
  const nuevo = st.uNuevo || { cargo: 'Tesorero(a)' };
  const orden = ['Presidente', 'Secretario', 'Tesorero(a)', 'Vocal', 'Otro', 'Capitán'];
  const lista = [...u.lista].sort((a, b) => ((orden.indexOf(a.cargo) + 1) || 9) - ((orden.indexOf(b.cargo) + 1) || 9) || String(a.nombre).localeCompare(String(b.nombre), 'es'));
  const opRol = sel => Object.entries(ROL_TXT).map(([k, v]) => `<option value="${k}" ${k === sel ? 'selected' : ''}>${v}</option>`).join('');
  const opCargo = sel => Object.keys(CARGOS).map(k => `<option ${k === sel ? 'selected' : ''}>${k}</option>`).join('');
  const filas = lista.map(x => {
    const soyYo = x.user_id === u.yo;
    return `<tr><td class="izq"><b>${esc(x.nombre || '—')}</b>${soyYo ? ' <span class="badge">tú</span>' : ''}<br><span class="muted" style="font-size:13px">${esc(x.email)}</span></td>
      <td><select data-cambio="u-cargo" data-id="${x.user_id}">${opCargo(x.cargo)}</select></td>
      <td><select data-cambio="u-rol" data-id="${x.user_id}" ${soyYo ? 'disabled' : ''}>${opRol(x.rol)}</select>
        ${x.rol === 'capitan' ? `<select data-cambio="u-equipo" data-id="${x.user_id}" style="margin-top:4px"><option value="">— Sin equipo —</option>${opEquipos(x.equipo_id)}</select>` : ''}</td>
      <td class="muted" style="font-size:13px">${x.ultimo_acceso ? fmtFecha(x.ultimo_acceso.slice(0, 10)) : 'Nunca'}</td>
      <td class="fila" style="flex-wrap:nowrap"><button class="btn sec chico" data-act="u-pass" data-id="${x.user_id}">Contraseña</button>
        ${soyYo ? '' : `<button class="btn peligro chico" data-act="u-quitar" data-id="${x.user_id}" data-nombre="${esc(x.nombre || x.email)}">Quitar acceso</button>`}</td></tr>
      ${st.passDe === x.user_id ? `<tr><td colspan="5"><form data-form="u-pass" data-id="${x.user_id}" class="fila">
        <input name="password" type="password" minlength="8" required autocomplete="new-password" placeholder="Nueva contraseña (mínimo 8)" style="max-width:260px">
        <button class="btn chico" type="submit">Guardar contraseña</button><button class="btn sec chico" type="button" data-act="u-pass" data-id="">Cancelar</button></form></td></tr>` : ''}`;
  }).join('');
  return `<div class="card"><div class="fila entre"><h2 style="margin:0">Mesa de control</h2><button class="btn sec chico" data-act="u-recargar">Actualizar</button></div>
      <p class="muted">Mesa de control y capitanes. Cada quien entra en <b>Iniciar sesión</b> con su correo y contraseña, y solo ve lo que le toca según su rol.</p>
      ${u.cargando ? '<p class="muted">Cargando usuarios…</p>' : u.error ? `<div class="card" style="border-color:#f5c518">${esc(u.error)}</div>`
      : `<div class="tabla-wrap"><table><thead><tr><th class="izq">Integrante</th><th>Cargo</th><th>Rol (qué puede hacer)</th><th>Último acceso</th><th></th></tr></thead><tbody>${filas}</tbody></table></div>`}
    </div>
    <div class="card"><h2 style="margin-top:0">Dar de alta un usuario</h2>
      <form data-form="u-crear"><div class="form-grid">
        <div class="campo"><label>Nombre</label><input name="nombre" required placeholder="Ej. Ana López" value="${esc(nuevo.nombre || '')}"></div>
        <div class="campo"><label>Cargo</label><select name="cargo" data-cambio="u-cargo-nuevo">${opCargo(nuevo.cargo)}</select></div>
        <div class="campo"><label>Rol</label><select name="rol" id="u-rol-nuevo" data-cambio="u-rol-nuevo">${opRol(CARGOS[nuevo.cargo])}</select></div>
        <div class="campo" id="u-equipo-campo" ${CARGOS[nuevo.cargo] === 'capitan' ? '' : 'hidden'}><label>Equipo del capitán</label><select name="equipo_id"><option value="">— Elige —</option>${opEquipos(nuevo.equipo)}</select></div>
        <div class="campo"><label>Correo</label><input name="email" type="email" required autocomplete="off"></div>
        <div class="campo"><label>Contraseña (mínimo 8)</label><input name="password" type="password" minlength="8" required autocomplete="new-password"></div>
      </div><div class="fila"><button class="btn" type="submit">Dar de alta</button><button class="btn sec" type="button" data-act="cancelar-form">Cancelar</button></div>
      <p class="muted" style="font-size:13px">Pásale su contraseña en persona. Después la puedes cambiar aquí mismo con el botón "Contraseña".</p></form></div>`;
}

// ----- Respaldo -----
function admRespaldo() {
  return `<div class="card"><h2 style="margin-top:0">Respaldo</h2>
    <p class="muted">Descarga un archivo con todos los datos. Sirve como copia de seguridad y para pasar los datos del modo demo a Supabase.</p>
    <div class="fila"><button class="btn" data-act="exportar">Descargar respaldo (.json)</button>
    <label class="btn sec" style="margin:0;color:var(--verde)">Importar respaldo<input type="file" accept=".json,application/json" data-cambio="importar" hidden></label></div>
    <p class="muted" style="font-size:13px">Importar solo agrega lo que no existe; no borra nada.</p></div>
    ${db.modo === 'demo' ? `<div class="card"><h2 style="margin-top:0">Reiniciar demo</h2><p class="muted">Borra todo lo capturado en este navegador y vuelve a los 10 equipos de ejemplo.</p>
      <button class="btn peligro" data-act="reiniciar">Reiniciar datos demo</button></div>` : ''}`;
}

// ================= EVENTOS =================
const datosForm = f => Object.fromEntries(new FormData(f).entries());
const numONull = v => (v === '' || v == null ? null : Number(v));

$app.addEventListener('click', ev => {
  const b = ev.target.closest('[data-act]');
  if (!b) return;
  const { act, id } = b.dataset;
  if (b.tagName === 'A') ev.preventDefault();
  const acciones = {
    tab: () => { st[b.dataset.clave] = id; st.cap = null; render(); },
    'elegir-torneo': () => { st.torneoId = id; guardarPref(); render(); },
    'borrar-torneo': () => confirm('¿Borrar este torneo con TODOS sus equipos, jugadores y partidos? No se puede deshacer.') &&
      seguro(async () => { await borrar('torneos', id); st.torneoId = null; toast('Torneo borrado'); }),
    plantilla: () => { st.equipoAbierto = st.equipoAbierto === id ? null : id; render(); },
    'borrar-equipo': () => confirm('¿Borrar el equipo, sus jugadores y sus partidos?') && seguro(async () => { await borrar('equipos', id); toast('Equipo borrado'); }),
    'editar-jugador': () => { st.jugadorEditando = id || null; render(); },
    'ir-jugador': () => { st.equipoAbierto = b.dataset.equipo; st.jugadorEditando = id; render();
      document.getElementById('ej-' + id)?.closest('tr')?.scrollIntoView({ block: 'center' }); },
    'borrar-jugador': () => confirm('¿Quitar a este jugador? También se borran sus goles y tarjetas.') && seguro(() => borrar('jugadores', id)),
    'activo-jugador': () => seguro(() => actualizar('jugadores', id, { activo: b.checked })),
    'link-abrir': () => { st.linkDe = st.linkDe === id ? null : id; render(); },
    'link-crear': () => seguro(async () => {
      const l = linkDe(id);
      if (l) await actualizar('equipo_links', l.id, { token: tokenLink(), activo: true });
      else await insertar('equipo_links', { equipo_id: id, token: tokenLink(), activo: true });
      toast(l ? 'Link nuevo listo; el anterior ya no sirve' : 'Link listo');
    }),
    'link-encender': () => seguro(async () => { const l = linkDe(id); if (l) await actualizar('equipo_links', l.id, { activo: b.dataset.on === '1' }); }),
    'link-copiar': async () => {
      const l = linkDe(id); if (!l) return;
      try { await navigator.clipboard.writeText(urlLink(l)); toast('Link copiado'); } catch { toast('No se pudo copiar; mantén presionado el link para copiarlo', true); }
    },
    'curp-renapo': async () => {
      const c = privDe(id)?.curp || '';
      try { await navigator.clipboard.writeText(c); toast(`CURP ${c} copiada: pégala en la página de RENAPO`); } catch { toast(`CURP: ${c}`); }
      window.open('https://www.gob.mx/curp/', '_blank', 'noopener');
    },
    'jug-aprobar': () => seguro(async () => { await actualizar('jugadores', id, { por_revisar: false }); toast('Jugador aprobado'); }),
    'baja-aprobar': () => seguro(async () => {
      const bj = D().bajas.find(x => x.id === id); if (!bj) return;
      await actualizar('jugadores', bj.jugador_id, { activo: false });
      await actualizar('bajas', id, { estado: 'aprobada' });
      toast('Jugador dado de baja');
    }),
    'baja-rechazar': () => seguro(async () => { await actualizar('bajas', id, { estado: 'rechazada' }); toast('Reporte de baja rechazado'); }),
    'cred-reponer': () => seguro(async () => { await actualizar('jugadores', id, { cred_descargas: 0 }); toast('El capitán puede volver a descargar la credencial una vez'); }),
    registro: () => seguro(async () => {
      const g = D().pagos.find(x => x.jugador_id === id && x.concepto === 'registro');
      if (g) await actualizar('pagos', g.id, { pagado: b.checked });
      else {
        const j = D().jugadores.find(x => x.id === id);
        const t = D().torneos.find(x => x.id === D().equipos.find(e => e.id === j.equipo_id)?.torneo_id);
        await insertar('pagos', { jugador_id: id, concepto: 'registro', monto: Number(t?.cuota_registro ?? 50), pagado: b.checked, fecha: hoyISO() });
      }
      toast(b.checked ? 'Registro marcado como pagado' : 'Registro pendiente');
    }),
    docs: () => seguro(() => actualizar('jugadores', id, { docs_verificados: b.checked })),
    pagos: () => { st.pagosAbierto = st.pagosAbierto === id ? null : id; render(); },
    'pago-pagado': () => seguro(() => actualizar('pagos', id, { pagado: b.checked })),
    'adeudo-pagado': () => seguro(async () => { await actualizar('pagos', id, { pagado: true }); toast('Adeudo marcado como pagado'); }),
    'adeudo-registro': () => seguro(async () => {
      const g = D().pagos.find(x => x.jugador_id === id && x.concepto === 'registro');
      if (g) await actualizar('pagos', g.id, { pagado: true });
      else {
        const j = D().jugadores.find(x => x.id === id);
        const t = D().torneos.find(x => x.id === D().equipos.find(e => e.id === j.equipo_id)?.torneo_id);
        await insertar('pagos', { jugador_id: id, concepto: 'registro', monto: Number(t?.cuota_registro ?? 50), pagado: true, fecha: hoyISO() });
      }
      toast('Registro marcado como pagado');
    }),
    'adeudo-quitar': () => confirm('¿Quitar este adeudo por completo? Se borra el cargo y no queda en el historial.') && seguro(async () => { await borrar('pagos', id); toast('Adeudo quitado'); }),
    'borrar-pago': () => confirm('¿Borrar este cargo?') && seguro(() => borrar('pagos', id)),
    'borrar-susp': () => confirm('¿Quitar esta suspensión?') && seguro(() => borrar('suspensiones', id)),
    'ver-perfil': () => seguro(async () => {
      const tk = await tokenDe(id);
      window.open(location.pathname + '#/j/' + tk, '_blank');
    }),
    imprimir: () => window.print(),
    'cred-todos': () => { st.credTodos = b.checked; render(); },
    'cred-hoja-equipo': () => { st.credHoja = b.checked; render(); },
    'generar-ids': () => seguro(async () => { const n = await generarIds(D().torneos.find(x => x.id === st.torneoId)); toast(n ? `Listo: ${n} folios o códigos nuevos` : 'Todos los jugadores ya tenían folio y código QR'); }),
    'publicar-jornada': () => seguro(async () => {
      const j = Number(b.dataset.j);
      await actualizarVarios('partidos', partidosDe(st.torneoId).filter(p => p.estado === 'borrador' && p.jornada === j).map(p => p.id), { estado: 'programado' });
      toast(`Jornada ${j} publicada`);
    }),
    'publicar-todo': () => confirm('¿Publicar todas las jornadas en borrador? Ya las podrá ver todo mundo.') && seguro(async () => {
      const ids = partidosDe(st.torneoId).filter(p => p.estado === 'borrador').map(p => p.id);
      await actualizarVarios('partidos', ids, { estado: 'programado' }); toast(`${ids.length} partidos publicados`);
    }),
    'borrar-borradores': () => confirm('¿Borrar todas las jornadas en borrador?') && seguro(async () => {
      await borrar('partidos', partidosDe(st.torneoId).filter(p => p.estado === 'borrador').map(p => p.id)); toast('Borradores eliminados');
    }),
    'b-invertir': () => seguro(async () => {
      const p = D().partidos.find(x => x.id === id);
      await actualizar('partidos', id, { local_id: p.visita_id, visita_id: p.local_id });
    }),
    capturar: () => { abrirCaptura(id); render(); },
    'cap-mas': () => { const v = (st.cap.c[id] ||= { gol: 0, amarilla: 0, roja: 0, azul: 0 }); const tp = b.dataset.tipo; if ((v[tp] || 0) < MAX_TIPO[tp]) v[tp] = (v[tp] || 0) + 1; render(); },
    'cap-menos': () => { const v = st.cap.c[id]; const tp = b.dataset.tipo; const min = esPresidente() ? 0 : (st.cap.base[id]?.[tp] || 0); if (v && v[tp] > min) v[tp]--; render(); },
    'cap-manual': () => { const p = D().partidos.find(x => x.id === st.cap.id); const [gl, gv] = marcadorCaptura(p); st.cap.manual = b.checked; st.cap.gl = gl; st.cap.gv = gv; render(); },
    'cap-cancelar': () => { st.cap = null; render(); },
    'flyers-abrir': () => { if (st.flyers) { limpiarFlyers(); st.flyers = null; } else st.flyers = { sel: ['tabla', 'goleo'], formato: 'post', res: [] }; render(); },
    'flyers-todos': () => { st.flyers.sel = TIPOS_FLYER.map(x => x[0]); render(); },
    'flyers-generar': () => {
      st.flyers.sel = [...$app.querySelectorAll('[name=flyer-tipo]:checked')].map(x => x.value);
      st.flyers.formato = $app.querySelector('[name=flyer-formato]:checked')?.value || 'post';
      st.flyers.jornada = $app.querySelector('[name=flyer-jornada]')?.value || '';
      st.flyers.mezcla = !!$app.querySelector('[name=flyer-mezcla]')?.checked;
      generarFlyers(torneo());
    },
    'flyers-compartir': async () => {
      const r = st.flyers?.res?.[Number(id)]; if (!r) return;
      const file = new File([r.blob], r.archivo, { type: 'image/png' });
      if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file], title: r.nombre }); } catch { /* cancelado */ } }
      else toast('Tu navegador no deja compartir imágenes; usa Descargar', true);
    },
    'cap-guardar': () => seguro(guardarCaptura),
    'pagos-equipo': () => { st.pagosEquipo = st.pagosEquipo === id ? null : id; render(); },
    detalles: () => { st.abierto = st.abierto === id ? null : id; render(); },
    'borrar-partido': () => confirm('¿Borrar este partido?') && seguro(() => borrar('partidos', id)),
    'borrar-evento': () => seguro(() => borrar('eventos', id)),
    exportar: () => {
      const blob = new Blob([exportarJSON()], { type: 'application/json' });
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `respaldo-liga-f7-${hoyISO()}.json`; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    },
    reiniciar: () => confirm('¿Borrar todo lo capturado en este navegador?') && (reiniciarDemo(), st.torneoId = null, render()),
    salir: () => seguro(async () => { await salir(); toast('Sesión cerrada'); }),
    'u-recargar': () => { st.usuarios = null; render(); },
    'rama-admin': () => { const ts = torneosDe(id); if (ts.length) { st.torneoId = (ts.find(x => x.activo !== false) || ts[0]).id; st.jornadaAdmin = null; st.cap = null; st.equipoAbierto = null; guardarPref(); } render(); },
    'crear-liga': () => confirm(`¿Crear la ${id === 'femenil' ? 'Liga Juvenil Femenil' : 'Liga Juvenil Varonil'} – Apertura 2026? Después le agregas equipos.`) && seguro(async () => {
      const base = D().torneos[0] || {};
      const fem = id === 'femenil';
      const [n] = await insertar('torneos', {
        nombre: `Liga Juvenil ${fem ? 'Femenil' : 'Varonil'} – Apertura 2026`, categoria: `Juvenil ${fem ? 'Femenil ' : ''}11 a 17 años`,
        temporada: base.temporada || '2026-2027', sede: base.sede || '', pts_victoria: base.pts_victoria ?? 3, pts_empate: base.pts_empate ?? 1,
        multa_amarilla: base.multa_amarilla ?? 30, multa_roja: base.multa_roja ?? 50, multa_azul: base.multa_azul ?? 10,
        ...(db.faltaMigracion ? {} : { cuota_registro: base.cuota_registro ?? 50 }), activo: true });
      st.torneoId = n.id; guardarPref(); st.tabAdmin = 'equipos'; toast(`${n.nombre} creada. Ahora agrega sus equipos.`);
    }),
    'cancelar-form': () => {
      const f = b.closest('form'); if (!f) return;
      const tipo = f.dataset.form;
      f.reset();
      if (tipo === 'pago' || tipo === 'suspension') st.pagosAbierto = null;
      if (tipo === 'pago-equipo') st.pagosEquipo = null;
      if (tipo === 'resultado') st.abierto = null;
      if (tipo === 'u-crear') st.uNuevo = null;
      if (tipo === 'jugador' || tipo === 'jugadores-lote') st.equipoAbierto = null;
      render(); toast('Cancelado: no se guardó nada');
    },
    'usuario-capitan': () => {
      const e = D().equipos.find(x => x.id === id);
      st.uNuevo = { cargo: 'Capitán', equipo: id, nombre: e?.delegado || '' }; st.tabAdmin = 'usuarios'; render(); window.scrollTo?.(0, document.body.scrollHeight);
    },
    'u-pass': () => { st.passDe = id || null; render(); },
    'u-quitar': () => confirm(`¿Quitarle el acceso a ${b.dataset.nombre}? Ya no podrá iniciar sesión. Lo puedes volver a dar de alta con el mismo correo.`) && seguro(async () => {
      await usuarios('quitar', { user_id: id }); st.usuarios = null; toast('Acceso quitado');
    }),
    sincronizar: () => seguro(async () => { const n = await sincronizar(); toast(db.offline ? 'Sigue sin internet' : `Listo${n ? `: ${n} cambios enviados` : ''}`); }),
  };
  acciones[act]?.();
});

$app.addEventListener('change', ev => {
  const el = ev.target.closest('[data-cambio]');
  if (!el) return;
  const c = el.dataset.cambio;
  if (c === 'torneo') { st.torneoId = el.value; st.jornadaAdmin = null; st.vistaPrevia = null; guardarPref(); render(); }
  if (c === 'u-cargo-nuevo' || c === 'u-rol-nuevo') {
    const r = document.getElementById('u-rol-nuevo'); if (r && c === 'u-cargo-nuevo') r.value = CARGOS[el.value];
    const q = document.getElementById('u-equipo-campo'); if (q && r) q.hidden = r.value !== 'capitan';
  }
  if (c === 'u-equipo') seguro(async () => {
    await usuarios('cambiar', { user_id: el.dataset.id, equipo_id: el.value });
    const x = st.usuarios?.lista.find(y => y.user_id === el.dataset.id); if (x) x.equipo_id = el.value; toast('Equipo asignado');
  });
  if (c === 'u-rol' || c === 'u-cargo') seguro(async () => {
    await usuarios('cambiar', { user_id: el.dataset.id, [c === 'u-rol' ? 'rol' : 'cargo']: el.value });
    const x = st.usuarios?.lista.find(y => y.user_id === el.dataset.id); if (x) x[c === 'u-rol' ? 'rol' : 'cargo'] = el.value;
    toast('Guardado');
  });
  if (c === 'adeudo-eq') { st.adeudoEq = el.value; render(); }
  if (c === 'jornada') { st.jornadaAdmin = Number(el.value); st.abierto = null; render(); }
  if (c === 'b-fecha' || c === 'b-hora') seguro(() => actualizar('partidos', el.dataset.id, { [c === 'b-fecha' ? 'fecha' : 'hora']: el.value }));
  if (c === 'cap-gl') { st.cap.gl = Number(el.value) || 0; render(); }
  if (c === 'cap-gv') { st.cap.gv = Number(el.value) || 0; render(); }
  if (c === 'cap-pl') st.cap.pl = el.value;
  if (c === 'cap-pv') st.cap.pv = el.value;
  if (c === 'importar' && el.files[0]) {
    el.files[0].text().then(txt => seguro(async () => {
      const r = await importarJSON(txt);
      toast(`Importado: ${r.torneos} torneos, ${r.equipos} equipos, ${r.jugadores} jugadores, ${r.partidos} partidos, ${r.eventos} eventos`);
    }));
  }
});

$app.addEventListener('submit', ev => {
  const f = ev.target.closest('form[data-form]');
  if (!f) return;
  ev.preventDefault();
  const tipo = f.dataset.form;
  const d = datosForm(f);
  const formularios = {
    'adeudo-nuevo': () => seguro(async () => {
      const [tipoQ, qid] = String(d.quien || '').split(':');
      if (!qid || !(Number(d.monto) > 0)) throw new Error('Elige quién debe y un monto');
      const base = { concepto: d.concepto, monto: Number(d.monto), pagado: false, notas: d.notas || '', fecha: hoyISO() };
      await insertar('pagos', tipoQ === 'e' ? { equipo_id: qid, ...base } : { jugador_id: qid, ...base });
      toast('Adeudo registrado');
    }),
    'reanudar': () => seguro(async () => {
      const r = planReanudar(st.torneoId, d.fecha);
      if (!r || !r.mover.length) throw new Error('No hay partidos pendientes que mover');
      if (!confirm(`Se moverán ${r.mover.length} partidos ${r.dias} días (${r.dias / 7} semanas). La primera jornada pendiente quedará el ${fmtFecha(r.nuevaPrimera)}. ¿Continuar?`)) return;
      for (const p of r.mover) await actualizar('partidos', p.id, { fecha: sumarDias(p.fecha, r.dias) });
      toast(`${r.mover.length} partidos movidos`);
    }),
    login: () => seguro(async () => { await entrar(d.email, d.password); toast(recuperarCaptura() ? 'Bienvenido. Recuperamos la captura que dejaste a medias' : 'Bienvenido'); }),
    'u-crear': () => seguro(async () => {
      if (d.rol === 'capitan' && !d.equipo_id) throw new Error('Elige el equipo del capitán.');
      const r = await usuarios('crear', { nombre: d.nombre, cargo: d.cargo, rol: d.rol, email: d.email, password: d.password, equipo_id: d.equipo_id });
      st.usuarios = null; st.uNuevo = null; toast(r.existente ? 'Ese correo ya existía: se le dieron los permisos (su contraseña no cambió)' : `${d.nombre} dado de alta`);
    }),
    'u-pass': () => seguro(async () => { await usuarios('password', { user_id: f.dataset.id, password: d.password }); st.passDe = null; toast('Contraseña cambiada'); }),
    torneo: () => seguro(async () => {
      const fila = { nombre: d.nombre.trim(), categoria: d.categoria, temporada: d.temporada, sede: d.sede,
        pts_victoria: Number(d.pts_victoria), pts_empate: Number(d.pts_empate),
        multa_amarilla: Number(d.multa_amarilla), multa_roja: Number(d.multa_roja), multa_azul: Number(d.multa_azul) };
      if (!db.faltaMigracion) fila.cuota_registro = Number(d.cuota_registro);
      if (f.dataset.id) { await actualizar('torneos', f.dataset.id, fila); toast('Torneo guardado'); }
      else { const [n] = await insertar('torneos', { ...fila, activo: true }); st.torneoId = n.id; guardarPref(); st.tabAdmin = 'equipos'; toast('Torneo creado; ahora agrega equipos'); }
    }),
    'equipo-nuevo': () => seguro(async () => {
      await insertar('equipos', { torneo_id: st.torneoId, nombre: d.nombre.trim(), grupo: d.grupo.trim().toUpperCase(), delegado: d.delegado, telefono: d.telefono });
      toast('Equipo agregado');
    }),
    equipo: () => seguro(async () => {
      await actualizar('equipos', f.dataset.id, { nombre: d.nombre.trim(), grupo: d.grupo.trim().toUpperCase(), delegado: d.delegado, telefono: d.telefono });
      toast('Equipo guardado');
    }),
    jugador: () => seguro(async () => {
      const [j] = await insertar('jugadores', { equipo_id: f.dataset.equipo, nombre: d.nombre.trim(), numero: numONull(d.numero), activo: true });
      const curp = (d.curp || '').trim().toUpperCase();
      const priv = { curp, fecha_nac: d.fecha_nac || fechaDeCurp(curp) || '' };
      await guardarPrivado(j.id, priv);
      const tj = D().torneos.find(x => x.id === D().equipos.find(e => e.id === j.equipo_id)?.torneo_id);
      const av = revisarJugador(priv, tj?.categoria || '');
      toast(`${j.nombre} quedó registrado(a)${av.length ? ' · Revisa: ' + av.join(', ') : ''}`, !!av.length);
    }),
    'jugador-editar': () => seguro(async () => {
      const id = f.dataset.id;
      const v = Object.fromEntries([...document.querySelectorAll(`[form="ej-${id}"]`)].map(el => [el.name, el.value]));
      const curp = (v.curp || '').trim().toUpperCase();
      await actualizar('jugadores', id, { nombre: v.nombre.trim(), numero: numONull(v.numero) });
      await guardarPrivado(id, { curp, fecha_nac: v.fecha_nac || fechaDeCurp(curp) || '' });
      st.jugadorEditando = null; toast('Jugador actualizado');
    }),
    'jugadores-lote': () => seguro(async () => {
      const filas = d.lista.split('\n').map(l => l.trim()).filter(Boolean).map(l => {
        const m = l.match(/^(\d+)\s*[,.\-\s]\s*(.+)$/);
        return { equipo_id: f.dataset.equipo, numero: m ? Number(m[1]) : null, nombre: (m ? m[2] : l).trim(), activo: true };
      });
      await insertar('jugadores', filas); toast(`${filas.length} jugadores agregados`);
    }),
    generar: () => generarJornadas(f, d),
    'partido-manual': () => {
      if (d.local_id === d.visita_id) { toast('Local y visitante deben ser distintos', true); return; }
      if (!fechaPartidoOk(d.fecha)) { toast('Revisa el año de la fecha (ej. 2026).', true); return; }
      seguro(async () => {
        await insertar('partidos', { torneo_id: st.torneoId, jornada: Number(d.jornada), local_id: d.local_id, visita_id: d.visita_id,
          fecha: d.fecha, hora: d.hora, cancha: torneo()?.sede || '', estado: 'programado' });
        toast('Partido agregado');
      });
    },
    amistoso: () => {
      if (d.local_id === d.visita_id) { toast('Local y visitante deben ser distintos', true); return; }
      if (!d.fecha || !fechaPartidoOk(d.fecha)) { toast('Revisa la fecha (año 2024 o después).', true); return; }
      seguro(async () => {
        await insertar('partidos', { torneo_id: st.torneoId, jornada: 0, local_id: d.local_id, visita_id: d.visita_id,
          fecha: d.fecha, hora: d.hora || null, cancha: d.cancha || torneo()?.sede || '', estado: 'programado' });
        toast('Amistoso agregado');
      });
    },
    resultado: () => seguro(async () => {
      const gl = numONull(d.goles_local), gv = numONull(d.goles_visita);
      let estado = d.estado;
      if (gl != null && gv != null && estado === 'programado') estado = 'jugado';
      if (estado === 'jugado' && (gl == null || gv == null)) throw new Error('Para marcarlo como jugado escribe los goles de ambos equipos.');
      if (!fechaPartidoOk(d.fecha)) throw new Error('Revisa el año de la fecha: dice ' + String(d.fecha).slice(0, 4) + '.');
      const [pl, pv] = leerPenales(gl, gv, d.penales_local, d.penales_visita);
      if (pl != null && db.falta010) throw new Error('Para guardar penales falta correr supabase/migracion-010-penales.sql en Supabase.');
      await actualizar('partidos', f.dataset.id, { goles_local: gl, goles_visita: gv, fecha: d.fecha, hora: d.hora, estado, notas: d.notas,
        ...(db.falta010 ? {} : { penales_local: pl, penales_visita: pv }) });
      toast('Resultado guardado');
    }),
    evento: () => seguro(async () => {
      const j = D().jugadores.find(x => x.id === d.jugador_id);
      const [ev] = await insertar('eventos', { partido_id: f.dataset.partido, jugador_id: d.jugador_id, equipo_id: j.equipo_id, tipo: d.tipo, minuto: numONull(d.minuto) });
      if (d.tipo === 'gol' || db.faltaMigracion) return;
      const t = torneo(null);
      const tor = D().torneos.find(x => x.id === D().equipos.find(e => e.id === j.equipo_id)?.torneo_id) || t;
      const monto = Number(tor?.['multa_' + d.tipo] ?? 0);
      const partido = D().partidos.find(p => p.id === f.dataset.partido);
      const fecha = partido?.fecha || hoyISO();
      if (monto) await insertar('pagos', { jugador_id: j.id, evento_id: ev.id, concepto: 'multa', monto, pagado: false, fecha, notas: 'Tarjeta ' + d.tipo });
      const amarillas = D().eventos.filter(x => x.partido_id === f.dataset.partido && x.jugador_id === j.id && x.tipo === 'amarilla').length;
      let motivo = null;
      if (d.tipo === 'roja') motivo = 'Tarjeta roja';
      else if (d.tipo === 'amarilla' && amarillas === 2) motivo = 'Doble amarilla';
      if (motivo) {
        await insertar('suspensiones', { jugador_id: j.id, partido_id: f.dataset.partido, partidos: 1, fecha, motivo });
        toast(`${motivo}: multa de $${monto} y 1 partido de suspensión (puedes ajustarlo en Pagos del jugador)`);
      } else if (monto) toast(`Multa de $${monto} registrada`);
    }),
    'pago-equipo': () => seguro(async () => {
      await insertar('pagos', { equipo_id: f.dataset.equipo, concepto: d.concepto, monto: Number(d.monto), pagado: !!d.pagado, notas: d.notas, fecha: hoyISO() });
      toast('Cargo del equipo agregado');
    }),
    pago: () => seguro(async () => {
      await insertar('pagos', { jugador_id: f.dataset.jugador, concepto: d.concepto, monto: Number(d.monto), pagado: !!d.pagado, notas: d.notas, fecha: hoyISO() });
      toast('Cargo agregado');
    }),
    suspension: () => seguro(async () => {
      await insertar('suspensiones', { jugador_id: f.dataset.jugador, partidos: Number(d.partidos), motivo: d.motivo, fecha: hoyISO() });
      toast('Suspensión agregada');
    }),
  };
  formularios[tipo]?.();
});

window.addEventListener('hashchange', () => { render(); window.scrollTo?.(0, 0); });

// ---------- Fondo que va cambiando de foto ----------
// Cada 9 s pasa a la siguiente foto de la cancha con un fundido suave. Carga cada foto solo cuando le toca.
(function fondosRotativos() {
  const caja = document.getElementById('fondos');
  if (!caja) return;
  const FOTOS = [
    { src: 'img/cancha-noche.jpg', pos: '60% 45%', cel: '62% 50%' },
    { src: 'img/cancha-1.jpg', pos: '50% 60%', cel: '58% 60%' },
    { src: 'img/cancha-2.jpg', pos: '50% 55%', cel: '55% 60%' },
    { src: 'img/cancha-3.jpg', pos: '45% 60%', cel: '50% 62%' },
  ];
  const cel = matchMedia('(max-width: 560px)');
  const capa = f => { const d = document.createElement('div'); d.className = 'fondo';
    d.style.backgroundImage = `url("${f.src}")`; d.style.backgroundPosition = cel.matches ? f.cel : f.pos; return d; };
  let i = 0, actual = capa(FOTOS[0]);
  actual.classList.add('visible'); caja.appendChild(actual);
  setInterval(() => {
    if (document.hidden) return;
    const n = (i + 1) % FOTOS.length, img = new Image();
    img.onload = () => {
      const sig = capa(FOTOS[n]); caja.appendChild(sig);
      requestAnimationFrame(() => requestAnimationFrame(() => sig.classList.add('visible')));
      const vieja = actual; actual = sig; i = n;
      setTimeout(() => vieja.remove(), 2000);
    };
    img.src = FOTOS[n].src;
  }, 9000);
})();

// ---------- Botón de sesión en la barra de arriba ----------
// Sin sesión: "Iniciar sesión". Con sesión: "Cerrar sesión" (y "Mi panel" cuando estás en la parte pública).
function pintarSesion(r) {
  const a = document.querySelector('.nav-admin');
  if (!a) return;
  const dentro = db.modo === 'supabase' && db.esAdmin;
  a.textContent = dentro ? 'Mi panel' : 'Iniciar sesión';
  a.hidden = dentro && r === 'admin';
  let b = document.getElementById('btn-salir');
  if (dentro && !b) {
    b = document.createElement('button');
    b.id = 'btn-salir'; b.type = 'button'; b.className = 'nav-salir'; b.textContent = 'Cerrar sesión';
    b.addEventListener('click', () => seguro(async () => { await salir(); toast('Sesión cerrada'); location.hash = '#/'; }));
    a.after(b);
  }
  if (!dentro && b) b.remove();
}

// ---------- Aviso de conexión y cambios pendientes ----------
function pintarSync() {
  const el = document.getElementById('sync');
  if (!el) return;
  const n = db.pendientes.length;
  let txt = '', clase = '';
  if (db.modo !== 'supabase') txt = '';
  else if (db.sincronizando && n) { txt = `Enviando ${n} cambio${n === 1 ? '' : 's'}…`; clase = 'enviando'; }
  else if (db.sinSesion && n) { txt = `${n} cambio${n === 1 ? '' : 's'} sin enviar guardado${n === 1 ? '' : 's'} en este teléfono. Inicia sesión para mandarlo${n === 1 ? '' : 's'}.`; clase = 'sin-red'; }
  else if (db.offline || n) {
    clase = 'sin-red';
    txt = n ? `Sin internet · ${n} cambio${n === 1 ? '' : 's'} guardado${n === 1 ? '' : 's'} en este teléfono. Se envían solos al volver la señal.`
      : `Sin internet · viendo los datos guardados en este teléfono.`;
    if (db.user && sesionRestante() <= 0) txt += ' Al volver la señal te pedirá tu contraseña otra vez.';
  } else if (db.fallidos.length) { txt = `${db.fallidos.length} cambio(s) no se pudieron guardar en la nube: ${db.fallidos.slice(-1)[0].error}`; clase = 'error'; }
  el.hidden = !txt;
  el.className = 'sync ' + clase;
  el.innerHTML = txt ? `${esc(txt)}${navigator.onLine && n && !db.sincronizando && !db.sinSesion ? ' <button data-sync>Enviar ahora</button>' : ''}${clase === 'error' ? ' <button data-sync-ok>Entendido</button>' : ''}` : '';
}
let estabaSincronizando = false;
db.alCambiarSync = () => {
  pintarSync();
  if (estabaSincronizando && !db.sincronizando) {
    const enUso = document.activeElement?.matches?.('input, select, textarea');
    if (!enUso) render();
  }
  estabaSincronizando = db.sincronizando;
};
document.getElementById('sync')?.addEventListener('click', ev => {
  if (ev.target.closest('[data-sync]')) sincronizar();
  if (ev.target.closest('[data-sync-ok]')) { db.fallidos = []; pintarSync(); }
});

// Guarda la página en el teléfono para poder abrirla sin internet.
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  navigator.serviceWorker.register('sw.js').catch(e => console.warn('Sin modo offline:', e));
}

// ---------- Cierre de sesión por inactividad ----------
// Si había una captura a medias se guarda en el teléfono y regresa cuando el mismo usuario vuelve a entrar.
const BORRADOR = 'f7teo-captura-v1';
function alCerrarSesion(uid) {
  if (st.cap) { try { localStorage.setItem(BORRADOR, JSON.stringify({ u: uid, cap: st.cap, torneoId: st.torneoId })); } catch { /* sin espacio */ } }
  Object.assign(st, { cap: null, usuarios: null, passDe: null, linkDe: null, pagosAbierto: null, pagosEquipo: null, jugadorEditando: null, vistaPrevia: null, flyers: null });
  render(); pintarSync();
  toast('Tu sesión se cerró por inactividad');
}
function recuperarCaptura() {
  let g = null;
  try { g = JSON.parse(localStorage.getItem(BORRADOR)); } catch { /* nada */ }
  if (!g || g.u !== db.user?.id) return false;
  try { localStorage.removeItem(BORRADOR); } catch { /* nada */ }
  // Solo si nadie más movió ese partido mientras tanto.
  const n = {};
  D().eventos.filter(e => e.partido_id === g.cap.id).forEach(e => { const k = e.jugador_id + e.tipo; n[k] = (n[k] || 0) + 1; });
  const antes = {};
  for (const [j, v] of Object.entries(g.cap.base)) for (const tp of TIPOS) if (v[tp]) antes[j + tp] = v[tp];
  const igual = Object.keys({ ...n, ...antes }).every(k => n[k] === antes[k]);
  if (!igual || !D().partidos.some(p => p.id === g.cap.id)) return false;
  st.torneoId = g.torneoId; st.tabAdmin = 'resultados'; st.cap = g.cap;
  return true;
}

// ---------- arranque ----------
document.getElementById('nombre-liga').textContent = NOMBRE_LIGA;
enlazarRegistro();
iniciar().then(async () => {
  vigilarInactividad({ alCerrar: alCerrarSesion, alVencer: pintarSync });
  await revisarInactividad(); // si pasó el tiempo con la página cerrada, se cierra antes de mostrar nada
  render(); pintarSync();
}).catch(e => {
  console.error(e);
  $app.innerHTML = `<div class="card"><h1>No se pudo conectar</h1><p>${esc(e.message)}</p><p class="muted">Revisa js/config.js y que hayas corrido supabase/schema.sql.</p></div>`;
});
