/**
 * Clima de Kortos (av-clima): clima con intensidad y ciclo de día y noche para Foundry v14.
 *
 * El estado vive en la escena, en flags["av-clima"].estado:
 *   { tipo, intensidad (0–1), hora (0–24), controlarHora (bool) }
 * Solo el GM lo escribe; cada cliente lo lee y lo dibuja (hooks canvasReady y updateScene).
 * Si la escena no tiene estado, el módulo no toca nada y se ve el clima normal de Foundry.
 */
import { aplicarClima, reiniciarClima, reconstruir, TIPOS } from "./clima.mjs";
import { colores, oscuridad } from "./hora.mjs";
import { MenuClima } from "./menu.mjs";

export const ID = "av-clima";

export const POR_DEFECTO = Object.freeze({ tipo: "despejado", intensidad: 0.5, hora: 12, controlarHora: true });

/** Estado guardado en la escena, o null si el módulo no se usó en ella. */
export function estadoGuardado(scene = canvas.scene) {
  const e = scene?.getFlag(ID, "estado");
  return e ? { ...POR_DEFECTO, ...e } : null;
}

/** Estado guardado o el de por defecto (para mostrar en el menú). */
export function estado(scene = canvas.scene) {
  return estadoGuardado(scene) ?? { ...POR_DEFECTO };
}

/** ¿PF2e ya maneja la oscuridad de esta escena con su reloj del mundo? */
function oscuridadDePF2e(scene) {
  return scene?.darknessSyncedToTime === true;
}

/* -------------------------------------------- */
/*  Hora que se está mostrando en este cliente  */
/* -------------------------------------------- */

/** Hora con la que se calculan los colores en este cliente (se anima hacia la del estado). */
const vista = { hora: null, activa: false, anim: 0 };

/** Diferencia horaria más corta (de 23 a 1 son 2 horas, no 22). */
function deltaHora(a, b) {
  let d = (b - a) % 24;
  if (d > 12) d -= 24;
  if (d < -12) d += 24;
  return d;
}

/**
 * Anima la hora de los colores hacia `destino`. Si Foundry está animando la oscuridad, sus
 * pasos ya llaman a canvas.environment.initialize() y toman los colores nuevos; si no, los
 * pide este bucle.
 */
function animarHora(destino, ms) {
  const desde = vista.hora ?? destino;
  const d = deltaHora(desde, destino);
  const id = ++vista.anim;
  if (!ms || Math.abs(d) < 1e-3) {
    vista.hora = destino;
    if (canvas.ready) canvas.environment.initialize();
    return;
  }
  const inicio = performance.now();
  const paso = (ahora) => {
    if (id !== vista.anim || !canvas.ready) return;
    const f = Math.clamp((ahora - inicio) / ms, 0, 1);
    const e = f * f * (3 - 2 * f);
    vista.hora = (((desde + d * e) % 24) + 24) % 24;
    const foundryAnima = foundry.canvas.animation.CanvasAnimation.getAnimation("lighting.animateDarkness");
    if (!foundryAnima) canvas.environment.initialize();
    if (f < 1) requestAnimationFrame(paso);
  };
  requestAnimationFrame(paso);
}

/** Inyecta los colores de la hora cada vez que Foundry calcula el ambiente. */
Hooks.on("configureCanvasEnvironment", (config) => {
  if (!vista.activa || vista.hora === null) return;
  const c = colores(vista.hora);
  config.daylightColor ??= c.daylightColor;
  config.darknessColor ??= c.darknessColor;
});

/* -------------------------------------------- */
/*  Escritura (solo GM)                         */
/* -------------------------------------------- */

/**
 * Cambia el estado de la escena actual. Lo ven todos los clientes.
 * @param {Partial<typeof POR_DEFECTO>} cambios
 */
export async function setEstado(cambios, scene = canvas.scene) {
  if (!game.user.isGM || !scene) return;
  const nuevo = { ...estado(scene), ...cambios };
  nuevo.tipo = TIPOS.includes(nuevo.tipo) ? nuevo.tipo : "despejado";
  nuevo.intensidad = Math.clamp(Number(nuevo.intensidad), 0, 1);
  nuevo.hora = ((Number(nuevo.hora) % 24) + 24) % 24;
  const update = { [`flags.${ID}.estado`]: nuevo };
  const opciones = {};
  if (nuevo.controlarHora && !oscuridadDePF2e(scene)) {
    const d = oscuridad(nuevo.hora, game.settings.get(ID, "oscuridadMaxima"));
    if (d !== scene.environment.darknessLevel) {
      update["environment.darknessLevel"] = d;
      opciones.animateDarkness = game.settings.get(ID, "duracion");
    }
  }
  return scene.update(update, opciones);
}

/** Quita el estado de la escena: vuelve el clima normal de Foundry. No toca la oscuridad. */
export async function quitarEstado(scene = canvas.scene) {
  if (!game.user.isGM || !scene) return;
  return scene.unsetFlag(ID, "estado");
}

/* -------------------------------------------- */
/*  Vista previa local (mientras el GM arrastra) */
/* -------------------------------------------- */

/** Muestra una hora solo en este cliente, sin guardar. */
export function previsualizarHora(h, controlarHora = true) {
  if (!canvas.ready) return;
  vista.anim++;
  vista.activa = controlarHora;
  vista.hora = h;
  const environment = {};
  if (controlarHora && !oscuridadDePF2e(canvas.scene)) {
    environment.darknessLevel = oscuridad(h, game.settings.get(ID, "oscuridadMaxima"));
  }
  canvas.environment.initialize({ environment });
}

/** Muestra un clima solo en este cliente, sin guardar. */
export function previsualizarClima(e) {
  return aplicarClima(e);
}

/* -------------------------------------------- */
/*  Dibujo                                      */
/* -------------------------------------------- */

function dibujarEscena() {
  reiniciarClima();
  const e = estadoGuardado();
  vista.anim++;
  vista.activa = !!e?.controlarHora;
  vista.hora = e ? e.hora : null;
  if (e) {
    aplicarClima(e, { inmediato: true });
    canvas.environment.initialize();
  }
  menu?.render();
}

Hooks.on("canvasReady", dibujarEscena);

Hooks.on("updateScene", (scene, cambios) => {
  if (scene !== canvas.scene || !canvas.ready) return;
  if (!foundry.utils.hasProperty(cambios, `flags.${ID}`)) return;
  const e = estadoGuardado(scene);
  if (!e) {
    // Se quitó el estado: vuelve el clima de la escena y los colores normales.
    reiniciarClima();
    vista.anim++; vista.activa = false; vista.hora = null;
    reconstruir(canvas.weather, CONFIG.weatherEffects[scene.weather]);
    canvas.environment.initialize();
    menu?.render();
    return;
  }
  aplicarClima(e);
  const eraActiva = vista.activa;
  vista.activa = e.controlarHora;
  if (e.controlarHora) animarHora(e.hora, eraActiva ? game.settings.get(ID, "duracion") : 0);
  else canvas.environment.initialize();
  menu?.render();
});

/* -------------------------------------------- */
/*  Reloj del mundo                             */
/* -------------------------------------------- */

/** Hora del reloj del mundo: el de PF2e si está, si no el de Foundry. */
export function horaDelReloj() {
  const wt = game.pf2e?.worldClock?.worldTime;
  if (wt?.isValid) return wt.hour + wt.minute / 60;
  const c = game.time.components;
  return (c?.hour ?? 0) + (c?.minute ?? 0) / 60;
}

Hooks.on("updateWorldTime", () => {
  if (!game.settings.get(ID, "seguirReloj")) return;
  if (!game.users.activeGM?.isSelf) return;
  const e = estadoGuardado();
  if (!e?.controlarHora) return;
  const h = Math.round(horaDelReloj() * 4) / 4;
  if (Math.abs(deltaHora(e.hora, h)) >= 0.25) setEstado({ hora: h });
});

/* -------------------------------------------- */
/*  Menú                                        */
/* -------------------------------------------- */

/** @type {MenuClima|null} */
let menu = null;

export function alternarMenu(forzar) {
  if (!game.user.isGM) return;
  menu ??= new MenuClima();
  const abrir = forzar ?? !menu.rendered;
  if (abrir) menu.render({ force: true });
  else menu.close();
}

/* -------------------------------------------- */
/*  Registro                                    */
/* -------------------------------------------- */

Hooks.once("init", () => {
  game.settings.register(ID, "oscuridadMaxima", {
    name: "AVCLIMA.Settings.OscuridadMaxima.Name",
    hint: "AVCLIMA.Settings.OscuridadMaxima.Hint",
    scope: "world", config: true, type: Number,
    range: { min: 0.3, max: 1, step: 0.05 }, default: 0.85
  });
  game.settings.register(ID, "duracion", {
    name: "AVCLIMA.Settings.Duracion.Name",
    hint: "AVCLIMA.Settings.Duracion.Hint",
    scope: "world", config: true, type: Number,
    range: { min: 0, max: 10000, step: 500 }, default: 3000
  });
  game.settings.register(ID, "seguirReloj", {
    name: "AVCLIMA.Settings.SeguirReloj.Name",
    hint: "AVCLIMA.Settings.SeguirReloj.Hint",
    scope: "world", config: true, type: Boolean, default: false
  });
  game.settings.register(ID, "menuAbierto", {
    scope: "client", config: false, type: Boolean, default: true
  });

  game.keybindings.register(ID, "menu", {
    name: "AVCLIMA.Keybindings.Menu",
    editable: [{ key: "KeyC", modifiers: ["Alt"] }],
    restricted: true,
    onDown: () => { alternarMenu(); return true; }
  });

  game.modules.get(ID).api = { estado, setEstado, quitarEstado, alternarMenu, horaDelReloj };
});

Hooks.on("getSceneControlButtons", (controls) => {
  if (!game.user.isGM || !controls.lighting) return;
  controls.lighting.tools[ID] = {
    name: ID,
    order: 50,
    title: "AVCLIMA.Control",
    icon: "fa-solid fa-cloud-sun-rain",
    button: true,
    onChange: () => alternarMenu()
  };
});

Hooks.once("ready", () => {
  if (game.user.isGM && game.settings.get(ID, "menuAbierto")) alternarMenu(true);
});
