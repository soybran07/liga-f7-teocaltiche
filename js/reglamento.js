// Reglamento oficial de la Liga Juvenil de Fútbol 7 Teocaltiche (#/reglamento).
// Base: Reglas de Juego de la FMF7 (julio 2024) adaptadas a nuestra cancha + acuerdos de la mesa directiva.
// Para cambiar una regla, edita el texto de aquí abajo y sube el cambio.

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Dirección pública del reglamento y su QR (para la portada, la cédula y lo que se imprima).
export const urlReglamento = () => `${location.origin}${location.pathname}#/reglamento`;
export function qrReglamento() {
  if (!window.qrcode) return '';
  const q = window.qrcode(0, 'M');
  q.addData(urlReglamento()); q.make();
  return q.createSvgTag({ cellSize: 2, margin: 0, scalable: true });
}

export const VERSION_REGLAMENTO = 'Temporada 2026-2027 · Versión diciembre 2026';

// Capítulos: [título, [artículos]]. Un artículo es texto o [texto, [incisos]].
const CAPITULOS = [
  ['Disposiciones generales', [
    'Este reglamento rige a la Liga Juvenil de Fútbol 7 Teocaltiche en sus dos ramas: <b>Varonil</b> y <b>Femenil</b>. Lo aplican la mesa directiva, el cuerpo arbitral, los capitanes, los jugadores y las porras de cada equipo.',
    'Lo que no esté previsto aquí se resolverá con las Reglas de Juego de la Federación Mexicana de Fútbol 7 (FMF7) y, en último caso, por acuerdo de la mesa directiva.',
    ['La mesa directiva (mesa de control) está formada por:', ['Presidente', 'Secretario', 'Tesorera', 'Dos vocales']],
    'Las decisiones de la mesa directiva y del árbitro son definitivas. Toda inconformidad la presenta únicamente el capitán, por escrito o en persona, ante la mesa directiva y nunca durante el partido.',
  ]],
  ['La cancha y el balón', [
    'La cancha es de <b>pasto sintético, cerrada con paredes y malla</b>, con techo (domo).',
    'Cada equipo debe presentar <b>mínimo 2 balones del No. 5 en buen estado</b> al inicio del partido.',
    'El árbitro decide con qué balón se juega y si un balón no está en condiciones.',
  ]],
  ['Equipos, jugadores y registro', [
    'Cada equipo juega con <b>7 jugadores</b>, uno de ellos portero. <b>Para empezar el partido se necesitan mínimo 5 jugadores.</b> Si durante el juego un equipo se queda con 4 o menos (por expulsiones o lesiones), el árbitro da por terminado el partido.',
    'Los cambios son <b>ilimitados</b> y se pueden hacer con el balón en juego, <b>exclusivamente por la puerta de su banca</b>: primero sale el jugador y después entra el que lo sustituye. Un jugador que salió puede volver a entrar.',
    'Cualquier entrada o salida de la cancha durante el juego (cambios, lesiones o cualquier otra situación) debe hacerse <b>únicamente por la puerta de la banca de su equipo</b>. El jugador que se brinque o salte para entrar o salir provoca <b>falta acumulativa inmediata</b>.',
    'El jugador que sale de cambio debe quedarse en la banca de su equipo. <b>Si abandona la banca y se va a las gradas mientras el balón está en juego, ya no puede regresar a la cancha</b> en ese partido y se marca <b>1 falta acumulativa</b> a su equipo.',
    'Cualquier jugador puede cambiar de lugar con el portero avisando antes al árbitro y con el juego detenido.',
    ['Para jugar, cada jugador debe:', [
      'Estar dado de alta por su capitán en la página de la liga (con CURP y fecha de nacimiento) y aprobado por la mesa directiva.',
      'Tener pagado su <b>registro</b> y presentar su <b>credencial con QR</b>.',
      'No tener suspensión vigente ni multas pendientes (ver capítulo de sanciones).',
    ]],
    '<b>Jugadores de 17 años:</b> solo puede haber <b>un jugador de 17 años en la cancha por equipo</b> al mismo tiempo; los demás pueden estar en la banca.',
    'Un jugador solo puede jugar en <b>un equipo por temporada</b>.',
    'Las bajas de jugadores las solicita el capitán y las aprueba el presidente.',
    'Solo aparecen en la cédula arbitral los jugadores que pueden jugar. Quien no aparezca en la cédula no puede entrar a la cancha.',
  ]],
  ['Uniforme y seguridad', [
    'El uniforme mínimo es la <b>playera del mismo color para todo el equipo</b>, con número. Short y medias se recomiendan del mismo color, pero no es obligatorio.',
    'El portero usa un color diferente al de los demás jugadores y al del árbitro.',
    '<b>Las espinilleras son obligatorias.</b> Jugar sin ellas se castiga con <b>1 falta directa acumulativa</b> cada vez que el árbitro o la mesa lo detecte durante el juego. Se juega con tenis o tacos para pasto sintético.',
    'Están prohibidos aretes, cadenas, anillos, pulseras, gorras y cualquier objeto que pueda lastimar. El jugador que no se los quite no puede jugar.',
  ]],
  ['Duración y forma de juego', [
    'El partido se juega en <b>dos tiempos de 25 minutos</b> con un descanso de hasta 5 minutos. Al medio tiempo los equipos cambian de lado.',
    'La tolerancia para presentarse es de <b>10 minutos</b> después de la hora programada. Si un equipo no completa 5 jugadores a tiempo, pierde el partido por default.',
    'Los partidos del torneo se sortean a <b>ida y vuelta</b>: cada equipo se enfrenta <b>dos veces</b> con cada rival.',
    ['Al terminar la fase regular:', ['Los lugares <b>1 y 2</b> de la tabla pasan <b>directamente a semifinales</b>.', 'Los equipos del <b>3.º al 8.º lugar</b> juegan <b>repechaje</b>: <b>3.º vs 8.º</b>, <b>4.º vs 7.º</b> y <b>5.º vs 6.º</b>.', 'De los 3 ganadores del repechaje, el que haya quedado <b>más arriba en la tabla</b> pasa a semifinales y juega contra el <b>1.er lugar</b>.', 'Los otros 2 ganadores juegan entre sí, y el ganador pasa a semifinales contra el <b>2.º lugar</b>.', 'Los ganadores de las semifinales juegan la <b>final</b>. Los perdedores de las semifinales juegan por el <b>3.er lugar</b> el mismo día de la final, en el partido previo a la final.', 'En la liguilla, si un partido termina empatado, el ganador se define en penales.']],
    ['Premios de la temporada:', ['<b>1.er lugar</b>, <b>2.º lugar</b> y <b>3.er lugar</b>.', '<b>Mejor portero.</b>', '<b>Campeón goleador.</b>']],
  ]],
  ['Reglas de juego de la liga', [
    '<b>Prohibido barrerse.</b> Toda barrida es falta, aunque no haya contacto con el rival.',
    '<b>Mano involuntaria no es falta. Mano intencional sí es falta</b> y cuenta para la acumulación de faltas.',
    '<b>Balón que pega en el domo (techo):</b> se reanuda con <b>saque de meta</b> a favor del equipo contrario al que tocó el balón por última vez.',
    '<b>Balón que pega en la malla lateral o sale por los costados:</b> se reanuda con <b>saque de banda con las manos</b>.',
    '<b>Balón que pega en la malla alta de las porterías:</b> se reanuda con <b>saque de meta</b> o con <b>tiro de esquina con las manos</b>, según quién lo haya tocado por última vez.',
    '<b>Tiro libre:</b> no puede ser gol directo. Para que el gol valga, el balón debe tener al menos <b>2 toques</b> (también cuenta el toque involuntario de un jugador contrario).',
    '<b>Quitarse la playera</b> dentro de la cancha, para burlarse o para celebrar, se castiga con <b>1 falta acumulativa</b>.',
    '<b>Escupir el uniforme de un rival</b> es conducta antideportiva y se castiga con <b>tarjeta roja directa ($50) y 1 partido de suspensión</b>.',
    'En todo tiro libre o saque, los rivales deben estar a mínimo 5 metros y el balón se pone en juego en 5 segundos.',
    'El portero <b>sí puede recibir con las manos el pase de un compañero</b>, pero debe poner el balón en juego en <b>menos de 5 segundos</b>.',
  ]],
  ['Faltas acumuladas y shootout', [
    'Las faltas de cada equipo se anotan en la cédula. <b>En la falta número 6 se tira un shootout</b> contra el equipo que la cometió, y después <b>cada 3 faltas</b> (en la 9, la 12, la 15, etc.).',
    'Una <b>tarjeta amarilla cuenta como 2 faltas</b> para la acumulación.',
    'En el shootout el balón se coloca en la marca de shootout y solo participan el tirador y el portero. <b>El tirador debe dar mínimo 3 toques al balón antes de tirar a gol.</b>',
    'Impedir un gol con la mano intencionalmente o cortar una oportunidad clara de gol se castiga con <b>penal y tarjeta amarilla</b>.',
  ]],
  ['Tarjetas', [
    ['<b>Tarjeta azul ($10):</b> se muestra por desaprobar o protestar las decisiones del árbitro sin insultos.', []],
    ['<b>Tarjeta amarilla ($30):</b> por conducta antideportiva, faltas reiteradas, retrasar el juego o no respetar la distancia. Equivale a 2 faltas acumuladas.', []],
    ['<b>Tarjeta roja ($50 y 1 partido de suspensión):</b> por juego brusco grave, conducta violenta, intento de agresión o lenguaje ofensivo. El jugador expulsado sale del partido y su equipo juega con uno menos.', []],
    ['Combinaciones:', ['<b>2 amarillas = roja</b> (expulsión).', '<b>Azul + amarilla = roja</b> (expulsión).']],
    'Antes de poder jugar, el jugador debe <b>liquidar todas sus tarjetas pendientes</b> (azul, amarilla o roja). La mesa no lo deja entrar a la cancha hasta que estén pagadas.',
  ]],
  ['Puntuación y tabla', [
    ['Puntos por partido:', ['<b>Victoria: 3 puntos.</b>', '<b>Empate: se define en penales.</b> El ganador de los penales se lleva <b>2 puntos</b> y el perdedor <b>1 punto</b>.', '<b>Derrota: 0 puntos.</b>']],
    'Todos los empates, en varonil y en femenil, se definen con una tanda de 5 penales por equipo y, si sigue el empate, por muerte súbita. Los goles de penal no cuentan como goles a favor ni para el goleo.',
    'Desempate en la tabla: 1) diferencia de goles, 2) goles a favor.',
    'El partido ganado por default se registra 3-0 a favor del equipo presente.',
  ]],
  ['Cuotas', [
    ['Cuotas de la temporada:', ['Inscripción por equipo: <b>$350</b> (aplica para las temporadas de 2027 en adelante).', 'Fianza por equipo: <b>$200</b>.', 'Registro por jugador: <b>$50</b>.', 'Arbitraje: cuota por partido según el tabulador vigente de la liga.']],
    '<b>La fianza</b> es un fondo con el que la liga se asegura de cubrir los adeudos de cada equipo. Si al terminar el torneo el equipo no tiene adeudos, la fianza se le <b>regresa íntegra</b>.',
    'Todos los pagos (registros, multas y tarjetas) se hacen directamente en la <b>mesa</b>, que se instala a media cancha, y quedan registrados en la página de la liga.',
  ]],
  ['La mesa (tercer árbitro)', [
    'En cada partido hay una <b>mesa</b>, que funciona como <b>tercer árbitro</b> (árbitro auxiliar y cronometrador). La atienden integrantes de la mesa directiva y se ubica <b>fuera de la cancha, a la altura de la media cancha, enfrente de las puertas por donde salen y entran los cambios</b>. En la página se le conoce como <b>mesa</b> o <b>tercer árbitro</b>.',
    'La mesa hace cumplir este reglamento en lo que le toca, pero los <b>árbitros centrales tienen siempre la decisión final</b> sobre lo que pasa en la cancha.',
    ['Antes del partido, la mesa:', [
      'Imprime la <b>cédula arbitral</b> desde la página; en ella salen solo los jugadores que pueden jugar.',
      'Lleva el <b>registro de los jugadores</b> que participan: revisa la <b>credencial con QR</b> de cada uno y que esté anotado en la cédula.',
      'Cobra registros, multas y tarjetas pendientes. Nadie entra a la cancha con tarjetas sin pagar.',
      'Revisa el <b>uniforme</b> de los jugadores (playera con número, espinilleras, sin aretes ni objetos peligrosos) y los <b>2 balones</b> de cada equipo.',
    ]],
    ['Durante el partido, la mesa:', [
      'Es el <b>cronometrador oficial</b>: pone en marcha el cronómetro después del saque inicial, controla que el partido dure lo que marca este reglamento y anuncia con un silbatazo, <b>con un tono diferente al de los árbitros</b>, el final de cada tiempo.',
      'Anota en la cédula el <b>número de playera de quien anota cada gol</b>, las <b>amonestaciones</b>, las <b>expulsiones</b> y las <b>faltas acumuladas</b> de cada equipo (la amarilla cuenta como 2 faltas).',
      'Da la <b>señal con su silbato</b> (tono diferente al de los árbitros) cuando un equipo llega a la <b>falta 6</b> y después cada 3 (9, 12, 15…) para que se tire el <b>shootout</b>.',
      'Controla que los <b>cambios</b> y toda entrada o salida de la cancha se hagan únicamente por la puerta de la banca de cada equipo y que solo haya un jugador de 17 años en la cancha por equipo.',
      'Controla el <b>cambio de balón</b> cuando los árbitros lo pidan.',
      'Avisa a los árbitros de cualquier situación que requiera su atención o de una <b>conducta violenta que ocurra fuera de su vista</b>.',
      'Vigila el comportamiento de las personas en las <b>bancas</b> y comunica a los árbitros cualquier conducta indebida.',
      'Lleva el registro de las <b>interrupciones del juego por interferencias externas</b> (porras, personas ajenas, balones extra) y sus motivos.',
      'Lleva el marcador, si la cancha cuenta con uno, con los goles y las faltas acumuladas.',
      'Es responsable de que los equipos <b>cambien de banca al medio tiempo</b>.',
      'Anota la <b>tanda de penales</b> cuando el partido termina empatado.',
      '<b>Sustituye a un árbitro central</b> si este se lesiona o no puede continuar.',
    ]],
    ['Después del partido, la mesa:', [
      'Toma nota de todos los <b>incidentes del partido</b> y da a los árbitros y a la mesa directiva cualquier información importante para el buen desarrollo del torneo.',
      'Revisa que la cédula esté completa y firmada por los capitanes y el árbitro.',
      '<b>Captura el resultado</b>, los goles, las tarjetas y los penales en la página. La página genera las multas y suspensiones automáticamente.',
      'Anota en "Observaciones" cualquier incidente para que la mesa directiva aplique las sanciones de este reglamento.',
    ]],
  ]],
];

// Tabla de sanciones (art. de sanciones). Cada bloque: [título, [[conducta, multa]]].
const SANCIONES = [
  ['Multas y tarjetas', [
    ['No presentar balón en buenas condiciones (mínimo 2 balones por equipo). El dinero de la multa se le entrega al equipo contrario.', '$30'],
    ['Protestar airadamente las decisiones del árbitro (sin insultos).', 'Tarjeta azul $10'],
    ['Meterse con el público estando dentro o fuera de la cancha.', 'Llamada de atención o tarjeta'],
    ['Abandonar la cancha sin permiso del árbitro.', 'Se marca falta'],
    ['Entrar o salir de la cancha brincando o saltando en lugar de usar la puerta de su banca.', 'Falta acumulativa'],
    ['Dejar la banca e irse a las gradas con el balón en juego después de salir de cambio. Ya no regresa a la cancha.', 'Falta acumulativa'],
    ['Quitarse la playera para burlarse o para celebrar.', 'Falta acumulativa'],
    ['Jugar sin espinilleras.', 'Falta acumulativa'],
    ['Escupir el uniforme de un rival (conducta antideportiva).', 'Roja directa $50 y 1 partido'],
    ['Impedir con mano intencional un gol o una oportunidad clara de gol.', 'Penal y amarilla'],
    ['Expulsión por dos tarjetas amarillas.', '$50 y 1 partido'],
    ['Intento de agresión a un contrario o compañero (sin golpes).', 'Roja $50 y 1 partido'],
    ['Jugar con credencial ajena o sin credencial.', '$50'],
    ['Interferir en el partido arrojando cualquier objeto (jugador o porra).', '$50'],
    ['Porras o personas ajenas que invadan las bancas (según reporte).', '$250'],
    ['Consumir bebidas alcohólicas en las bancas (según reporte).', '$250'],
    ['Porra reportada en la cédula por arrojar objetos a la cancha: amonestación al equipo y se le prohíbe la entrada a esa porra por 3 partidos.', '$150'],
  ]],
  ['Suspensión de 2 partidos', [
    ['Expulsión por burlarse del árbitro.', '$100'],
    ['Insultar a un jugador (contrario o compañero).', 'Roja $50 + $100'],
    ['Invadir la cancha sin autorización del árbitro.', '$100'],
    ['Expulsión por juego brusco grave (fuerza desmedida). Roja directa.', '$100'],
    ['Empujar o aventar con fuerza desmedida a un compañero o contrario. Roja directa.', '$100'],
    ['Dar al árbitro datos falsos para evitar la amonestación o expulsión de un compañero.', '$100'],
  ]],
  ['Suspensión de 3 partidos', [
    ['Insultar al árbitro.', '$150'],
    ['Jugar estando suspendido o con multas o adeudos (por jugador). El equipo pierde el partido.', '$150'],
    ['Entrar a la cancha sin autorización después de haber sido expulsado.', '$150'],
    ['Interferir en un partido desde la banca, las orillas de la cancha o las gradas (según reporte).', '$150'],
    ['Estar en la banca estando suspendido de partidos anteriores.', '$150'],
  ]],
  ['Suspensión de 5 partidos', [
    ['Volver a insultar al árbitro (según reporte).', '$250'],
    ['Insultar a los directivos de la liga por cualquier medio, aunque no estén en el partido.', '$250'],
    ['Insultar desde las gradas o los alrededores a cualquier persona que participe en el partido.', '$250'],
    ['Agresión a un contrario sin golpes (conducta violenta con el balón en juego).', '$250'],
  ]],
  ['Suspensión de 8 partidos', [
    ['Intimidación física o verbal al árbitro (empujones, pechazos o amenazas, sin golpes).', '$400'],
    ['Agresión con golpes o contestar de la misma forma.', '$400'],
    ['Riñas entre porras y jugadores o entre porras (según reporte). Se prohíbe la entrada a esas porras por 3 partidos.', '$400'],
  ]],
  ['Suspensión de 10 partidos', [
    ['Alinear a un jugador que no está registrado. El jugador se retira del partido.', '$500'],
    ['Jugar en dos o más equipos en la misma temporada (aunque sean de otra rama o categoría).', '$300'],
  ]],
  ['Suspensión de 15 partidos', [
    ['Escupir a un rival, compañero o al árbitro.', '$750'],
  ]],
  ['Suspensión de 1 año', [
    ['Agresión física al cuerpo arbitral.', '$3,000'],
    ['Provocar una batalla campal.', '$3,000'],
  ]],
  ['Expulsión definitiva de la liga', [
    ['Violencia contra cualquier persona de la liga (jugadores, árbitros, delegados, dueños de equipo, mesa directiva o espectadores) durante un partido.', 'Inhabilitación permanente'],
    ['Violencia contra cualquier persona de la liga derivada de un problema ocurrido en algún partido.', 'Inhabilitación permanente'],
    ['Amenazas contra cualquier persona de la liga, incluso por motivos de trabajo, de la directiva o fuera de la cancha.', 'Inhabilitación permanente'],
  ]],
];

const lista = items => items.length ? `<ul>${items.map(i => `<li>${i}</li>`).join('')}</ul>` : '';

export function vistaReglamento() {
  let art = 0;
  const caps = CAPITULOS.map(([titulo, arts], i) => `<section class="reg-cap"><h2><span>Capítulo ${i + 1}</span>${esc(titulo)}</h2>
    ${arts.map(a => { art++; const [txt, sub] = Array.isArray(a) ? a : [a, []]; return `<p class="reg-art"><b>Artículo ${art}.</b> ${txt}</p>${lista(sub)}`; }).join('')}</section>`).join('');
  art++;
  const tabla = `<section class="reg-cap reg-sanciones"><h2><span>Capítulo ${CAPITULOS.length + 1}</span>Sanciones</h2>
    <p class="reg-art"><b>Artículo ${art}.</b> Los jugadores, capitanes, equipos y porras que falten a la disciplina o a las reglas de juego serán castigados con las siguientes sanciones. Las multas se pagan en la mesa y, mientras no se paguen, el jugador no puede jugar.</p>
    ${SANCIONES.map(([t, filas]) => `<table><thead><tr><th>${esc(t)}</th><th>Sanción</th></tr></thead><tbody>
      ${filas.map(([c, m]) => `<tr><td>${esc(c)}</td><td class="reg-multa">${esc(m)}</td></tr>`).join('')}</tbody></table>`).join('')}
    <p class="reg-art"><b>Artículo ${art + 1}.</b> Cuando una persona tenga dos o más cargos (por ejemplo, jugador y capitán), se le aplicarán las sanciones de cada cargo y pueden sumarse.</p></section>`;
  return `<div class="no-print fila entre" style="margin-bottom:10px"><a class="btn sec" href="#/">← Inicio</a><button class="btn" data-act="imprimir">Imprimir / guardar PDF</button></div>
  <article class="reg-hoja">
    <header class="reg-cab"><img src="img/logo-varonil.png" alt="Liga Juvenil Varonil"><div>
      <h1>Reglamento oficial</h1><p>Liga Juvenil de Fútbol 7 Teocaltiche · Varonil y Femenil</p><small>${esc(VERSION_REGLAMENTO)}</small></div>
      <img src="img/logo-femenil.png" alt="Liga Juvenil Femenil"></header>
    ${caps}${tabla}
    <footer class="reg-pie">Aprobado por la mesa directiva de la Liga Juvenil de Fútbol 7 Teocaltiche. Basado en las Reglas de Juego de la Federación Mexicana de Fútbol 7 (FMF7, julio 2024) con las adaptaciones de nuestra liga. Consulta siempre la versión vigente en <b>myligateocal.com</b>.</footer>
  </article>`;
}
