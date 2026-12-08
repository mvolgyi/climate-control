/**
 * Clima: arma la configuración de efectos para un tipo y una intensidad, y la aplica a la capa
 * de clima de Foundry (canvas.weather) sin redibujar la escena.
 */

const lerp = (a, b, t) => a + (b - a) * t;
/** 0 por debajo de `desde`, 1 en 1, lineal en el medio. */
const tramo = (t, desde) => Math.clamp((t - desde) / (1 - desde), 0, 1);

export const TIPOS = ["despejado", "lluvia", "nieve", "niebla", "hojas"];

export const ICONOS = {
  despejado: "fa-solid fa-sun",
  lluvia: "fa-solid fa-cloud-showers-heavy",
  nieve: "fa-solid fa-snowflake",
  niebla: "fa-solid fa-smog",
  hojas: "fa-solid fa-leaf"
};

/**
 * Configuración de efectos (el mismo formato que CONFIG.weatherEffects) para un tipo e intensidad.
 * Cada tipo tiene siempre los mismos efectos, sea cual sea la intensidad, para poder pasar de una
 * intensidad a otra cambiando solo los valores, sin reconstruir los shaders.
 * @param {string} tipo
 * @param {number} t   Intensidad de 0 a 1.
 */
export function configurarClima(tipo, t) {
  const S = foundry.canvas.rendering.shaders;
  const shader = (id, shaderClass, config, extra = {}) => ({
    id, effectClass: S.WeatherShaderEffect, shaderClass, blendMode: PIXI.BLEND_MODES.SCREEN, config, ...extra
  });
  switch (tipo) {
    case "lluvia": return {
      id: "av-clima.lluvia",
      filter: { enabled: false },
      effects: [
        // Bruma de tormenta: aparece desde el 60 %.
        shader("bruma", S.FogShader,
          { slope: 1.5, intensity: lerp(0, 0.06, tramo(t, 0.6)), speed: -55, scale: 25 }, { performanceLevel: 2 }),
        shader("lluvia", S.RainShader, {
          opacity: lerp(0.24, 0.5, t),
          tint: [0.7, 0.9, 1.0],
          intensity: lerp(0.75, 1.6, t),
          strength: lerp(0.85, 1.6, t),
          rotation: lerp(0.2, 0.55, t),
          speed: lerp(0.15, 0.32, t)
        })
      ]
    };
    case "nieve": return {
      id: "av-clima.nieve",
      filter: { enabled: false },
      effects: [
        shader("nieve", S.SnowShader, {
          tint: [0.9, 0.97, 1],
          direction: lerp(0.4, 0.85, t),
          speed: lerp(1, 8, t),
          scale: 2.5
        }),
        // Copos grandes y cercanos: suman densidad desde el 30 %.
        shader("nieve-cerca", S.SnowShader, {
          tint: [0.95, 1, 1],
          direction: lerp(0.5, 0.9, t),
          speed: lerp(1.5, 10, t),
          scale: 1.5
        }, { alpha: tramo(t, 0.3) }),
        // Ventisca: niebla que barre desde el 60 %.
        shader("ventisca", S.FogShader,
          { slope: 1.0, intensity: lerp(0, 0.15, tramo(t, 0.6)), speed: -4 }, { performanceLevel: 2 })
      ]
    };
    case "niebla": return {
      id: "av-clima.niebla",
      filter: { enabled: false },
      effects: [
        shader("niebla", S.FogShader, { slope: lerp(0.6, 0.3, t), intensity: lerp(0.12, 0.65, t), speed: 0.4 })
      ]
    };
    case "hojas": return {
      id: "av-clima.hojas",
      effects: [{
        id: "hojas",
        particles: [{
          textures: Array.fromRange(6).map(n => `ui/particles/leaf${n + 1}.png`),
          count: Math.round(lerp(40, 320, t)),
          lifetime: 10000,
          viewPadding: 0.1,
          velocity: { speed: [lerp(8, 30, t), lerp(30, 110, t)], angle: [80, 100] },
          rotation: { speed: [100, 200] },
          alpha: [0.5, 0.9],
          scale: [0.1, 0.4],
          fade: { out: 0.3 }
        }]
      }]
    };
    default: return null;
  }
}

/** Opacidad del contenedor según intensidad. */
function opacidad(tipo, t) {
  if (tipo === "nieve") return lerp(0.7, 1, t);
  return 1;
}

/**
 * Alpha propio de cada efecto (campo `alpha` de la entrada, que Foundry ignora). Sirve para sumar
 * o sacar una capa de un mismo clima sin reconstruirlo.
 */
function alphasPorEfecto(layer, cfg) {
  for (const efecto of cfg?.effects ?? []) {
    const ec = layer.effects.get(efecto.id);
    if (ec && (typeof efecto.alpha === "number")) ec.alpha = efecto.alpha;
  }
}

/* -------------------------------------------- */

/** Lo que está dibujado ahora en este cliente. */
const actual = { tipo: null, intensidad: null, escena: null };
let animValores = 0;
let animAlpha = 0;
/** Cada llamada a aplicarClima toma un turno; si llega otra mientras se funde, la vieja se abandona. */
let turno = 0;

function capa() {
  return canvas.ready ? canvas.weather : null;
}

/** Interpola los valores numéricos de la config de cada efecto shader, en `ms`. */
function transicionarValores(layer, cfg, ms) {
  const destinos = [];
  for (const efecto of cfg.effects) {
    const ec = layer.effects.get(efecto.id);
    if (!ec?.shader) continue;
    const desde = {};
    for (const [k, v] of Object.entries(efecto.config)) {
      if (typeof v !== "number") continue;
      const v0 = (k in ec.shader) ? ec.shader[k] : ec.shader.uniforms[k];
      if (typeof v0 === "number") desde[k] = v0; // "scale" solo tiene setter: no se interpola
      else ec.configure({ [k]: v });
    }
    if (typeof efecto.alpha === "number") desde.__alpha = ec.alpha;
    destinos.push({ ec, desde, hasta: { ...efecto.config, __alpha: efecto.alpha } });
  }
  const id = ++animValores;
  const inicio = performance.now();
  const paso = (ahora) => {
    if (id !== animValores) return;
    const f = Math.clamp((ahora - inicio) / ms, 0, 1);
    for (const { ec, desde, hasta } of destinos) {
      if (ec.destroyed) continue;
      const parcial = {};
      for (const k of Object.keys(desde)) parcial[k] = lerp(desde[k], hasta[k], f);
      if ("__alpha" in parcial) { ec.alpha = parcial.__alpha; delete parcial.__alpha; }
      ec.configure(parcial);
    }
    if (f < 1) requestAnimationFrame(paso);
  };
  requestAnimationFrame(paso);
}

/** Lleva el alpha del contenedor de efectos a `destino` en `ms`. */
function fundir(layer, destino, ms) {
  const cont = layer.weatherEffects;
  if (!cont) return Promise.resolve();
  const id = ++animAlpha;
  const origen = cont.alpha;
  const inicio = performance.now();
  return new Promise(resolve => {
    const paso = (ahora) => {
      if (id !== animAlpha || cont.destroyed) return resolve();
      const f = Math.clamp((ahora - inicio) / ms, 0, 1);
      cont.alpha = lerp(origen, destino, f);
      if (f < 1) requestAnimationFrame(paso);
      else resolve();
    };
    requestAnimationFrame(paso);
  });
}

/**
 * Aplica el clima del estado a la capa de clima de este cliente.
 * @param {{tipo: string, intensidad: number}} estado
 * @param {{inmediato?: boolean}} [opciones]  inmediato: sin fundidos (al dibujar la escena).
 */
export async function aplicarClima(estado, { inmediato = false } = {}) {
  const layer = capa();
  if (!layer) return;
  const tipo = TIPOS.includes(estado?.tipo) ? estado.tipo : "despejado";
  const t = Math.clamp(Number(estado?.intensidad ?? 0.5), 0, 1);
  const escena = canvas.scene?.id;
  const cfg = configurarClima(tipo, t);
  const miTurno = ++turno;

  // Mismo tipo y misma escena: solo cambian valores (salvo las hojas, que son partículas).
  const mismo = !inmediato && actual.escena === escena && actual.tipo === tipo && layer.effects.size;
  if (mismo && tipo !== "hojas") {
    if (cfg) transicionarValores(layer, cfg, 900);
    fundir(layer, opacidad(tipo, t), 900);
    actual.intensidad = t;
    return;
  }

  if (!inmediato && layer.effects.size) await fundir(layer, 0, 1200);
  if (miTurno !== turno || canvas.scene?.id !== escena) return;
  reconstruir(layer, cfg);
  alphasPorEfecto(layer, cfg);
  actual.tipo = tipo; actual.intensidad = t; actual.escena = escena;
  if (!layer.weatherEffects) return;
  if (inmediato) {
    animAlpha++;
    layer.weatherEffects.alpha = opacidad(tipo, t);
  } else {
    layer.weatherEffects.alpha = 0;
    await fundir(layer, opacidad(tipo, t), 1500);
  }
}

/**
 * Reconstruye los efectos de la capa. Foundry solo cambia el clima redibujando la escena, y su
 * initializeEffects no apaga el filtro de oclusión que dejó un clima anterior que lo usaba (las
 * hojas): con ese filtro prendido, los efectos que se suman por brillo (lluvia, nieve, niebla)
 * tapan el mapa de negro. Por eso se apaga antes.
 */
export function reconstruir(layer, cfg) {
  if (layer.occlusionFilter) layer.occlusionFilter.enabled = false;
  layer.initializeEffects(cfg);
  // Al vaciar el clima, Foundry también apaga el filtro que oculta las zonas de "Suprimir clima";
  // sin él, esas zonas se pintan como cuadrados negros. Al redibujar la escena no pasa porque las
  // regiones se agregan después y lo vuelven a prender. Este evento hace que Foundry lo recalcule.
  layer.suppression?.emit("childAdded");
}

/** Olvida lo dibujado (al cambiar de escena se vuelve a construir). */
export function reiniciarClima() {
  animValores++; animAlpha++;
  actual.tipo = actual.intensidad = actual.escena = null;
}
