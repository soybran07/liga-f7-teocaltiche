// Página del link para capitanes (#/registro/CODIGO): sin cuenta, solo con el código secreto del equipo.
// El capitán da de alta jugadores (entran "por revisar" y con el registro pendiente), ve sus jugadores activos,
// reporta bajas y descarga la credencial de cada jugador una sola vez.
import { db, rpc, insertar, actualizar, uuid } from './db.js';
import { tira, ramaDe } from './credenciales.js';
import { revisarJugador, fechaDeCurp, erroresCurp, curpCuadraConNombre } from './validar.js';

const D = () => db.data;
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const LOGO = { varonil: 'img/logo-varonil.png', femenil: 'img/logo-femenil.png' };
const LIGA = { varonil: 'Liga Juvenil Varonil', femenil: 'Liga Juvenil Femenil' };

const rs = { token: null, info: null, cargando: false, error: '', msg: '', bajaDe: null, credDe: null, cred: null, enviando: false };

// ---------- API: Supabase (funciones link_*) o modo demo (datos en el navegador) ----------
const enNube = () => db.modo === 'supabase';
function linkDemo(t) { return D().equipo_links?.find(l => l.token === t && l.activo); }
const api = {
  async info(t) {
    if (enNube()) return rpc('link_info', { t });
    const l = linkDemo(t); if (!l) return null;
    const e = D().equipos.find(x => x.id === l.equipo_id); const tr = D().torneos.find(x => x.id === e?.torneo_id);
    if (!e || !tr) return null;
    const pg = id => D().pagos.some(g => g.jugador_id === id && g.concepto === 'registro' && g.pagado);
    const jugadores = D().jugadores.filter(j => j.equipo_id === e.id && j.activo !== false)
      .sort((a, b) => (a.numero ?? 999) - (b.numero ?? 999) || a.nombre.localeCompare(b.nombre, 'es'))
      .map(j => ({ id: j.id, nombre: j.nombre, numero: j.numero, por_revisar: !!j.por_revisar, cred_descargas: j.cred_descargas || 0,
        registro_pagado: pg(j.id), baja_pendiente: (D().bajas || []).some(b => b.jugador_id === j.id && b.estado === 'pendiente') }));
    return { equipo: { id: e.id, nombre: e.nombre }, torneo: tr, jugadores };
  },
  async agregar(t, d) {
    if (enNube()) return rpc('link_agregar', { t, p_nombre: d.nombre, p_numero: d.numero, p_fecha: d.fecha, p_curp: d.curp });
    const l = linkDemo(t); if (!l) throw new Error('El link no es válido o ya está apagado.');
    if (D().jugadores.some(j => j.equipo_id === l.equipo_id && j.activo !== false && j.nombre.toLowerCase() === d.nombre.toLowerCase()))
      throw new Error('Ese jugador ya está registrado en el equipo.');
    const dup = D().jugadores_privado.find(x => x.curp === d.curp && D().jugadores.some(j => j.id === x.id && j.activo !== false));
    if (dup) throw new Error('Esa CURP ya está registrada con otro jugador de la liga.');
    const id = uuid();
    await insertar('jugadores', { id, equipo_id: l.equipo_id, nombre: d.nombre, numero: d.numero, activo: true, por_revisar: true, alta_capitan: true, cred_descargas: 0 });
    await insertar('jugadores_privado', { id, curp: d.curp || null, fecha_nac: d.fecha, token: uuid().replace(/-/g, '').slice(0, 12) });
    const tr = D().torneos.find(x => x.id === D().equipos.find(e => e.id === l.equipo_id)?.torneo_id);
    await insertar('pagos', { jugador_id: id, concepto: 'registro', monto: Number(tr?.cuota_registro ?? 50), pagado: false, notas: 'Alta por link del capitán' });
    return id;
  },
  async baja(t, jugador, motivo) {
    if (enNube()) return rpc('link_baja', { t, p_jugador: jugador, p_motivo: motivo });
    const l = linkDemo(t); if (!l) throw new Error('El link no es válido o ya está apagado.');
    await insertar('bajas', { jugador_id: jugador, equipo_id: l.equipo_id, motivo, estado: 'pendiente', created_at: new Date().toISOString() });
  },
  async credencial(t, jugador) {
    if (enNube()) return rpc('link_credencial', { t, p_jugador: jugador });
    const j = D().jugadores.find(x => x.id === jugador);
    if ((j.cred_descargas || 0) >= 1) throw new Error('La credencial de este jugador ya se descargó. Para otra reposición pídela a la mesa.');
    let folio = j.folio;
    if (!folio) { folio = Math.max(0, ...D().jugadores.map(x => Number(x.folio) || 0)) + 1; }
    await actualizar('jugadores', j.id, { folio, cred_descargas: (j.cred_descargas || 0) + 1 });
    const p = D().jugadores_privado.find(x => x.id === j.id);
    return { token: p?.token, folio, diecisiete: false };
  },
};

// ---------- Vista ----------
export function vistaRegistro(token) {
  if (rs.token !== token) Object.assign(rs, { token, info: null, error: '', msg: '', bajaDe: null, credDe: null, cred: null });
  if (!rs.info && !rs.cargando && !rs.error) cargar();
  return htmlRegistro();
}

async function cargar() {
  rs.cargando = true;
  try {
    rs.info = await api.info(rs.token);
    if (!rs.info) rs.error = 'Este link no es válido o ya fue apagado por la liga. Pide uno nuevo a la mesa directiva.';
  } catch (e) { rs.error = /link_info|function/i.test(e.message) ? 'El registro por link todavía no está activado en la liga.' : e.message; }
  rs.cargando = false;
  pintar();
}
function pintar() {
  const cont = document.getElementById('registro');
  if (cont) cont.outerHTML = htmlRegistro();
  if (rs.info) document.body.dataset.tema = ramaDe(rs.info.torneo);
}

function htmlRegistro() {
  if (rs.error) return `<div id="registro" class="registro"><div class="card perfil-estado rojo">✗ LINK NO DISPONIBLE</div><div class="card vacio">${esc(rs.error)}</div></div>`;
  if (!rs.info) return `<div id="registro" class="registro"><div class="card vacio">Abriendo registro…</div></div>`;
  const { equipo, torneo, jugadores } = rs.info;
  const rama = ramaDe(torneo);
  const cuota = Number(torneo.cuota_registro ?? 50);
  const f = rs.form || {};
  if (rs.cred) return htmlCredencial();
  const filas = jugadores.map(j => {
    const chips = [
      j.registro_pagado ? '<span class="chip ok">Registro pagado</span>' : `<span class="chip mal">Debe registro $${cuota}</span>`,
      j.por_revisar ? '<span class="chip ambar">Por revisar</span>' : '',
      j.baja_pendiente ? '<span class="chip mal">Baja reportada</span>' : '',
    ].join('');
    const accion = rs.bajaDe === j.id
      ? `<form data-reg-form="baja" data-id="${j.id}" class="reg-sub"><label>¿Por qué se da de baja?</label>
          <input name="motivo" maxlength="300" placeholder="Ej. ya no va a jugar, se cambió de equipo…">
          <div class="fila"><button class="btn peligro chico" type="submit">Enviar reporte de baja</button><button class="btn sec chico" type="button" data-reg="cancelar">Cancelar</button></div></form>`
      : rs.credDe === j.id
        ? `<div class="reg-sub"><p style="margin:0 0 6px"><b>La credencial solo se puede descargar UNA vez.</b> Ten lista la impresora o guárdala en PDF. Si se pierde, la reposición la hace la mesa.</p>
          <div class="fila"><button class="btn chico" data-reg="cred-si" data-id="${j.id}">Sí, descargar ahora</button><button class="btn sec chico" data-reg="cancelar">Cancelar</button></div></div>`
        : `<div class="fila" style="gap:6px">${j.cred_descargas >= 1 ? '<span class="muted" style="font-size:13px">Credencial ya descargada</span>'
            : `<button class="btn sec chico" data-reg="cred" data-id="${j.id}">🪪 Descargar credencial</button>`}
          ${j.baja_pendiente ? '' : `<button class="btn peligro chico" data-reg="baja" data-id="${j.id}">Reportar baja</button>`}</div>`;
    return `<div class="reg-jug"><div class="reg-num">${j.numero ?? '–'}</div><div style="flex:1;min-width:0">
      <b>${esc(j.nombre)}</b><div class="chips">${chips}</div>${accion}</div></div>`;
  }).join('');
  return `<div id="registro" class="registro">
    <div class="card perfil-cab"><img src="${LOGO[rama]}" alt="" width="64" height="64">
      <div style="flex:1;min-width:0"><h1 style="margin:0">${esc(equipo.nombre)}</h1>
      <div class="muted">${LIGA[rama]} · ${esc(torneo.nombre)}<br>Registro de jugadores para el capitán</div></div></div>
    ${rs.msg ? `<div class="card aviso-ok">${rs.msg}</div>` : ''}
    <div class="card"><h2 style="margin-top:0">Agregar jugador${rama === 'femenil' ? ' o jugadora' : ''}</h2>
      <form data-reg-form="alta"><div class="form-grid">
        <div class="campo" style="grid-column:1/-1"><label>Nombre completo</label><input name="nombre" required minlength="5" maxlength="80" autocomplete="off" value="${esc(f.nombre)}"></div>
        <div class="campo" style="grid-column:1/-1"><label>CURP (obligatoria, 18 caracteres)</label><input name="curp" required minlength="18" maxlength="18" pattern="[A-Za-z]{4}[0-9]{6}[HMXhmx][A-Za-z]{5}[0-9A-Za-z][0-9]" title="CURP de 18 caracteres" style="text-transform:uppercase" autocomplete="off" data-reg-curp value="${esc(f.curp)}">
          <small class="muted" data-reg-curp-aviso>Al escribirla se llena sola la fecha de nacimiento.</small></div>
        <div class="campo"><label>Número de playera</label><input name="numero" type="number" min="0" max="999" inputmode="numeric" value="${esc(f.numero)}"></div>
        <div class="campo"><label>Fecha de nacimiento</label><input name="fecha" type="date" required value="${esc(f.fecha)}"></div>
      </div>
      <p class="muted" style="font-size:13px;margin:4px 0 10px">Entra como <b>"por revisar"</b>. Para poder jugar debe <b>pagar su registro ($${cuota})</b> en mesa y la mesa revisa sus documentos.</p>
      <button class="btn" type="submit" ${rs.enviando ? 'disabled' : ''}>${rs.enviando ? 'Guardando…' : 'Agregar al equipo'}</button></form></div>
    <div class="card"><h2 style="margin-top:0">Jugadores activos (${jugadores.length})</h2>
      ${jugadores.length ? filas : '<p class="muted">Todavía no hay jugadores.</p>'}</div>
    <p class="muted" style="text-align:center;font-size:13px">No compartas este link: cualquiera que lo tenga puede registrar jugadores en tu equipo.</p>
  </div>`;
}

function htmlCredencial() {
  const { j, url } = rs.cred;
  return `<div id="registro" class="registro registro-cred">
    <div class="card no-print"><h2 style="margin-top:0">Credencial de ${esc(j.nombre)}</h2>
      <p>Imprímela ahora en opalina a escala 100% o elige <b>"Guardar como PDF"</b> en la impresora. <b>No se puede volver a descargar</b> desde este link.</p>
      ${j._debe ? `<p class="aviso-rojo">Este jugador todavía <b>debe su registro</b>. Al escanear el QR saldrá que <b>no puede jugar</b> hasta que pague en mesa; si juega sin pagar, el partido se pierde por alineación indebida.</p>` : ''}
      <div class="fila"><button class="btn" data-reg="imprimir">🖨️ Imprimir / Guardar PDF</button><button class="btn sec" data-reg="cred-cerrar">Ya la guardé, volver</button></div></div>
    <div class="hoja-cred"><div class="hoja-pag">${tira(j, url)}</div></div></div>`;
}

// ---------- Eventos ----------
let enlazado = false;
export function enlazarRegistro() {
  if (enlazado) return; enlazado = true;
  document.addEventListener('click', ev => {
    const b = ev.target.closest('[data-reg]');
    if (!b || !document.getElementById('registro')) return;
    const { reg, id } = b.dataset;
    if (reg === 'cancelar') { rs.bajaDe = rs.credDe = null; pintar(); }
    else if (reg === 'baja') { rs.bajaDe = id; rs.credDe = null; pintar(); }
    else if (reg === 'cred') { rs.credDe = id; rs.bajaDe = null; pintar(); }
    else if (reg === 'cred-si') descargar(id);
    else if (reg === 'imprimir') window.print();
    else if (reg === 'cred-cerrar') { rs.cred = null; recargar(); }
  });
  // Al escribir la CURP: revisa que sea válida y llena la fecha de nacimiento.
  document.addEventListener('input', ev => {
    const inp = ev.target.closest('[data-reg-curp]');
    if (!inp) return;
    const c = inp.value.trim().toUpperCase();
    const aviso = inp.parentElement.querySelector('[data-reg-curp-aviso]');
    if (c.length < 18) { if (aviso) { aviso.textContent = `${c.length}/18 caracteres`; aviso.style.color = ''; } return; }
    const malos = erroresCurp(c);
    if (aviso) { aviso.textContent = malos.length ? '✗ ' + malos.join('. ') : '✓ CURP válida'; aviso.style.color = malos.length ? '#ff8a8a' : '#3fe39b'; }
    const f = fechaDeCurp(c), fecha = inp.form?.querySelector('[name=fecha]');
    if (!malos.length && f && fecha) fecha.value = f;
  });
  document.addEventListener('submit', ev => {
    const f = ev.target.closest('form[data-reg-form]');
    if (!f) return;
    ev.preventDefault();
    const d = Object.fromEntries(new FormData(f).entries());
    if (f.dataset.regForm === 'alta') alta(d);
    else if (f.dataset.regForm === 'baja') reportarBaja(f.dataset.id, d.motivo);
  });
}

async function recargar(msg = '') {
  try { rs.info = await api.info(rs.token) || rs.info; } catch { /* se queda lo anterior */ }
  rs.msg = msg; pintar();
}

async function alta(d) {
  rs.form = d;
  const nombre = String(d.nombre || '').trim().replace(/\s+/g, ' ');
  const curp = String(d.curp || '').trim().toUpperCase();
  const malos = erroresCurp(curp);
  if (malos.length) { rs.msg = `<b style="color:#ff8a8a">Revisa la CURP:</b> ${malos.map(esc).join('. ')}.`; pintar(); return; }
  if (fechaDeCurp(curp) !== d.fecha) { rs.msg = `<b style="color:#ff8a8a">La fecha de nacimiento no coincide con la CURP</b> (la CURP dice ${fechaDeCurp(curp)}).`; pintar(); return; }
  const avisos = revisarJugador({ curp, fecha_nac: d.fecha }, rs.info.torneo.categoria);
  if (!curpCuadraConNombre(curp, nombre)) avisos.push('las iniciales de la CURP no coinciden con el nombre; la mesa lo revisará');
  rs.enviando = true; pintar();
  try {
    await api.agregar(rs.token, { nombre, numero: d.numero === '' ? null : Number(d.numero), fecha: d.fecha, curp });
    rs.enviando = false; rs.form = null;
    await recargar(`✓ <b>${esc(nombre)}</b> quedó registrado como "por revisar". Debe pagar su registro en mesa para poder jugar.${avisos.length ? `<br><span style="color:#ffd166">Aviso: ${avisos.map(esc).join('; ')}</span>` : ''}`);
  } catch (e) { rs.enviando = false; rs.msg = `<b style="color:#ff8a8a">No se pudo registrar:</b> ${esc(e.message)}`; pintar(); }
}

async function reportarBaja(id, motivo) {
  try {
    await api.baja(rs.token, id, String(motivo || '').trim());
    rs.bajaDe = null;
    await recargar('✓ Baja reportada. La mesa directiva la revisará y dará de baja al jugador.');
  } catch (e) { rs.msg = `<b style="color:#ff8a8a">No se pudo reportar:</b> ${esc(e.message)}`; pintar(); }
}

async function descargar(id) {
  const ji = rs.info.jugadores.find(x => x.id === id);
  try {
    const r = await api.credencial(rs.token, id);
    if (!r?.token) throw new Error('No se pudo generar el código QR.');
    const j = { id, nombre: ji.nombre, numero: ji.numero, folio: r.folio, equipo_id: rs.info.equipo.id, _17: !!r.diecisiete, _debe: !ji.registro_pagado };
    rs.cred = { j, url: location.origin + location.pathname + '#/j/' + r.token };
    rs.credDe = null; pintar(); window.scrollTo(0, 0);
  } catch (e) { rs.credDe = null; rs.msg = `<b style="color:#ff8a8a">No se pudo descargar:</b> ${esc(e.message)}`; pintar(); }
}
