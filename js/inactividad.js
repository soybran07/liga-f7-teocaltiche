// Cierre de sesión automático por inactividad (admin, finanzas, captura y capitanes).
// La última actividad se guarda en el teléfono, así que cuenta para todas las pestañas y también
// al volver a abrir la página. El público, los links de capitán y el modo demo no se ven afectados.
import { db, marcarActividad, sesionRestante, sesionDeOtro, cerrarPorInactividad } from './db.js';

const AVISO = 2 * 60 * 1000;      // el aviso sale 2 minutos antes
const CADA = 5000;                // no guardar la actividad más de una vez cada 5 s
let ultima = 0, caja = null, vencidaAvisada = false, alCerrar = () => {}, alVencer = () => {};

const conSesion = () => db.modo === 'supabase' && !!db.user;
const hayRed = () => navigator.onLine && !db.offline;

function quitarAviso() { caja?.remove(); caja = null; }

function pintarAviso(ms) {
  if (!caja) {
    caja = document.createElement('div');
    caja.className = 'aviso-inactivo';
    caja.setAttribute('role', 'alertdialog');
    caja.setAttribute('aria-label', 'Tu sesión está por cerrarse');
    caja.innerHTML = `<b>¿Sigues ahí?</b><span>Por seguridad, tu sesión se cierra en <strong></strong>.</span>
      <button type="button" class="btn">Seguir conectado</button>`;
    caja.querySelector('button').addEventListener('click', () => actividad(true));
    document.body.appendChild(caja);
  }
  const s = Math.ceil(ms / 1000);
  caja.querySelector('strong').textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

// Una sesión ya vencida no se revive tocando la pantalla: hay que volver a poner la contraseña.
function actividad(ya = false) {
  if (!conSesion()) return;
  if (sesionRestante() <= 0) { revisarInactividad(); return; }
  if (!ya && !caja && Date.now() - ultima < CADA) return;
  ultima = Date.now();
  marcarActividad();
  quitarAviso();
}

export async function revisarInactividad() {
  if (!conSesion()) { quitarAviso(); vencidaAvisada = false; return; }
  if (sesionDeOtro()) { location.reload(); return; } // en otra pestaña entró otro usuario
  const ms = sesionRestante();
  if (ms > 0) {
    vencidaAvisada = false;
    if (ms <= AVISO) pintarAviso(ms); else quitarAviso();
    return;
  }
  quitarAviso();
  const uid = db.user.id;
  if (await cerrarPorInactividad()) { alCerrar(uid); return; }
  // Sin señal o con cambios por enviar: se cierra en cuanto se manden.
  if (conSesion() && !vencidaAvisada) { vencidaAvisada = true; alVencer(); }
}

export function vigilarInactividad(opciones) {
  ({ alCerrar, alVencer } = opciones);
  // Dentro del aviso solo cuenta su botón: si se quitara al apoyar el dedo, el clic caería en lo que está debajo.
  for (const ev of ['pointerdown', 'keydown', 'wheel', 'touchmove']) {
    window.addEventListener(ev, e => { if (!caja?.contains(e.target)) actividad(); }, { capture: true, passive: true });
  }
  // Si la sesión ya venció (por ejemplo, el celular estuvo guardado), el primer toque no debe mover nada.
  for (const ev of ['click', 'submit', 'change']) {
    window.addEventListener(ev, e => {
      if (!conSesion() || !hayRed() || sesionRestante() > 0) return;
      e.preventDefault(); e.stopImmediatePropagation();
      revisarInactividad();
    }, { capture: true });
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) revisarInactividad(); });
  window.addEventListener('pageshow', () => revisarInactividad());
  setInterval(revisarInactividad, 1000);
}
