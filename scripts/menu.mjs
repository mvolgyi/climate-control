/**
 * Menú en anillo del GM.
 *  - Cerrado: un botón redondo con el clima y la hora.
 *  - Abierto: anillo exterior con los climas (clic elige; rueda o arrastre sobre el borde cambia la
 *    intensidad), anillo interior con el dial de la hora (arrastrar el sol o la luna) y, debajo,
 *    la barra de intensidad y la opción de mover la hora.
 * Mientras se arrastra, el cambio se ve solo en la pantalla del GM; al soltar se guarda y lo ven todos.
 */
import { ID, estado, setEstado, quitarEstado, previsualizarClima, previsualizarHora, horaDelReloj } from "./main.mjs";
import { TIPOS, ICONOS } from "./clima.mjs";
import { textoHora, iconoHora, AMANECER, ATARDECER } from "./hora.mjs";

const { ApplicationV2 } = foundry.applications.api;

const TAM = 300, C = TAM / 2;
const R = { segExt: 138, segInt: 92, intExt: 147, intInt: 141, dial: 74, dialAncho: 22, centro: 54 };
const PASO_SEG = 360 / TIPOS.length;

const rad = (g) => g * Math.PI / 180;
/** Punto a radio r y ángulo g (grados desde arriba, sentido horario). */
const polar = (r, g) => [C + r * Math.sin(rad(g)), C - r * Math.cos(rad(g))];
const f1 = (n) => Math.round(n * 10) / 10;

/** Sector de corona entre radios r1 < r2 y ángulos g0 < g1. */
function sector(r1, r2, g0, g1) {
  const [x0, y0] = polar(r2, g0), [x1, y1] = polar(r2, g1);
  const [x2, y2] = polar(r1, g1), [x3, y3] = polar(r1, g0);
  const grande = (g1 - g0) > 180 ? 1 : 0;
  return `M${f1(x0)},${f1(y0)} A${r2},${r2} 0 ${grande} 1 ${f1(x1)},${f1(y1)} `
    + `L${f1(x2)},${f1(y2)} A${r1},${r1} 0 ${grande} 0 ${f1(x3)},${f1(y3)} Z`;
}

/** Arco (trazo) a radio r entre g0 y g1. */
function arco(r, g0, g1) {
  const [x0, y0] = polar(r, g0), [x1, y1] = polar(r, g1);
  const grande = (g1 - g0) > 180 ? 1 : 0;
  return `M${f1(x0)},${f1(y0)} A${r},${r} 0 ${grande} 1 ${f1(x1)},${f1(y1)}`;
}

/** Hora → ángulo del dial (medianoche abajo, mediodía arriba). */
const horaAGrados = (h) => (h / 24) * 360 + 180;
const gradosAHora = (g) => ((((g - 180) % 360) + 360) % 360) / 360 * 24;

/** Ángulo de un evento de puntero respecto del centro del SVG. */
function anguloDe(evento, svg) {
  const r = svg.getBoundingClientRect();
  const x = evento.clientX - (r.left + r.width / 2), y = evento.clientY - (r.top + r.height / 2);
  return ((Math.atan2(x, -y) * 180 / Math.PI) + 360) % 360;
}

export class MenuClima extends ApplicationV2 {
  static DEFAULT_OPTIONS = {
    id: "av-clima-menu",
    classes: ["av-clima"],
    window: { frame: false, positioned: false },
    actions: {
      abrir: MenuClima.#onAbrir,
      cerrar: MenuClima.#onCerrar,
      tipo: MenuClima.#onTipo,
      controlarHora: MenuClima.#onControlarHora,
      usarReloj: MenuClima.#onUsarReloj,
      quitar: MenuClima.#onQuitar
    }
  };

  /** Abierto (anillo) o compacto (botón). */
  expandido = false;

  /** Estado que se está editando (puede ir por delante del guardado mientras se arrastra). */
  #borrador = null;

  #guardarIntensidad = foundry.utils.debounce((v) => setEstado({ intensidad: v }), 350);

  get #estado() {
    return this.#borrador ?? estado();
  }

  /* -------------------------------------------- */

  async _renderHTML(_context, _options) {
    const e = this.#estado;
    const L = (k) => game.i18n.localize(`AVCLIMA.${k}`);
    const tmp = document.createElement("div");
    if (!canvas.scene) { tmp.innerHTML = ""; return tmp; }
    if (!this.expandido) {
      tmp.innerHTML = `
        <button type="button" class="av-clima-boton" data-action="abrir" data-tooltip="${L("Abrir")}">
          <i class="${ICONOS[e.tipo]}"></i>
          <span class="av-clima-hora">${e.controlarHora ? textoHora(e.hora) : "—"}</span>
          <i class="${iconoHora(e.hora)} av-clima-mini"></i>
        </button>`;
      return tmp;
    }

    // Segmentos de clima
    let segmentos = "", iconos = "";
    TIPOS.forEach((tipo, i) => {
      const g0 = i * PASO_SEG - PASO_SEG / 2, g1 = g0 + PASO_SEG;
      const sel = tipo === e.tipo;
      segmentos += `<path class="av-seg${sel ? " sel" : ""}" data-action="tipo" data-tipo="${tipo}"
        d="${sector(R.segInt, R.segExt, g0 + 1, g1 - 1)}"><title>${L(`Tipos.${tipo}`)}</title></path>`;
      const [x, y] = polar((R.segInt + R.segExt) / 2, i * PASO_SEG);
      iconos += `<i class="${ICONOS[tipo]} av-icono${sel ? " sel" : ""}" style="left:${f1(x)}px;top:${f1(y)}px"></i>`;
      if (sel && tipo !== "despejado") {
        const lleno = g0 + 2 + (g1 - g0 - 4) * e.intensidad;
        segmentos += `<path class="av-int-fondo" d="${sector(R.intInt, R.intExt, g0 + 2, g1 - 2)}"/>`;
        if (e.intensidad > 0.01) segmentos += `<path class="av-int" d="${sector(R.intInt, R.intExt, g0 + 2, lleno)}"/>`;
        segmentos += `<path class="av-int-zona" data-g0="${g0 + 2}" data-g1="${g1 - 2}"
          d="${sector(R.intInt - 6, R.intExt + 3, g0 + 2, g1 - 2)}"/>`;
      }
    });

    // Dial de la hora: día dorado, noche azul, crepúsculos entre medio
    const g = (h) => horaAGrados(h);
    const dial = `
      <circle class="av-dial-pista" cx="${C}" cy="${C}" r="${R.dial}" />
      <path class="av-dial-noche" d="${arco(R.dial, g(ATARDECER[1]), g(AMANECER[0]) + 360)}"/>
      <path class="av-dial-crep" d="${arco(R.dial, g(AMANECER[0]), g(AMANECER[1]))}"/>
      <path class="av-dial-dia" d="${arco(R.dial, g(AMANECER[1]), g(ATARDECER[0]))}"/>
      <path class="av-dial-crep" d="${arco(R.dial, g(ATARDECER[0]), g(ATARDECER[1]))}"/>
      <circle class="av-dial-zona" cx="${C}" cy="${C}" r="${R.dial}" stroke-width="${R.dialAncho + 8}"/>`;
    const [hx, hy] = polar(R.dial, horaAGrados(e.hora));

    const reloj = game.settings.get(ID, "seguirReloj");
    const pct = Math.round(e.intensidad * 100);
    tmp.innerHTML = `
      <div class="av-clima-anillo${e.controlarHora ? "" : " sin-hora"}">
        <svg viewBox="0 0 ${TAM} ${TAM}" width="${TAM}" height="${TAM}">
          ${segmentos}
          ${dial}
          <circle class="av-centro" cx="${C}" cy="${C}" r="${R.centro}" data-action="cerrar"><title>${L("Cerrar")}</title></circle>
        </svg>
        ${iconos}
        <i class="${iconoHora(e.hora)} av-perilla" style="left:${f1(hx)}px;top:${f1(hy)}px"></i>
        <div class="av-centro-texto" data-action="cerrar">
          <span class="av-hora-grande">${textoHora(e.hora)}</span>
          <span class="av-tipo">${L(`Tipos.${e.tipo}`)}${e.tipo !== "despejado" ? ` · ${pct}%` : ""}</span>
        </div>
      </div>
      <div class="av-clima-panel">
        <label class="av-fila" ${e.tipo === "despejado" ? 'data-inactivo="1"' : ""}>
          <span>${L("Intensidad")}</span>
          <input type="range" name="intensidad" min="0" max="100" step="5" value="${pct}"
            ${e.tipo === "despejado" ? "disabled" : ""}>
        </label>
        <label class="av-fila">
          <input type="checkbox" data-action="controlarHora" ${e.controlarHora ? "checked" : ""}>
          <span>${L("ControlarHora")}</span>
        </label>
        <div class="av-fila av-botones">
          <button type="button" data-action="usarReloj" data-tooltip="${L("UsarRelojAyuda")}">
            <i class="fa-solid fa-clock"></i> ${L("UsarReloj")}${reloj ? " ✓" : ""}</button>
          <button type="button" data-action="quitar" data-tooltip="${L("QuitarAyuda")}">
            <i class="fa-solid fa-eraser"></i> ${L("Quitar")}</button>
        </div>
      </div>`;
    return tmp;
  }

  _replaceHTML(result, content, _options) {
    content.replaceChildren(...result.childNodes);
    content.classList.toggle("expandido", this.expandido);
  }

  /* -------------------------------------------- */

  _onRender(context, options) {
    super._onRender(context, options);
    const svg = this.element.querySelector("svg");
    if (!svg) return;

    // Dial de la hora
    const zonaDial = svg.querySelector(".av-dial-zona");
    const perilla = this.element.querySelector(".av-perilla");
    const arrastrarHora = (ev) => {
      const h = Math.round(gradosAHora(anguloDe(ev, svg)) * 4) / 4;   // de a 15 minutos
      this.#borrador = { ...this.#estado, hora: h % 24 };
      previsualizarHora(this.#borrador.hora, this.#borrador.controlarHora);
      this.#refrescarDial();
    };
    for (const el of [zonaDial, perilla]) {
      el?.addEventListener("pointerdown", (ev) => {
        if (!this.#estado.controlarHora) return;
        ev.preventDefault();
        try { el.setPointerCapture(ev.pointerId); } catch { /* evento sintético */ }
        arrastrarHora(ev);
        const mover = (e2) => arrastrarHora(e2);
        const soltar = async () => {
          el.removeEventListener("pointermove", mover);
          el.removeEventListener("pointerup", soltar);
          el.removeEventListener("pointercancel", soltar);
          const h = this.#borrador?.hora;
          this.#borrador = null;
          if (h !== undefined) await setEstado({ hora: h });
        };
        el.addEventListener("pointermove", mover);
        el.addEventListener("pointerup", soltar);
        el.addEventListener("pointercancel", soltar);
      });
    }

    // Intensidad: rueda sobre el anillo de climas, arrastre sobre el borde y barra
    svg.addEventListener("wheel", (ev) => {
      if (this.#estado.tipo === "despejado") return;
      ev.preventDefault();
      this.#cambiarIntensidad(this.#estado.intensidad + (ev.deltaY < 0 ? 0.05 : -0.05));
    }, { passive: false });

    const zonaInt = svg.querySelector(".av-int-zona");
    if (zonaInt) {
      const g0 = Number(zonaInt.dataset.g0), g1 = Number(zonaInt.dataset.g1);
      const porAngulo = (ev) => {
        let a = anguloDe(ev, svg);
        if (g0 < 0 && a > 180) a -= 360;   // el segmento de arriba cruza el 0°
        this.#cambiarIntensidad((a - g0) / (g1 - g0));
      };
      zonaInt.addEventListener("pointerdown", (ev) => {
        ev.preventDefault();
        try { zonaInt.setPointerCapture(ev.pointerId); } catch { /* evento sintético */ }
        porAngulo(ev);
        const mover = (e2) => porAngulo(e2);
        const soltar = () => {
          zonaInt.removeEventListener("pointermove", mover);
          zonaInt.removeEventListener("pointerup", soltar);
        };
        zonaInt.addEventListener("pointermove", mover);
        zonaInt.addEventListener("pointerup", soltar);
      });
    }

    const barra = this.element.querySelector("input[name=intensidad]");
    barra?.addEventListener("input", () => this.#cambiarIntensidad(Number(barra.value) / 100, { redibujar: false }));
  }

  /** Cambia la intensidad: se ve al instante en el GM y se guarda poco después. */
  #cambiarIntensidad(v, { redibujar = true } = {}) {
    v = Math.round(Math.clamp(v, 0, 1) * 20) / 20;
    if (v === this.#estado.intensidad) return;
    this.#borrador = { ...this.#estado, intensidad: v };
    previsualizarClima(this.#borrador);
    this.#guardarIntensidad(v);
    if (redibujar) this.render();
    else this.#refrescarTexto();
  }

  /** Mueve la perilla y la hora sin redibujar todo (durante el arrastre). */
  #refrescarDial() {
    const e = this.#estado;
    const perilla = this.element.querySelector(".av-perilla");
    if (perilla) {
      const [x, y] = polar(R.dial, horaAGrados(e.hora));
      perilla.style.left = `${f1(x)}px`; perilla.style.top = `${f1(y)}px`;
      perilla.className = `${iconoHora(e.hora)} av-perilla`;
    }
    const t = this.element.querySelector(".av-hora-grande");
    if (t) t.textContent = textoHora(e.hora);
  }

  #refrescarTexto() {
    const e = this.#estado;
    const t = this.element.querySelector(".av-tipo");
    if (t) t.textContent = `${game.i18n.localize(`AVCLIMA.Tipos.${e.tipo}`)} · ${Math.round(e.intensidad * 100)}%`;
  }

  /** Cuando llega el estado guardado, se descarta el borrador. */
  async render(options) {
    if (this.#borrador) {
      const g = estado();
      if (g.intensidad === this.#borrador.intensidad && g.hora === this.#borrador.hora) this.#borrador = null;
    }
    return super.render(options);
  }

  async close(options) {
    game.settings.set(ID, "menuAbierto", false);
    return super.close(options);
  }

  _onFirstRender(context, options) {
    super._onFirstRender(context, options);
    game.settings.set(ID, "menuAbierto", true);
  }

  /* -------------------------------------------- */

  static #onAbrir() { this.expandido = true; this.render(); }

  static #onCerrar() { this.expandido = false; this.render(); }

  static async #onTipo(_event, target) {
    const tipo = target.dataset.tipo;
    this.#borrador = null;
    await setEstado({ tipo });
  }

  static async #onControlarHora(_event, target) {
    this.#borrador = null;
    await setEstado({ controlarHora: target.checked });
  }

  static async #onUsarReloj() {
    const activo = !game.settings.get(ID, "seguirReloj");
    await game.settings.set(ID, "seguirReloj", activo);
    if (activo) await setEstado({ hora: Math.round(horaDelReloj() * 4) / 4, controlarHora: true });
    else this.render();
  }

  static async #onQuitar() {
    this.#borrador = null;
    await quitarEstado();
  }
}
