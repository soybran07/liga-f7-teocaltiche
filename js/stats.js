// Cálculos: tabla de posiciones, goleo y disciplina.

// Todos los empates (varonil y femenil) se definen en penales: ganador 2 pts, perdedor 1 pt.
export const PTS_PENALES = { ganador: 2, perdedor: 1 };

// 'local' | 'visita' | null. Solo aplica si el partido terminó empatado y hay penales capturados.
export function ganadorPenales(p) {
  if (p.goles_local == null || Number(p.goles_local) !== Number(p.goles_visita)) return null;
  if (p.penales_local == null || p.penales_visita == null || p.penales_local === '' || p.penales_visita === '') return null;
  const a = Number(p.penales_local), b = Number(p.penales_visita);
  return a > b ? 'local' : b > a ? 'visita' : null;
}

// Texto corto del marcador, con penales si los hubo: "4 – 4 (pen. 5-4)".
export function textoMarcador(p, sep = ' – ') {
  const base = `${p.goles_local}${sep}${p.goles_visita}`;
  return ganadorPenales(p) ? `${base} (pen. ${p.penales_local}-${p.penales_visita})` : base;
}

// Ida o vuelta de cada partido de liga: la 1ª vez que se enfrenta una pareja es "Ida", la 2ª "Vuelta",
// la 3ª en adelante "Vuelta 2", etc. Se ordena por jornada y fecha. Devuelve Map(partidoId → texto).
export function idaVuelta(partidos) {
  const vistos = new Map(), r = new Map();
  [...partidos].filter(p => Number(p.jornada) > 0)
    .sort((a, b) => (a.jornada - b.jornada) || String(a.fecha || '').localeCompare(String(b.fecha || '')) || String(a.hora || '').localeCompare(String(b.hora || '')))
    .forEach(p => {
      const k = p.local_id < p.visita_id ? `${p.local_id}|${p.visita_id}` : `${p.visita_id}|${p.local_id}`;
      const n = (vistos.get(k) || 0) + 1; vistos.set(k, n);
      r.set(p.id, n === 1 ? 'Ida' : n === 2 ? 'Vuelta' : `Vuelta ${n - 1}`);
    });
  return r;
}

// Etiqueta de una jornada completa: "IDA", "VUELTA" o "IDA / VUELTA" si se mezclan.
export function etiquetaJornada(lista, iv) {
  const s = new Set(lista.map(p => (iv.get(p.id) || '').startsWith('Vuelta') ? 'VUELTA' : 'IDA'));
  return s.size > 1 ? 'IDA / VUELTA' : [...s][0] || '';
}

export function tablaPosiciones(torneo, equipos, partidos) {
  const pv = Number(torneo.pts_victoria ?? 3), pe = Number(torneo.pts_empate ?? 1);
  const ppg = PTS_PENALES.ganador, ppp = PTS_PENALES.perdedor;
  const filas = new Map(equipos.map(e => [e.id, {
    equipo: e, pj: 0, g: 0, e: 0, p: 0, gpen: 0, ppen: 0, gf: 0, gc: 0, dif: 0, pts: 0, forma: [],
  }]));
  const jugados = partidos
    .filter(p => p.estado === 'jugado' && p.goles_local != null && p.goles_visita != null)
    .sort((a, b) => (a.jornada - b.jornada) || String(a.fecha).localeCompare(String(b.fecha)));
  for (const p of jugados) {
    const L = filas.get(p.local_id), V = filas.get(p.visita_id);
    if (!L || !V) continue;
    const gl = Number(p.goles_local), gv = Number(p.goles_visita);
    L.pj++; V.pj++; L.gf += gl; L.gc += gv; V.gf += gv; V.gc += gl;
    if (gl > gv) { L.g++; V.p++; L.pts += pv; L.forma.push('G'); V.forma.push('P'); }
    else if (gl < gv) { V.g++; L.p++; V.pts += pv; V.forma.push('G'); L.forma.push('P'); }
    else {
      // Empate: se define en penales. Ganador 2 pts, perdedor 1 pt. Los penales no cuentan como goles.
      L.e++; V.e++;
      const pen = ganadorPenales(p);
      if (pen === 'local') { L.pts += ppg; V.pts += ppp; L.gpen++; V.ppen++; L.forma.push('GP'); V.forma.push('PP'); }
      else if (pen === 'visita') { V.pts += ppg; L.pts += ppp; V.gpen++; L.ppen++; V.forma.push('GP'); L.forma.push('PP'); }
      else { L.pts += pe; V.pts += pe; L.forma.push('E'); V.forma.push('E'); } // empate viejo sin penales capturados
    }
  }
  const lista = [...filas.values()];
  lista.forEach(f => { f.dif = f.gf - f.gc; f.forma = f.forma.slice(-5); });
  lista.sort((a, b) => b.pts - a.pts || b.dif - a.dif || b.gf - a.gf
    || a.equipo.nombre.localeCompare(b.equipo.nombre, 'es'));
  return lista;
}

export function tablaGoleo(eventos, jugadoresPorId, equiposPorId) {
  const goles = new Map();
  for (const ev of eventos) {
    if (ev.tipo !== 'gol') continue;
    goles.set(ev.jugador_id, (goles.get(ev.jugador_id) || 0) + 1);
  }
  return [...goles.entries()]
    .map(([id, n]) => {
      const j = jugadoresPorId.get(id);
      return { jugador: j, equipo: j ? equiposPorId.get(j.equipo_id) : null, goles: n };
    })
    .filter(r => r.jugador)
    .sort((a, b) => b.goles - a.goles || a.jugador.nombre.localeCompare(b.jugador.nombre, 'es'));
}

export function tablaDisciplina(torneo, eventos, jugadoresPorId, equiposPorId) {
  const m = new Map();
  for (const ev of eventos) {
    if (ev.tipo === 'gol') continue;
    const r = m.get(ev.jugador_id) || { amarilla: 0, roja: 0, azul: 0 };
    r[ev.tipo]++;
    m.set(ev.jugador_id, r);
  }
  return [...m.entries()].map(([id, r]) => {
    const j = jugadoresPorId.get(id);
    const multa = r.amarilla * Number(torneo.multa_amarilla || 0) + r.roja * Number(torneo.multa_roja || 0)
      + r.azul * Number(torneo.multa_azul || 0);
    return { jugador: j, equipo: j ? equiposPorId.get(j.equipo_id) : null, ...r, multa };
  }).filter(r => r.jugador)
    .sort((a, b) => b.roja - a.roja || b.amarilla - a.amarilla || b.azul - a.azul);
}

// Jornada en curso según el calendario: la primera jornada cuyo último partido es hoy o después.
// Si todas ya pasaron, la última. Una jornada vieja con un juego sin capturar ya no "atora" la jornada actual.
// Si los partidos no tienen fecha, se usa la primera jornada con partidos por jugar.
export function jornadaEnCurso(partidos, hoy) {
  const ps = partidos.filter(p => p.estado !== 'borrador');
  if (!ps.length) return null;
  if (!hoy) { const d = new Date(); hoy = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
  const fin = new Map();
  ps.forEach(p => { if (p.fecha && String(p.fecha) > (fin.get(p.jornada) || '')) fin.set(p.jornada, String(p.fecha)); });
  if (fin.size) {
    const js = [...fin.keys()].sort((a, b) => a - b);
    return js.find(j => fin.get(j) >= hoy) ?? js[js.length - 1];
  }
  const prog = ps.filter(p => p.estado === 'programado');
  return prog.length ? Math.min(...prog.map(p => p.jornada)) : Math.max(...ps.map(p => p.jornada));
}
