/**
 * Día y noche: de una hora (0–24) salen el nivel de oscuridad de la escena y los colores de luz
 * de día y de oscuridad. La oscuridad se guarda en la escena (la usan las reglas de PF2e y todos
 * los clientes); los colores se inyectan en cada cliente con el hook configureCanvasEnvironment,
 * así que apagar el módulo devuelve la escena a sus colores normales.
 */

const lerp = (a, b, t) => a + (b - a) * t;
const suave = (a, b, x) => { const t = Math.clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

/** Horas clave. */
export const AMANECER = [5, 7.5];   // de noche cerrada a día pleno
export const ATARDECER = [17.5, 20.5];

/**
 * Cuánta noche hay a esa hora: 0 de día, 1 de noche cerrada.
 * @param {number} h  Hora 0–24.
 */
export function noche(h) {
  h = ((h % 24) + 24) % 24;
  if (h < AMANECER[0] || h >= ATARDECER[1]) return 1;
  if (h < AMANECER[1]) return 1 - suave(AMANECER[0], AMANECER[1], h);
  if (h < ATARDECER[0]) return 0;
  return suave(ATARDECER[0], ATARDECER[1], h);
}

/** Calidez de la luz (0 a 1): máxima en el amanecer y el atardecer. */
function calidez(h) {
  const campana = (centro, ancho) => Math.exp(-((h - centro) ** 2) / (2 * ancho * ancho));
  return Math.max(campana(6.4, 1.0), campana(18.8, 1.1));
}

/**
 * Colores para la hora.
 * @returns {{daylightColor: number, darknessColor: number}}
 */
export function colores(h) {
  const C = foundry.utils.Color;
  const dia = C.from(CONFIG.Canvas.daylightColor ?? 0xEEEEEE);
  const calido = C.from(h < 12 ? 0xFFC896 : 0xFFA070);   // amanecer más rosado, atardecer más naranja
  const daylight = dia.mix(calido, calidez(h) * 0.85);
  // Noche azulada; en el crepúsculo, violácea.
  const nocheAzul = C.from(0x1E2A4A);
  const crepusculo = C.from(0x3A2A4E);
  const n = noche(h);
  const darkness = crepusculo.mix(nocheAzul, n);
  return { daylightColor: Number(daylight), darknessColor: Number(darkness) };
}

/** Nivel de oscuridad de la escena para la hora. */
export function oscuridad(h, maximo) {
  return Math.round(lerp(0, maximo, noche(h)) * 1000) / 1000;
}

/** "18:30" */
export function textoHora(h) {
  h = ((h % 24) + 24) % 24;
  let hh = Math.floor(h), mm = Math.round((h - hh) * 60);
  if (mm === 60) { hh = (hh + 1) % 24; mm = 0; }
  return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
}

/** Ícono según la hora. */
export function iconoHora(h) {
  const n = noche(h);
  if (n >= 0.85) return "fa-solid fa-moon";
  if (n > 0.05) return "fa-solid fa-cloud-sun";
  return "fa-solid fa-sun";
}
