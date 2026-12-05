// Flyers para redes: imágenes PNG con las estadísticas a la fecha, logos de la liga,
// la foto de la cancha de fondo y paneles "liquid glass". Se dibujan en un <canvas>,
// así funcionan sin internet y se pueden descargar o compartir desde el celular.
import { tablaPosiciones, tablaGoleo, jornadaEnCurso, ganadorPenales } from './stats.js';

export const TIPOS_FLYER = [
  ['tabla', 'Tabla de posiciones'],
  ['goleo', 'Líder y tabla de goleo'],
  ['ofensiva', 'Mejor ofensiva'],
  ['defensa', 'Mejor defensa'],
  ['resultados', 'Resultados de la jornada'],
  ['proxima', 'Partidos de la jornada (calendario)'],
  ['limpio', 'Juego limpio (menos tarjetas)'],
  ['amistosos', 'Partidos amistosos'],
];

const COLORES = {
  varonil: { fuerte: '#019859', claro: '#3fe39b', tinte: 'rgba(0,45,25,', liga: 'LIGA JUVENIL VARONIL' },
  femenil: { fuerte: '#a769d0', claro: '#dcb4ff', tinte: 'rgba(40,12,58,', liga: 'LIGA JUVENIL FEMENIL' },
};
const FUENTE_T = '"Archivo Black", "Arial Black", Impact, sans-serif';
const FUENTE = 'system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif';
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const DIAS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];

const cacheImg = new Map();
function cargarImg(src) {
  if (!cacheImg.has(src)) cacheImg.set(src, new Promise((ok, mal) => {
    const i = new Image();
    i.onload = () => ok(i); i.onerror = () => mal(new Error('No se pudo cargar ' + src));
    i.src = src;
  }));
  return cacheImg.get(src);
}

const fechaLarga = iso => {
  if (!iso) return 'Fecha por definir';
  const [y, m, d] = iso.split('-').map(Number);
  return `${DIAS[new Date(y, m - 1, d).getDay()]} ${d} de ${MESES[m - 1]}`;
};
const hora = h => {
  if (!h) return '';
  const [H, M] = h.split(':').map(Number);
  return `${((H + 11) % 12) + 1}:${String(M || 0).padStart(2, '0')} ${H >= 12 ? 'pm' : 'am'}`;
};
const isoDe = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const aFecha = iso => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d); };
const lunesDe = iso => { const d = aFecha(iso); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return isoDe(d); };
const domingoDe = iso => { const d = aFecha(iso); d.setDate(d.getDate() + (7 - d.getDay()) % 7); return isoDe(d); };
const hoyTxt = () => { const d = new Date(); return `${d.getDate()} de ${MESES[d.getMonth()]} de ${d.getFullYear()}`; };

// ---------- datos de cada flyer ----------
// ctx = { torneo, rama, equipos, partidos (sin borradores), eventos, jugadores }
// c.jornada: número de jornada elegido (null = la actual). Las estadísticas cuentan hasta esa jornada.
// c.extra: { partidos, equipos } de la otra liga (femenil) para juntarlos en el flyer de partidos.
export function armarFlyers(tipos, c) {
  const todos = c.partidos;
  if (c.jornada) {
    c = { ...c, partidos: todos.filter(p => p.jornada <= c.jornada) };
    const ids = new Set(c.partidos.map(p => p.id));
    c.eventos = c.eventos.filter(e => ids.has(e.partido_id));
  }
  const jugados = c.partidos.filter(p => p.estado === 'jugado' && p.goles_local != null && p.goles_visita != null);
  const ultimaJ = c.jornada || Math.max(0, ...jugados.map(p => p.jornada));
  const corte = jugados.length ? `Estadísticas hasta la jornada ${ultimaJ}` : 'Aún sin partidos jugados';
  const eqPorId = new Map(c.equipos.map(e => [e.id, e]));
  const tabla = tablaPosiciones(c.torneo, c.equipos, c.partidos);
  const conJuegos = tabla.filter(f => f.pj > 0);
  const out = [];
  for (const tipo of tipos) {
    if (tipo === 'tabla') {
      const gs = [...new Set(c.equipos.map(e => (e.grupo || '').trim()).filter(Boolean))].sort();
      if (!gs.length) out.push({ tipo, titulo: 'TABLA GENERAL', sub: corte, filas: tabla });
      else gs.forEach(g => {
        const de = c.equipos.filter(e => (e.grupo || '').trim() === g); const ids = new Set(de.map(e => e.id));
        out.push({ tipo, titulo: `TABLA · GRUPO ${g.toUpperCase()}`, sub: corte,
          filas: tablaPosiciones(c.torneo, de, c.partidos.filter(p => ids.has(p.local_id) && ids.has(p.visita_id))) });
      });
    } else if (tipo === 'goleo') {
      const filas = tablaGoleo(c.eventos, new Map(c.jugadores.map(j => [j.id, j])), eqPorId);
      out.push({ tipo, titulo: 'TABLA DE GOLEO', sub: corte, filas: filas.slice(0, 10), vacio: 'Todavía no hay goles registrados.' });
    } else if (tipo === 'ofensiva') {
      const filas = [...conJuegos].sort((a, b) => b.gf - a.gf || b.gf / b.pj - a.gf / a.pj || b.pts - a.pts);
      out.push({ tipo, titulo: 'MEJOR OFENSIVA', sub: corte, filas: filas.slice(0, 5), vacio: 'Aún no hay partidos jugados.' });
    } else if (tipo === 'defensa') {
      const filas = [...conJuegos].sort((a, b) => a.gc - b.gc || a.gc / a.pj - b.gc / b.pj || b.pts - a.pts);
      out.push({ tipo, titulo: 'MEJOR DEFENSA', sub: corte, filas: filas.slice(0, 5), vacio: 'Aún no hay partidos jugados.' });
    } else if (tipo === 'resultados') {
      const ps = jugados.filter(p => p.jornada === ultimaJ)
        .sort((a, b) => String(a.fecha || '').localeCompare(String(b.fecha || '')) || String(a.hora || '').localeCompare(String(b.hora || '')));
      out.push({ tipo, titulo: ultimaJ ? `RESULTADOS · JORNADA ${ultimaJ}` : 'RESULTADOS', sub: corte,
        sede: ps.find(p => p.cancha)?.cancha || c.torneo.sede || '', partidos: ps, eq: eqPorId, vacio: 'Aún no hay partidos jugados.' });
    } else if (tipo === 'proxima') {
      // Jornada en curso según las fechas (la de esta semana o la siguiente). Salen TODOS sus partidos
      // (los ya jugados con marcador), separados por día, con la sede.
      const j = c.jornada || jornadaEnCurso(todos) || 0;
      const orden = (a, b) => String(a.fecha || '9').localeCompare(String(b.fecha || '9')) || String(a.hora || '').localeCompare(String(b.hora || ''));
      let ps = todos.filter(p => p.jornada === j).map(p => ({ ...p, _rama: c.rama }));
      const sede = ps.find(p => p.cancha)?.cancha || c.torneo.sede || '';
      const eq = new Map(eqPorId);
      let subExtra = '';
      if (c.extra && ps.length) {
        // Partidos de la otra liga en la misma semana (de lunes a domingo) que esta jornada.
        const fechas = ps.map(p => p.fecha).filter(Boolean).sort();
        if (fechas.length) {
          const desde = lunesDe(fechas[0]), hasta = domingoDe(fechas[fechas.length - 1]);
          const otros = c.extra.partidos.filter(p => p.fecha && p.fecha >= desde && p.fecha <= hasta).map(p => ({ ...p, _rama: c.extra.rama }));
          c.extra.equipos.forEach(e => eq.set(e.id, e));
          if (otros.length) {
            const js = [...new Set(otros.map(p => p.jornada))].sort((a, b) => a - b);
            subExtra = ` · ${c.extra.rama === 'femenil' ? 'Femenil' : 'Varonil'} jornada ${js.join(' y ')}`;
            ps = ps.concat(otros);
          }
        }
      }
      // Amistosos de esa misma semana (de esta liga y, si se juntó, de la otra).
      const fJ = ps.map(p => p.fecha).filter(Boolean).sort();
      let nAmi = 0;
      if (fJ.length) {
        const ini = lunesDe(fJ[0]), fin = domingoDe(fJ[fJ.length - 1]);
        const amis = [...(c.amistosos || []).map(p => ({ ...p, _rama: c.rama })), ...(c.extra?.amistosos || []).map(p => ({ ...p, _rama: c.extra.rama }))]
          .filter(p => p.fecha && p.fecha >= ini && p.fecha <= fin).map(p => ({ ...p, _ami: true }));
        (c.eqTodos || []).forEach(e => eq.set(e.id, e));
        nAmi = amis.length; ps = ps.concat(amis);
      }
      if (nAmi) subExtra += ` · ${nAmi} amistoso${nAmi === 1 ? '' : 's'}`;
      ps.sort(orden);
      const jugadosJ = ps.filter(p => p.estado === 'jugado').length;
      out.push({ tipo, titulo: j ? `JORNADA ${j}` : 'PRÓXIMA JORNADA',
        sub: j ? `${ps.length} partidos${jugadosJ ? ` · ${jugadosJ} ya jugado${jugadosJ === 1 ? '' : 's'}` : ''}${subExtra}` : '',
        sede, partidos: ps, eq, mezcla: new Set(ps.map(p => p._rama)).size > 1, marcarAmi: true, vacio: 'No hay partidos en esta jornada.' });
    } else if (tipo === 'amistosos') {
      // Amistosos (no cuentan en la tabla) desde el lunes de esta semana. Si se pidió juntar la otra liga,
      // salen también sus amistosos y sus juegos de jornada de esas mismas semanas.
      const desde = lunesDe(isoDe(new Date()));
      const eq = new Map((c.eqTodos || c.equipos).map(e => [e.id, e]));
      const ami = (lista, rama) => (lista || []).map(p => ({ ...p, _rama: rama, _ami: true }));
      let ps = ami(c.amistosos, c.rama).concat(c.extra ? ami(c.extra.amistosos, c.extra.rama) : [])
        .filter(p => !p.fecha || p.fecha >= desde);
      let subLiga = '';
      const fechas = ps.map(p => p.fecha).filter(Boolean).sort();
      if (c.extra && fechas.length) {
        const ini = lunesDe(fechas[0]), fin = domingoDe(fechas[fechas.length - 1]);
        const liga = c.extra.partidos.filter(p => p.fecha && p.fecha >= ini && p.fecha <= fin).map(p => ({ ...p, _rama: c.extra.rama }));
        if (liga.length) {
          const js = [...new Set(liga.map(p => p.jornada))].sort((x, y) => x - y);
          subLiga = ` · ${c.extra.rama === 'femenil' ? 'Femenil' : 'Varonil'} jornada ${js.join(' y ')}`;
          ps = ps.concat(liga);
        }
      }
      ps.sort((x, y) => String(x.fecha || '9').localeCompare(String(y.fecha || '9')) || String(x.hora || '').localeCompare(String(y.hora || '')));
      const nA = ps.filter(p => p._ami).length;
      out.push({ tipo, titulo: subLiga ? 'PARTIDOS DE LA SEMANA' : 'PARTIDOS AMISTOSOS',
        sub: ps.length ? `${nA} amistoso${nA === 1 ? '' : 's'}${subLiga || ' · no cuentan para la tabla'}` : '',
        sede: ps.find(p => p.cancha)?.cancha || c.torneo.sede || '', partidos: ps, eq,
        mezcla: new Set(ps.map(p => p._rama)).size > 1, marcarAmi: !!subLiga,
        vacio: 'No hay amistosos programados.' });
    } else if (tipo === 'limpio') {
      const m = new Map(c.equipos.map(e => [e.id, { equipo: e, amarilla: 0, roja: 0, azul: 0 }]));
      const jPorId = new Map(c.jugadores.map(j => [j.id, j]));
      for (const ev of c.eventos) {
        if (ev.tipo === 'gol') continue;
        const r = m.get(ev.equipo_id || jPorId.get(ev.jugador_id)?.equipo_id);
        if (r && r[ev.tipo] != null) r[ev.tipo]++;
      }
      const pj = new Map(tabla.map(f => [f.equipo.id, f.pj]));
      const filas = [...m.values()].filter(r => pj.get(r.equipo.id) > 0)
        .map(r => ({ ...r, puntos: r.amarilla + r.azul + r.roja * 3 }))
        .sort((a, b) => a.puntos - b.puntos || a.roja - b.roja || a.equipo.nombre.localeCompare(b.equipo.nombre, 'es'));
      out.push({ tipo, titulo: 'JUEGO LIMPIO', sub: corte, filas: filas.slice(0, 6), vacio: 'Aún no hay partidos jugados.' });
    }
  }
  return out;
}

// ---------- dibujo ----------
function caja(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}
// Escribe ajustando el tamaño para que quepa en maxW.
function texto(g, s, x, y, { size = 40, peso = '700', fuente = FUENTE, color = '#fff', alin = 'left', maxW = 9999, min = 18, base = 'alphabetic' } = {}) {
  s = String(s ?? '');
  let t = size;
  do { g.font = `${peso} ${t}px ${fuente}`; if (g.measureText(s).width <= maxW) break; t -= 2; } while (t > min);
  if (g.measureText(s).width > maxW) { while (s.length > 1 && g.measureText(s + '…').width > maxW) s = s.slice(0, -1); s += '…'; }
  g.fillStyle = color; g.textAlign = alin; g.textBaseline = base; g.fillText(s, x, y);
  return t;
}

function fondoCubrir(g, img, W, H) {
  const k = Math.max(W / img.width, H / img.height);
  const w = img.width * k, h = img.height * k;
  g.drawImage(img, (W - w) * 0.6, (H - h) * 0.5, w, h);
}

// Copia borrosa del fondo (para el efecto vidrio) sin depender de ctx.filter, que Safari no siempre tiene.
function fondoBorroso(lienzo) {
  const W = lienzo.width, H = lienzo.height;
  const chico = document.createElement('canvas'); chico.width = Math.round(W / 24); chico.height = Math.round(H / 24);
  const g1 = chico.getContext('2d'); g1.imageSmoothingQuality = 'high'; g1.drawImage(lienzo, 0, 0, chico.width, chico.height);
  const medio = document.createElement('canvas'); medio.width = Math.round(W / 6); medio.height = Math.round(H / 6);
  const g2 = medio.getContext('2d'); g2.imageSmoothingQuality = 'high'; g2.drawImage(chico, 0, 0, medio.width, medio.height);
  return medio;
}

function vidrio(g, borroso, x, y, w, h, r, col, fuerte = false) {
  const W = g.canvas.width, H = g.canvas.height;
  g.save();
  g.shadowColor = 'rgba(0,0,0,.35)'; g.shadowBlur = 40; g.shadowOffsetY = 14;
  caja(g, x, y, w, h, r); g.fillStyle = 'rgba(0,0,0,.25)'; g.fill();
  g.restore();
  g.save(); caja(g, x, y, w, h, r); g.clip();
  g.drawImage(borroso, 0, 0, W, H);
  const lg = g.createLinearGradient(x, y, x + w, y + h);
  lg.addColorStop(0, fuerte ? 'rgba(255,255,255,.26)' : 'rgba(255,255,255,.20)');
  lg.addColorStop(1, fuerte ? 'rgba(255,255,255,.10)' : 'rgba(255,255,255,.06)');
  g.fillStyle = col.tinte + (fuerte ? '.30)' : '.38)'); g.fillRect(x, y, w, h);
  g.fillStyle = lg; g.fillRect(x, y, w, h);
  const brillo = g.createLinearGradient(0, y, 0, y + Math.min(140, h * .4));
  brillo.addColorStop(0, 'rgba(255,255,255,.22)'); brillo.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = brillo; g.fillRect(x, y, w, Math.min(140, h * .4));
  g.restore();
  caja(g, x + .75, y + .75, w - 1.5, h - 1.5, r); g.lineWidth = 1.5; g.strokeStyle = 'rgba(255,255,255,.42)'; g.stroke();
}

function logoCirculo(g, img, cx, cy, r) {
  g.save();
  g.shadowColor = 'rgba(0,0,0,.4)'; g.shadowBlur = 24;
  g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fillStyle = '#fff'; g.fill();
  g.restore();
  g.save(); g.beginPath(); g.arc(cx, cy, r - 4, 0, Math.PI * 2); g.clip();
  g.drawImage(img, cx - r + 4, cy - r + 4, (r - 4) * 2, (r - 4) * 2); g.restore();
  g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.lineWidth = 4; g.strokeStyle = 'rgba(255,255,255,.9)'; g.stroke();
}

function pastilla(g, x, y, w, h, color, s, size = 30) {
  caja(g, x, y, w, h, h / 2); g.fillStyle = color; g.fill();
  texto(g, s, x + w / 2, y + h / 2 + 1, { size, fuente: FUENTE_T, peso: '400', alin: 'center', base: 'middle', maxW: w - 12 });
}

export async function dibujarFlyer(f, { rama, torneo, formato = 'post' }) {
  const col = COLORES[rama] || COLORES.varonil;
  const W = 1080, H = formato === 'historia' ? 1920 : 1350;
  try { await Promise.all([document.fonts?.load(`400 60px "Archivo Black"`), document.fonts?.load(`700 30px ${FUENTE}`)]); } catch { /* usa la de respaldo */ }
  const [bg, logo, logoOtra] = await Promise.all([
    cargarImg('img/cancha-noche.jpg'),
    cargarImg(rama === 'femenil' ? 'img/logo-femenil.png' : 'img/logo-varonil.png'),
    cargarImg(rama === 'femenil' ? 'img/logo-varonil.png' : 'img/logo-femenil.png'),
  ]);
  const lienzo = document.createElement('canvas'); lienzo.width = W; lienzo.height = H;
  const g = lienzo.getContext('2d');

  // Fondo: foto + velo oscuro con el color de la liga
  fondoCubrir(g, bg, W, H);
  const velo = g.createLinearGradient(0, 0, 0, H);
  velo.addColorStop(0, col.tinte + '.82)'); velo.addColorStop(.35, 'rgba(0,0,0,.45)'); velo.addColorStop(1, 'rgba(0,0,0,.78)');
  g.fillStyle = velo; g.fillRect(0, 0, W, H);
  const halo = g.createRadialGradient(W * .85, H * .05, 10, W * .85, H * .05, W * .9);
  halo.addColorStop(0, col.fuerte + '88'); halo.addColorStop(1, col.fuerte + '00');
  g.fillStyle = halo; g.fillRect(0, 0, W, H);
  const borroso = fondoBorroso(lienzo);

  const M = 60; // margen
  const top = formato === 'historia' ? 150 : 56;

  // Encabezado: logo de la liga, nombre y torneo
  logoCirculo(g, logo, M + 78, top + 78, 78);
  logoCirculo(g, logoOtra, M + 140, top + 140, 28);
  texto(g, col.liga, M + 190, top + 62, { size: 40, fuente: FUENTE_T, peso: '400', maxW: W - M * 2 - 190 });
  texto(g, 'FÚTBOL 7 · TEOCALTICHE', M + 190, top + 104, { size: 28, peso: '800', color: col.claro, maxW: W - M * 2 - 190 });
  texto(g, torneo.nombre, M + 190, top + 142, { size: 26, peso: '600', color: 'rgba(255,255,255,.8)', maxW: W - M * 2 - 190 });

  // Título grande
  let y = top + 252;
  texto(g, f.titulo, M, y, { size: 84, fuente: FUENTE_T, peso: '400', maxW: W - M * 2, min: 44 });
  g.fillStyle = col.claro; caja(g, M, y + 22, 140, 10, 5); g.fill();
  if (f.sub) texto(g, f.sub, M + 160, y + 34, { size: 28, peso: '600', color: 'rgba(255,255,255,.88)', maxW: W - M * 2 - 160 });
  y += 66;

  // Panel principal
  const pie = formato === 'historia' ? 330 : 260;
  const px = M - 10, pw = W - (M - 10) * 2, ph = H - y - pie;
  vidrio(g, borroso, px, y, pw, ph, 44, col);
  const area = { x: px + 36, y: y + 36, w: pw - 72, h: ph - 72 };
  const lleno = (f.filas && f.filas.length) || (f.partidos && f.partidos.length);
  if (!lleno) texto(g, f.vacio || 'Sin datos', W / 2, y + ph / 2, { size: 40, alin: 'center', base: 'middle', maxW: area.w });
  else ({ tabla: pTabla, goleo: pGoleo, ofensiva: pEquipoTop, defensa: pEquipoTop, limpio: pEquipoTop, resultados: pPartidos, proxima: pPartidos, amistosos: pPartidos })[f.tipo](g, f, area, col, borroso);

  // Pie: página y QR para ver más estadísticas
  const qrT = 170, yq = H - pie + 30, xq = W - M - qrT;
  vidrio(g, borroso, M - 10, yq - 6, W - (M - 10) * 2, qrT + 12, 30, col, true);
  dibujarQR(g, `https://myligateocal.com/#/${rama === 'femenil' ? 'femenil' : 'varonil'}`, xq, yq, qrT);
  const anchoT = xq - M - 30;
  texto(g, '¿QUIERES VER MÁS ESTADÍSTICAS?', M + 20, yq + 46, { size: 28, peso: '800', color: col.claro, maxW: anchoT });
  texto(g, 'MYLIGATEOCAL.COM', M + 20, yq + 106, { size: 54, fuente: FUENTE_T, peso: '400', maxW: anchoT });
  texto(g, 'Escanea el código QR o entra a la página', M + 20, yq + 146, { size: 24, peso: '600', color: 'rgba(255,255,255,.85)', maxW: anchoT });
  const yp = yq + qrT + 42;
  texto(g, `Dirección de Ligas Juveniles · Teocaltiche, Jal. · Actualizado: ${hoyTxt()}`, W / 2, yp, { size: 20, peso: '600', color: 'rgba(255,255,255,.7)', alin: 'center', maxW: W - M * 2 });

  return await new Promise(ok => lienzo.toBlob(ok, 'image/png'));
}

// QR (librería js/vendor/qrcode.js, ya cargada en la página) en un cuadro blanco.
function dibujarQR(g, url, x, y, tam) {
  caja(g, x, y, tam, tam, 18); g.fillStyle = '#fff'; g.fill();
  if (!window.qrcode) return;
  const q = window.qrcode(0, 'M'); q.addData(url); q.make();
  const n = q.getModuleCount(), m = 12, k = (tam - m * 2) / n;
  g.fillStyle = '#0b1410';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++)
    if (q.isDark(r, c)) g.fillRect(Math.floor(x + m + c * k), Math.floor(y + m + r * k), Math.ceil(k), Math.ceil(k));
}

function pTabla(g, f, a, col) {
  const cols = [['PJ', 70], ['G', 62], ['E', 62], ['P', 62], ['DIF', 84], ['PTS', 96]];
  const anchoNums = cols.reduce((s, c) => s + c[1], 0);
  const n = f.filas.length;
  const cab = 50;
  const alto = Math.min(100, Math.floor((a.h - cab) / Math.max(n, 1)));
  const fs = Math.max(20, Math.min(38, Math.round(alto * .42)));
  let x = a.x + a.w;
  const xs = [];
  for (let i = cols.length - 1; i >= 0; i--) { x -= cols[i][1]; xs[i] = x + cols[i][1] / 2; }
  texto(g, 'EQUIPO', a.x + 80, a.y + 30, { size: 22, peso: '800', color: 'rgba(255,255,255,.7)' });
  cols.forEach(([t], i) => texto(g, t, xs[i], a.y + 30, { size: 22, peso: '800', color: i === cols.length - 1 ? col.claro : 'rgba(255,255,255,.7)', alin: 'center' }));
  f.filas.forEach((r, i) => {
    const y = a.y + cab + i * alto;
    if (i % 2 === 0) { caja(g, a.x - 10, y + 3, a.w + 20, alto - 6, 16); g.fillStyle = 'rgba(255,255,255,.08)'; g.fill(); }
    const mid = y + alto / 2 + 1;
    const top3 = i < 3;
    caja(g, a.x, mid - alto * .32, 56, alto * .64, alto * .32);
    g.fillStyle = i === 0 ? col.fuerte : top3 ? 'rgba(255,255,255,.28)' : 'rgba(255,255,255,.12)'; g.fill();
    texto(g, i + 1, a.x + 28, mid, { size: fs, fuente: FUENTE_T, peso: '400', alin: 'center', base: 'middle' });
    texto(g, r.equipo.nombre, a.x + 80, mid, { size: fs, peso: '800', base: 'middle', maxW: a.w - anchoNums - 96 });
    const vals = [r.pj, r.g, r.e, r.p, (r.dif > 0 ? '+' : '') + r.dif, r.pts];
    vals.forEach((v, k) => texto(g, v, xs[k], mid, k === 5
      ? { size: fs + 4, fuente: FUENTE_T, peso: '400', alin: 'center', base: 'middle', color: col.claro }
      : { size: fs - 2, peso: '700', alin: 'center', base: 'middle', color: 'rgba(255,255,255,.92)' }));
  });
}

function pGoleo(g, f, a, col, borroso) {
  const max = f.filas[0].goles;
  const lideres = f.filas.filter(r => r.goles === max);
  // Tarjeta del líder
  const hL = 230;
  vidrio(g, borroso, a.x - 6, a.y - 6, a.w + 12, hL, 32, col, true);
  texto(g, lideres.length > 1 ? 'LÍDERES DE GOLEO' : 'LÍDER DE GOLEO', a.x + 30, a.y + 48, { size: 26, peso: '800', color: col.claro });
  const nombres = lideres.slice(0, 2).map(r => r.jugador.nombre).join(' · ') + (lideres.length > 2 ? ` y ${lideres.length - 2} más` : '');
  texto(g, nombres, a.x + 30, a.y + 118, { size: 56, fuente: FUENTE_T, peso: '400', maxW: a.w - 260, min: 28 });
  texto(g, lideres.length > 1 ? 'Empatados en el primer lugar' : (lideres[0].equipo?.nombre || ''), a.x + 30, a.y + 168, { size: 32, peso: '700', color: 'rgba(255,255,255,.85)', maxW: a.w - 260 });
  texto(g, max, a.x + a.w - 110, a.y + 140, { size: 130, fuente: FUENTE_T, peso: '400', alin: 'center', color: col.claro });
  texto(g, max === 1 ? 'GOL' : 'GOLES', a.x + a.w - 110, a.y + 186, { size: 26, peso: '800', alin: 'center' });
  // Lista
  const y0 = a.y + hL + 30;
  const filas = f.filas.slice(0, Math.max(3, Math.floor((a.y + a.h - y0) / 58))); // en publicación caben ~8, en historia 10
  const n = filas.length;
  const alto = Math.min(90, Math.floor((a.y + a.h - y0) / n));
  const fs = Math.max(22, Math.min(34, Math.round(alto * .42)));
  let pos = 0, prev = null;
  filas.forEach((r, i) => {
    if (r.goles !== prev) { pos = i + 1; prev = r.goles; }
    const y = y0 + i * alto, mid = y + alto / 2 + 1;
    if (i % 2 === 0) { caja(g, a.x - 10, y + 3, a.w + 20, alto - 6, 16); g.fillStyle = 'rgba(255,255,255,.08)'; g.fill(); }
    texto(g, pos, a.x + 26, mid, { size: fs, fuente: FUENTE_T, peso: '400', alin: 'center', base: 'middle', color: pos === 1 ? col.claro : '#fff' });
    texto(g, r.jugador.nombre, a.x + 70, mid, { size: fs, peso: '800', base: 'middle', maxW: a.w * .5 });
    texto(g, r.equipo?.nombre || '', a.x + a.w - 120, mid, { size: fs - 4, peso: '600', base: 'middle', alin: 'right', color: 'rgba(255,255,255,.75)', maxW: a.w * .32 });
    pastilla(g, a.x + a.w - 92, mid - alto * .32, 92, alto * .64, pos === 1 ? col.fuerte : 'rgba(255,255,255,.18)', r.goles, fs);
  });
}

// Mejor ofensiva / defensa / juego limpio: el primero en grande y un ranking debajo.
function pEquipoTop(g, f, a, col, borroso) {
  const cfg = {
    ofensiva: { val: r => r.gf, et: 'GOLES A FAVOR', det: r => `${r.pj} PJ · ${(r.gf / r.pj).toFixed(1)} goles por partido` },
    defensa: { val: r => r.gc, et: 'GOLES EN CONTRA', det: r => `${r.pj} PJ · ${(r.gc / r.pj).toFixed(1)} recibidos por partido` },
    limpio: { val: r => r.puntos, et: 'PUNTOS DE TARJETA', det: r => `${r.amarilla} amarillas · ${r.azul} azules · ${r.roja} rojas` },
  }[f.tipo];
  const r0 = f.filas[0];
  const hL = 300;
  vidrio(g, borroso, a.x - 6, a.y - 6, a.w + 12, hL, 32, col, true);
  texto(g, '1er LUGAR', a.x + 30, a.y + 50, { size: 26, peso: '800', color: col.claro });
  texto(g, r0.equipo.nombre, a.x + 30, a.y + 136, { size: 70, fuente: FUENTE_T, peso: '400', maxW: a.w - 300, min: 30 });
  texto(g, cfg.det(r0), a.x + 30, a.y + 196, { size: 30, peso: '700', color: 'rgba(255,255,255,.88)', maxW: a.w - 300 });
  if (f.tipo === 'limpio') texto(g, 'Amarilla y azul = 1 punto · Roja = 3 puntos', a.x + 30, a.y + 244, { size: 22, peso: '600', color: 'rgba(255,255,255,.65)', maxW: a.w - 300 });
  texto(g, cfg.val(r0), a.x + a.w - 125, a.y + 172, { size: 150, fuente: FUENTE_T, peso: '400', alin: 'center', color: col.claro });
  texto(g, cfg.et, a.x + a.w - 125, a.y + 230, { size: 22, peso: '800', alin: 'center', maxW: 240 });
  const resto = f.filas.slice(1);
  if (!resto.length) return;
  const y0 = a.y + hL + 40;
  texto(g, 'LE SIGUEN', a.x, y0, { size: 24, peso: '800', color: 'rgba(255,255,255,.7)' });
  const alto = Math.min(110, Math.floor((a.y + a.h - y0 - 20) / resto.length));
  const fs = Math.max(22, Math.min(38, Math.round(alto * .38)));
  resto.forEach((r, i) => {
    const y = y0 + 20 + i * alto, mid = y + alto / 2;
    caja(g, a.x - 10, y + 6, a.w + 20, alto - 12, 20); g.fillStyle = 'rgba(255,255,255,.09)'; g.fill();
    texto(g, i + 2, a.x + 30, mid, { size: fs, fuente: FUENTE_T, peso: '400', alin: 'center', base: 'middle' });
    texto(g, r.equipo.nombre, a.x + 80, mid - fs * .35, { size: fs, peso: '800', base: 'middle', maxW: a.w - 260 });
    texto(g, cfg.det(r), a.x + 80, mid + fs * .6, { size: Math.round(fs * .6), peso: '600', base: 'middle', color: 'rgba(255,255,255,.7)', maxW: a.w - 260 });
    texto(g, cfg.val(r), a.x + a.w - 60, mid + 2, { size: fs + 8, fuente: FUENTE_T, peso: '400', alin: 'center', base: 'middle', color: col.claro });
  });
}

function pPartidos(g, f, a, col) {
  // Renglones: encabezado por día y luego sus partidos.
  const filas = [];
  let dia = null;
  for (const p of f.partidos) {
    if (p.fecha !== dia) { dia = p.fecha; filas.push({ dia }); }
    filas.push({ p });
  }
  const sedeAlto = f.sede ? 64 : 0;
  if (f.sede) {
    caja(g, a.x - 10, a.y, a.w + 20, 50, 25); g.fillStyle = col.fuerte + 'cc'; g.fill();
    texto(g, `SEDE: ${f.sede}`, a.x + a.w / 2, a.y + 26, { size: 26, peso: '800', alin: 'center', base: 'middle', maxW: a.w - 30 });
  }
  if (f.mezcla) {
    const yl = a.y + sedeAlto - 4;
    [['varonil', 'Liga Juvenil Varonil'], ['femenil', 'Liga Juvenil Femenil']].forEach(([r, txt], i) => {
      const x = a.x + i * (a.w / 2);
      caja(g, x, yl, 34, 22, 8); g.lineWidth = 3; g.strokeStyle = COLORES[r].claro; g.stroke();
      texto(g, txt, x + 44, yl + 12, { size: 20, peso: '700', base: 'middle', color: COLORES[r].claro, maxW: a.w / 2 - 50 });
    });
  }
  const leyenda = f.mezcla ? 34 : 0;
  const dias = filas.filter(r => r.dia !== undefined).length, nP = f.partidos.length;
  const libre = a.h - sedeAlto - leyenda;
  // Si son muchos partidos, se encogen los renglones para que quepan todos.
  const altoDia = nP * 54 + dias * 48 > libre ? 36 : 48;
  const alto = Math.max(34, Math.min(150, Math.floor((libre - dias * altoDia) / nP)));
  const fs = Math.max(20, Math.min(38, Math.round(alto * .28)));
  const centro = a.x + a.w / 2, anchoM = Math.max(150, Math.min(190, alto * 1.4)), lado = (a.w - anchoM) / 2 - 20 - (f.mezcla || f.marcarAmi ? 40 : 0);
  let y = a.y + sedeAlto + leyenda;
  for (const r of filas) {
    if (r.dia !== undefined) {
      texto(g, fechaLarga(r.dia).toUpperCase(), a.x + 4, y + altoDia - 14, { size: 24, peso: '800', color: col.claro, maxW: a.w });
      y += altoDia; continue;
    }
    const p = r.p, mid = y + alto / 2;
    const otraLiga = f.mezcla && p._rama === 'femenil' ? COLORES.femenil : f.mezcla && p._rama === 'varonil' ? COLORES.varonil : null;
    caja(g, a.x - 10, y + 5, a.w + 20, alto - 10, 22);
    g.fillStyle = otraLiga ? otraLiga.fuerte + '40' : 'rgba(255,255,255,.09)'; g.fill();
    if (otraLiga) { g.lineWidth = 4; g.strokeStyle = otraLiga.claro; g.stroke(); }
    const L = f.eq.get(p.local_id)?.nombre || '', V = f.eq.get(p.visita_id)?.nombre || '';
    const jugado = p.estado === 'jugado' && p.goles_local != null;
    const ami = p._ami && f.marcarAmi;
    if (otraLiga) texto(g, p._rama === 'femenil' ? 'FEM' : 'VAR', a.x + 2, ami ? mid - 8 : mid, { size: 15, peso: '900', base: 'middle', color: otraLiga.claro });
    if (ami) texto(g, 'AMIST.', a.x + 2, otraLiga ? mid + 9 : mid, { size: 12, peso: '900', base: 'middle', color: '#ffd76a' });
    const gL = Number(p.goles_local), gV = Number(p.goles_visita);
    const pen = jugado ? ganadorPenales(p) : null; // empate definido en penales
    texto(g, L, centro - anchoM / 2 - 20, mid, { size: fs, peso: '800', alin: 'right', base: 'middle', maxW: lado,
      color: jugado && (gL < gV || pen === 'visita') ? 'rgba(255,255,255,.7)' : '#fff' });
    texto(g, V, centro + anchoM / 2 + 20, mid, { size: fs, peso: '800', base: 'middle', maxW: lado,
      color: jugado && (gV < gL || pen === 'local') ? 'rgba(255,255,255,.7)' : '#fff' });
    caja(g, centro - anchoM / 2, mid - alto * .3, anchoM, alto * .6, 18);
    g.fillStyle = jugado ? (otraLiga || col).fuerte : 'rgba(255,255,255,.16)'; g.fill();
    g.lineWidth = 1.5; g.strokeStyle = 'rgba(255,255,255,.4)'; g.stroke();
    const enCaja = jugado ? `${gL} - ${gV}${pen && alto < 64 ? ` (${p.penales_local}-${p.penales_visita})` : ''}` : p.estado === 'suspendido' ? 'SUSP.' : (hora(p.hora) || 'VS');
    texto(g, enCaja, centro, mid + 2, { size: jugado ? fs + 8 : fs, fuente: FUENTE_T, peso: '400', alin: 'center', base: 'middle', maxW: anchoM - 16 });
    if (pen && alto >= 64) texto(g, `PENALES ${p.penales_local}-${p.penales_visita}`, centro, mid + alto * .3 + 14, { size: 15, peso: '900', alin: 'center', color: '#ffd76a' });
    else if (jugado && f.tipo !== 'resultados' && alto >= 64) texto(g, 'FINAL', centro, mid + alto * .3 + 14, { size: 14, peso: '800', alin: 'center', color: 'rgba(255,255,255,.75)' });
    const mismaSede = (x, y) => { x = String(x || '').toLowerCase().trim(); y = String(y || '').toLowerCase().trim(); return !x || !y || x.includes(y) || y.includes(x); };
    if (!mismaSede(p.cancha, f.sede)) texto(g, p.cancha, centro, y + alto - 8, { size: 16, peso: '600', alin: 'center', color: 'rgba(255,255,255,.75)', maxW: a.w - 40 });
    y += alto;
  }
}
