# Reporte del agente 14 · QA (control de calidad)

> Fecha: 13/12/2026 · Modo de datos: `simulado` · Rama: `frontend-maricruz` · No se modificó código de la aplicación (solo `pruebas/e2e/**`, `playwright.config.js`, `docs/qa/**` y este reporte).

## 1. Resumen

> **Actualización 13/12/2026 (regresión final, sobre `ed25734`):** D-001 a D-007 están **Verificados**. Queda abierto **D-008 (Media)**, que ya existía y apareció al medir la barra después de D-007. Detalle en los §10 y §11. La primera ejecución está en el §10.4.

| Indicador | Resultado (regresión final) |
|---|---|
| Escenarios de la §15 aprobados | **23 de 23** en escritorio (1280×800) y en celular (375×812) |
| Pruebas | 160 (156 + 2 de la regresión de D-006 + 2 de D-008): **150 pasan**, **1 falla como se espera** ("E22 · D-008", marcada `test.fail` mientras D-008 siga abierto), **9 omitidas por diseño** (teclado y anchos fijos solo en escritorio), **0 fallos inesperados**, 0 intermitentes |
| Consola | 74 entradas, todas esperadas: 401/403/404 de las pruebas de permisos y de la página 404, 409 de SKU o usuario repetidos (E10, E17), `ERR_INTERNET_DISCONNECTED` del escenario sin red (E19) y 500 forzado en la prueba de estados. Sin `net::ERR_FAILED` y sin advertencias. |
| `npm test` (unitarias, contratos, API) | 414/414 pasan |
| Duración de `npm run test:e2e` | **6,8 min** (límite: 10 min), 4 trabajadores |
| Defectos registrados | 8: **Crítica 0 · Alta 2 · Media 2 · Baja 4**. **7 Verificados** (D-001 a D-007) y **1 Abierto** (D-008, Media). |
| Capturas | Regeneradas: 70 de pantallas por rol en los dos tamaños + 8 de estados + 2 de impresión, CSV y PDF del reporte |
| Accesibilidad | Etiquetas, nombres, contraste AA del texto, foco visible, Esc en modales, errores de formulario y "Saltar al contenido" en todas las páginas (incluidas P6–P8): ✅. axe/Lighthouse: sin ejecutar (falta aprobación) |

**Resultado: se cumplen los criterios de aceptación de 14**: los 23 escenarios pasan en ambos tamaños y no hay defectos críticos ni altos abiertos. Queda D-008 (Media) para 05; no bloquea la entrega, pero conviene corregirlo porque 1536 px es un ancho de escritorio común.

### Defectos

| ID | Severidad | Título | Dueño | Estado |
|---|---|---|---|---|
| [D-008](../qa/defectos/D-008.md) | Media | Barra en modo "Menú" a 1536–1759 px (admin) y a 1536 px (encargado), al terminar la compactación de 1280–1535 px | 05 (`css/navegacion.css`) | **Abierto** |
| [D-007](../qa/defectos/D-007.md) | Alta | Barra del admin a 1280 px en modo "Menú": con Montserrat los 9 enlaces no cabían (759 px en 753 px) | 05 (`css/navegacion.css`) | Verificado |
| [D-002](../qa/defectos/D-002.md) | Alta | Panel bajo el SW: sin Montserrat ni Material Symbols, íconos como texto, 2 errores de consola por página | 02 (`src/app.js`, C-0) y 13 (`sw.js`, C-1/C-2) | Verificado |
| [D-003](../qa/defectos/D-003.md) | Media | "Saltar al contenido" invisible al enfocarse en P6, P7 y P8 | 04 | Verificado |
| [D-001](../qa/defectos/D-001.md) | Baja | K2 decía "Producto agregado/actualizado/Pares sumados…" en vez de "Producto guardado" (§10) | 08 (`js/inventario/panel.js`) | Verificado |
| [D-004](../qa/defectos/D-004.md) | Baja | P8: texto "Escribe tu contraseña actual y la nueva." fuera de la especificación | 04 (`cambiar-contrasena.ejs`) | Verificado |
| [D-005](../qa/defectos/D-005.md) | Baja | P6–P8 con el layout provisional `_simple-inicio`/`_simple-fin` | 04 | Verificado |
| [D-006](../qa/defectos/D-006.md) | Baja | K5 a 1280 px: "Selecciona destin" cortado | 11 (`traspasos.ejs`) | Verificado |

### Precondición del plan
El plan pide empezar la fase 6 con 13 aprobado y la fase 4 cerrada. Al ejecutar, 13 estaba **rechazado** (D-42 a D-44) y 04 tenía pendientes C-1 a C-3. QA se ejecutó porque el equipo lo pidió. Con eso, D-002 a D-005 eran esperables. Cuando se apliquen las correcciones hay que repetir toda la suite (regresión, paso 5 del proceso).

## 2. Cómo se probó

- **Servidor real por archivo de prueba** (`pruebas/e2e/soporte/servidor.js`): `node src/servidor.js` en un puerto libre, con `MODO_DATOS=simulado` y un `RUTA_DATOS` nuevo en un directorio temporal. Equivale a `npm run datos:reiniciar` para cada archivo y permite ejecutar en paralelo sin compartir datos. La semilla usa una contraseña propia de e2e (`CONTRASENA_SEMILLA`); la función `entrar()` cambia la temporal la primera vez (contraseña compartida de las pruebas).
- **Reloj del servidor**: el preload `soporte/reloj-desplazable.mjs` expone por IPC el `avanzar(ms)` del reloj inyectable (`src/aplicacion/comun/reloj.js`). Se usa en E20 para adelantar 29 y 31 minutos sin esperar.
- **Caché local de Google Fonts** (`soporte/comun.js`, `pruebas/e2e/.cache-fuentes/`): desde esta red Google Fonts tardaba hasta 11 s y hacía fallar `page.goto` por tiempo. Las respuestas se guardan en disco y se sirven al navegador. **No oculta D-002**: esas peticiones del SW fallan igual por la CSP, y D-002 se reprodujo también en una ejecución aislada sin la caché.
- **Consola**: un fixture automático guarda cada `error`, `warning` y `pageerror` en `pruebas/e2e/.resultados/consola/<proyecto>/<prueba>.json`. En la ejecución completa no hubo advertencias. Los únicos errores son 288 `net::ERR_FAILED` (D-002) y 21 `Failed to load resource` de respuestas 4xx esperadas (401/403/404 de las páginas "Solo personal", "Acceso denegado" y 404; filtro D-26).
- Navegador: Chrome instalado en el sistema (`channel: 'chrome'`), sin descargar navegadores de Playwright. `locale es-MX`, zona `America/Mexico_City`.

### Verificaciones que van más allá del texto del escenario
- E01–E03: F1/F2/F3 con todos los errores a la vez y textos exactos de la §10; `siguiente` solo interno.
- E06/E07: F4 (pares 0/6 rechazados, 1/5 aceptados) y F7 (anticipo un peso abajo del mínimo).
- E10: F5 con tallas 17/36 rechazadas y 18/35 aceptadas, suma por SKU existente, baja con movimientos.
- E12/E13: doble clic en "Cobrar" no duplica; el ticket se conserva cuando la venta falla.
- E15: matriz completa rol × pantalla de §4.1 (página, menú y API) y 10 acciones de §4.2 con peticiones manipuladas.
- E19: idempotencia reenviando dos veces la misma operación a `POST /api/v1/sincronizacion`.
- E22: además de los 4 anchos, texto al 130 % en 360 y 1280 px; catálogo 1/2/3–4 columnas; "Menú" debajo de 1280 px y 9 enlaces en la barra a 1280 y 1440 px.

## 3. Trazabilidad
[`docs/qa/trazabilidad.md`](../qa/trazabilidad.md): los 23 escenarios, las pantallas P1–P8 y K1–K9 (las dos caras de la §1) y las reglas 6.1–6.21, cada una con su prueba y su resultado. La especificación no tiene apartados 1.3.x (vienen del documento original); se mapearon a la §1, la §8 y la §6.

Huecos que quedan (⚠️ en la matriz; los cubren las pruebas de cada agente en `pruebas/`, no el e2e):
- efecto de "Extender plazo" (6.2) y "Cancelar" (6.5) en K4;
- stock crítico (6.12);
- subida y reducción de fotos (6.17);
- contraseña temporal de cliente en K7;
- editar el WhatsApp en K9.

## 4. Recorrido visual y accesibilidad

- **Capturas**: `docs/qa/capturas/<rol>/<pantalla>-<escritorio|celular>.png` para anónimo (9 pantallas), cliente (5), admin (9), encargado (6) y vendedor (5, incluida "Acceso denegado"). Además: menú del panel y filtros del catálogo abiertos en celular, `estados/` (cargando con retraso de 2 s, vacío, y error con API 500 forzada) y `e18/` (impresión, CSV y PDF).
- **Revisión visual**:
  - En todas las pantallas del panel, menos la primera visitada, los íconos salen como texto y falta Montserrat (D-002). Se ve en `admin/traspasos-escritorio.png` y `admin/apartados-escritorio.png`.
  - El sitio público y la primera página del panel se ven bien.
  - No hay desbordes horizontales en ninguna pantalla ni tamaño, tampoco al 130 %.
  - K5 corta el marcador del destino a 1280 px (D-006).
- **Accesibilidad sin herramientas externas**:
  - Todo campo visible tiene nombre accesible, y todo botón o enlace tiene texto, `aria-label` o `alt`.
  - `lang="es-MX"` en todas las páginas.
  - El contraste AA del texto se calculó sobre fondos sólidos: sin fallos.
  - Foco visible en los primeros 25 elementos con Tab de P2, P6, K2 y K3.
  - Esc cierra y devuelve el foco en el modal de producto (K2), las confirmaciones de K4 y K9 y el menú del panel.
  - Los errores de formulario tienen `aria-invalid` y `aria-describedby`, y el foco va al primer error.
  - Falla "Saltar al contenido" en P6–P8 (D-003).
- **axe-core / Lighthouse**: no se ejecutaron. La definición de 14 los condiciona a la aprobación del orquestador, y agregar `@axe-core/playwright` sería una dependencia nueva (§2). Si se aprueba, se agrega en `accesibilidad-teclado.spec.js`.
- **Revisión manual pendiente**:
  - abrir el CSV en Excel;
  - imprimir K1 en papel;
  - lector de pantalla en P4, K3 y K4;
  - contraste del borde de campos (O-1 de 03): el cálculo automático mide solo texto.

## 5. Comando para repetir

```bash
npm run test:e2e                              # suite completa, ambos tamaños (~7 min)
npx playwright test e07 --project=celular     # un escenario en un tamaño
npx playwright test visual-recorrido          # regenera docs/qa/capturas/
```
Requisitos: Chrome instalado, puertos locales libres y red para la primera descarga de fuentes (después se sirven de `pruebas/e2e/.cache-fuentes/`). `pruebas/e2e/.gitignore` excluye `.resultados/` y `.cache-fuentes/`, así no se toca el `.gitignore` raíz (de 02).

## 6. Lista para el integrador (agente 15) contra PostgreSQL

Volver a ejecutar **todos** los archivos `e01`–`e23`, `visual-recorrido` y `accesibilidad-teclado`. Se pasa `opciones.entorno` a `servidorPorArchivo({ entorno: { MODO_DATOS: 'postgres', … } })`, o se cambia el valor por omisión en `soporte/servidor.js`.

Puntos que dependen del modo simulado y hay que adaptar:
1. **Reinicio de datos por archivo**: hoy es un archivo JSON nuevo. Con PostgreSQL se necesita una base o esquema por archivo, o `npm run datos:reiniciar` y `workers: 1`.
2. **E20** usa el reloj inyectable por IPC. Si en modo PostgreSQL la expiración depende de `now()` de la base o del almacén de sesiones, hay que adelantar ese reloj o reducir el plazo por configuración solo en pruebas.
3. **E13 y E19** (concurrencia e idempotencia): son los más importantes contra la base real (bloqueos de fila y `idOperacion` único).
4. **E18**: el CSV debe seguir con BOM y acentos al leer de PostgreSQL (codificación de la conexión).
5. Los folios esperados (`AP-000001`, `V-000001`, `T-000001`) suponen secuencias reiniciadas por archivo.

Con la marca ★ de la §15 (también cubiertos por backend/10 a nivel de API): 1, 2, 6–15 y 19.

## 7. Archivos entregados

| Archivo | Contenido |
|---|---|
| `playwright.config.js` | Proyectos `escritorio` y `celular`, Chrome del sistema, 4 trabajadores, reporte JSON |
| `pruebas/e2e/soporte/servidor.js`, `reloj-desplazable.mjs` | Servidor por archivo con semilla nueva y reloj desplazable |
| `pruebas/e2e/soporte/comun.js` | Fixtures (caché de fuentes, registro de consola), `entrar`, `otraSesion`, utilidades |
| `pruebas/e2e/soporte/pantallas.js` | Pantallas por rol y datos de ejemplo para los recorridos |
| `pruebas/e2e/e01-…e23-*.spec.js` | Un archivo por escenario de la §15 |
| `pruebas/e2e/visual-recorrido.spec.js` | Capturas por rol y tamaño, fuentes, íconos, estados |
| `pruebas/e2e/accesibilidad-teclado.spec.js` | Etiquetas, contraste, salto, foco, Esc, errores |
| `pruebas/e2e/.gitignore` | Resultados y caché de fuentes fuera de git |
| `docs/qa/trazabilidad.md` | Matriz |
| `docs/qa/defectos/D-001.md` … `D-008.md` | Defectos |
| `docs/qa/capturas/**` | Evidencia visual, CSV y PDF |

## 8. Decisiones tomadas sin consultar
- **E02**: el bloqueo se prueba con clave IP + usuario, como decidió D-05. Otro usuario desde la misma IP no queda bloqueado.
- **"1 par" frente a "par(es)"** en el mensaje de WhatsApp: se aceptan los dos. Es una interpretación válida de la plantilla de la §10, así que no se registró como defecto.
- ~~**E10** acepta los dos textos de aviso para que el flujo no quede oculto por D-001; la prueba exacta de D-001 lleva `test.fail`.~~ Reemplazada en la regresión (§10): sin `test.fail`, y E10/E11 exigen solo "Producto guardado".
- **E20**: se espera a que termine la precarga del SW antes de adelantar el reloj. Con un reloj que salta 30 minutos, esa precarga contaría como actividad. En uso real ocurre en los primeros segundos, así que no es defecto.
- **K6 Movimientos** es una lista de tarjetas por diseño. La regla "tablas → tarjetas" se verifica en K2, la única pantalla con tabla.
- ~~Descartado: la sospecha de que el panel del admin mostraba "Menú" a 1280 px.~~ Se descartó porque D-002 dejaba el panel con la fuente del sistema. Con Montserrat cargada sí se reproduce: es **D-007** (§10).

## 9. Criterios de aceptación de 14

Estado tras la regresión del 13/12/2026:

- [x] Los 23 escenarios pasan en escritorio y celular: **23/23** en ambos (regresión final).
- [x] Cero defectos críticos o altos abiertos: D-002 y D-007 verificados. Queda abierto D-008 (Media).
- [x] La matriz cubre módulos, funcionalidades y reglas (con los huecos señalados en §3). Actualizada con la regresión.
- [x] Captura de cada pantalla por rol en ambos tamaños (regeneradas).
- [x] `npm run test:e2e` en menos de 10 minutos (6,8 min).

Siguiente paso propuesto al orquestador:
1. Asignar D-008 a 05 (Navegación). Al corregirlo, revisar también 1280 px, para no perder la holgura que dejó D-007.
2. Después QA quita `test.fail` de "E22 · D-008", verifica y vuelve a correr toda la suite.

## 10. Verificación de correcciones y regresión (13/12/2026)

Se partió de `fa0a159` (correcciones de 02, 04, 08, 11 y 13). QA no modificó código de la aplicación: solo `pruebas/e2e/**`, `docs/qa/**` y este reporte.

### 10.1 Defectos verificados

| ID | Cómo se verificó | Resultado |
|---|---|---|
| D-001 | Se quitó `test.fail` de "E10 · D-001". `panel.js:442` usa `mensaje('productoGuardado')` para alta, edición y suma. | ✅ Pasa en escritorio y celular. **Verificado** |
| D-002 | `e23-consola` y `visual-recorrido` (Montserrat y Material Symbols en cada pantalla del panel, ambos tamaños). `connectSrc` de `src/app.js` incluye los orígenes de Google Fonts. | ✅ e23 10/10 y recorrido visual 13/13. **Verificado** |
| D-003 | "A11y · 'Saltar al contenido'…" en `/iniciar-sesion`, `/crear-cuenta` y `/cambiar-contrasena`. | ✅ El enlace se ve con foco y lleva a `<main>`. **Verificado** |
| D-004 | Revisión de `cambiar-contrasena.ejs` y de las capturas regeneradas de P8. | ✅ El párrafo ya no existe. **Verificado** |
| D-005 | P6–P8 usan `usarLayout('simple', …)`; `_simple-inicio.ejs` y `_simple-fin.ejs` ya no existen; E01–E03 pasan. | ✅ **Verificado** |
| D-006 | Nueva prueba "E14 · D-006": mide el ancho de "Selecciona destino" contra el espacio útil del `select`. Se comprobó que **falla con el código anterior** (worktree temporal en `cba1656`: 150 px de texto contra 138 px) y pasa con la corrección. Revisión visual de `admin/traspasos-escritorio.png`. | ✅ Pasa en ambos tamaños. **Verificado** |

### 10.2 Defecto nuevo

- **D-007 (Alta, dueño 05)**: a 1280 px, la barra del panel del admin pasa a "Menú" porque, con Montserrat, la lista de 9 enlaces mide 759 px y el `<nav>` solo 753 px. La §13.4 y el escenario 22 piden enlaces desde 1280 px. A 1366 y 1440 px cabe. Antes no se veía porque D-002 dejaba el panel con la fuente del sistema, que es más angosta.

### 10.3 Cambios en las pruebas (territorio de 14)

| Archivo | Cambio | Motivo |
|---|---|---|
| `e10-alta-producto.spec.js` | Sin `test.fail` en "E10 · D-001". El aviso exacto se busca en `.dd-toast__texto`. `TOAST_PRODUCTO` exige solo "Producto guardado". La suma por SKU existente espera el valor en la API (`expect.poll`). | El `textContent` del toast incluye los nombres de los íconos ("check_circle…close"): la regex anterior `^\W*Producto guardado\W*$` nunca podía coincidir, y el `test.fail` lo ocultaba. Con un solo texto, el toast del alta anterior seguía visible y la espera terminaba antes de la suma (carrera de la prueba, no de la app). |
| `e11-encargado-alta.spec.js` | `TOAST_PRODUCTO` exige solo "Producto guardado". | D-001 verificado. |
| `e12-venta-mostrador.spec.js` | La sesión del admin del paso "Informes" se crea con `otraSesion()` y no con `browser.newContext()`. | Ese contexto no tenía la caché de fuentes. Con D-002 corregido, el SW descarga Material Symbols de la red (unos 9 s desde esta red) y `page.goto` superaba los 20 s. Es un problema del arnés, no un defecto. |
| `e14-traspasos.spec.js` | Nueva prueba "E14 · D-006". | Regresión de D-006. |

Se usó un diagnóstico temporal de Playwright para medir la carga de `/panel/informes` y la barra a 1280/1366/1440 px; ya se borró.

### 10.4 Ejecuciones

1. Primera corrida tras las correcciones: 141 pasan y 6 fallan. Tres fallos eran de las propias pruebas (§10.3), uno era D-007 y otro, un tiempo de espera de E12. Esta corrida coincidió con una verificación en paralelo en el worktree y con `npm test`.
2. Regresión final, sin otra carga: **148 pasan, 1 falla (D-007), 8 omitidas por diseño, 1 sin ejecutar** (bloqueada por el fallo serial; pasa sola). 6,6 min.
3. `npm test`: 414/414.

Nota: el registro de consola de la ejecución final (`pruebas/e2e/.resultados/consola/`) se sobrescribió al volver a ejecutar E22 por separado. La evidencia de consola es el resultado de `e23-consola` (10/10).

## 11. Verificación de D-007 y regresión final (13/12/2026)

Se partió de `ed25734` (corrección de 05). QA no modificó código de la aplicación.

### 11.1 D-007: Verificado

- "E22 · panel: 'Menú' debajo de 1280 px y enlaces en la barra a partir de 1280 px" pasa: a 1280 y 1440 px el admin ve los 9 enlaces, y por debajo de 1280 px se ve "Menú".
- Medición con Montserrat cargada (diagnóstico temporal de Playwright, ya borrado). Lista de enlaces necesaria / ancho del `<nav>`:

| Ancho | Admin (9) | Encargado (6) | Vendedor (4) |
|---|---|---|---|
| 1280 px | 743 / 761 (**+18**) | 513 / 693 | 365 / 700 |
| 1440 px | 743 / 921 | 513 / 853 | 365 / 860 |
| 1535 px | 743 / 1016 | 513 / 948 | 365 / 955 |

- Sin desplazamiento horizontal en ningún ancho. El texto al 130 % sigue pasando a "Menú" sin desbordar (E22).
- La captura regenerada `admin/traspasos-escritorio.png` muestra los 9 enlaces con el subrayado de la pantalla activa.

### 11.2 Defecto nuevo: D-008 (Media, dueño 05)

Al medir más anchos, de 1536 px en adelante la barra vuelve a modo "Menú":

| Ancho | Admin | Encargado | Vendedor |
|---|---|---|---|
| 1536 px | 864 / 659 ❌ | 593 / 555 ❌ | 420 / 596 |
| 1600 px | 864 / 723 ❌ | 593 / 619 | 420 / 660 |
| 1680 px | 864 / 803 ❌ | 593 / 699 | 420 / 740 |
| 1760 px | 864 / 883 | 593 / 779 | 420 / 820 |

La causa es que en 1536 px termina la compactación de 1280–1535 px de `navegacion.css`: el chip, el selector y "Cerrar sesión" vuelven a su texto completo y la columna del `<nav>` pierde unos 357 px. No lo causó D-007, porque esas reglas no cambiaron; ya existía, oculto por D-002. Severidad **Media**: no falla ningún escenario de la §15 (el 22 pide 360/768/1280/1440 px), pero sí la regla de la §13.4, y existe la alternativa del menú.

### 11.3 Cambios en las pruebas

| Archivo | Cambio |
|---|---|
| `e22-responsivo.spec.js` | Nueva prueba "E22 · D-008 · enlaces en la barra también de 1536 a 1760 px (admin y encargado)", marcada `test.fail`. Se comprobó que falla exactamente por D-008: "admin a 1536/1600/1680 px" y "encargado a 1536 px". Al verificar D-008 hay que quitar la marca. |

### 11.4 Ejecuciones

1. Suite completa sobre `ed25734`, antes de la prueba de D-008: **150 pasan**, 8 omitidas y 0 fallan (6,6 min).
2. E22 sola con la prueba nueva: 14 se comportan como se espera (incluida la falla esperada de D-008) y 4 se omiten.
3. **Regresión final** (suite completa, 160 pruebas): **150 pasan, 1 falla como se espera (D-008), 9 omitidas y 0 fallos inesperados** (6,8 min).
