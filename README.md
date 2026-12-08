# Clima de Kortos (`av-clima`)

Un módulo de Foundry v14 para el DM. Agrega un menú en anillo para cambiar el clima y la hora del día de la escena. Todos los jugadores ven lo mismo.

## Qué hace

- **Clima**: despejado, lluvia, nieve, niebla y hojas, cada uno con intensidad de 0 a 100 %.
  - La lluvia, desde el 60 %, suma bruma de tormenta.
  - La nieve, desde el 30 %, suma copos grandes, y desde el 60 % se vuelve ventisca.
  - El cambio de clima es un fundido; el cambio de intensidad es una transición suave.
- **Hora**: un dial de 24 horas.
  - Mueve el nivel de oscuridad de la escena, que también usan las reglas de luz de PF2e.
  - Tiñe la luz: cálida al amanecer y al atardecer, azulada de noche.
  - Las luces de la escena que se prenden con la oscuridad se prenden solas.
- **Reloj del mundo** (opcional): la hora sigue al reloj de PF2e cuando avanza el tiempo.
- **Interiores**: las zonas de escena con el comportamiento nativo "Suprimir clima" no reciben lluvia ni nieve.

## Cómo se usa

- El menú aparece arriba al centro, solo para el GM. También se abre con el botón de nube en los controles de Iluminación o con **Alt+C**.
- **Clic en un sector**: cambia el clima.
- **Rueda del mouse sobre el anillo**, arrastrar el borde exterior o la barra: cambia la intensidad.
- **Arrastrar el sol o la luna**: cambia la hora. Mientras arrastrás, el cambio se ve solo en tu pantalla; al soltar, lo ven todos.
- **Centro del anillo**: cierra el menú.
- **Quitar**: devuelve la escena al clima normal de Foundry. La oscuridad queda como está.
- **Configuración del módulo**: oscuridad a medianoche (0,85 por defecto), duración de las transiciones y seguir el reloj del mundo.

## Dónde se guarda

En cada escena, en `flags["av-clima"].estado = {tipo, intensidad, hora, controlarHora}`. Una escena que nunca usó el menú no cambia.

Hay una API para macros: `game.modules.get("av-clima").api`, con `setEstado({...})`, `estado()`, `quitarEstado()`, `alternarMenu()` y `horaDelReloj()`.

## Dos cosas de Foundry v14 que el módulo esquiva

Foundry solo cambia el clima redibujando la escena. Este módulo lo cambia en caliente con `canvas.weather.initializeEffects`, y eso trae dos problemas que `reconstruir()` en `scripts/clima.mjs` corrige:

1. **El filtro de oclusión queda prendido.** Lo prende un clima de partículas, como las hojas. Si después se arma lluvia o nieve, el mapa queda negro. Por eso se apaga antes de reconstruir.
2. **Al vaciar el clima, Foundry apaga el filtro de supresión.** Sin ese filtro, las zonas de "Suprimir clima" se ven como cuadrados negros. Por eso se fuerza a Foundry a recalcularlo.

## Pruebas

Se probó en el Foundry local (14.365, PF2e 8.3.0, mundo `abomination-vault`) sobre una copia de escena, "Otari (prueba clima)". Las fotos de las pruebas están en `Data/av-clima-pruebas/`.

Falta probar con un segundo usuario conectado, en las PC de los jugadores y en Molten.
