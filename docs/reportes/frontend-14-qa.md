# Reporte del agente 14 · QA (control de calidad)

> Fecha: 13/12/2026 · Modo de datos: `simulado` · Rama: `frontend-maricruz` · No se modificó código de la aplicación (solo `pruebas/e2e/**`, `playwright.config.js`, `docs/qa/**` y este reporte).

## 1. Resumen

| Indicador | Resultado |
|---|---|
| Escenarios de la §15 aprobados | **22 de 23** en escritorio (1280×800) y en celular (375×812). Falla el **23** (consola) por D-002. |
| Pruebas | 156: **135 pasan**, **13 fallan**, 8 omitidas por diseño (teclado y anchos fijos solo en escritorio), 0 intermitentes |
| Duración de `npm run test:e2e` | **7,2 min** (límite: 10 min), 4 trabajadores |
| Defectos registrados | 6: **Crítica 0 · Alta 1 · Media 1 · Baja 4**. Los 6 están **Abiertos**. |
| Capturas | 70 de pantallas por rol en los dos tamaños + 8 de estados + 2 de impresión, CSV y PDF del reporte |
| Accesibilidad | Etiquetas, nombres, contraste AA del texto, foco visible, Esc en modales, errores de formulario: ✅. "Saltar al contenido" en P6–P8: ❌ (D-003). axe/Lighthouse: sin ejecutar (falta aprobación) |

**Resultado: no se cumplen los criterios de aceptación de 14**: el escenario 23 falla y hay un defecto Alto abierto (D-002). Los 13 fallos de la suite vienen de solo **dos causas**: D-002 (12 fallos: e23 y el recorrido visual de admin, encargado y vendedor en ambos tamaños) y D-003 (1 fallo).

### Defectos

| ID | Severidad | Título | Dueño | Estado |
|---|---|---|---|---|
| [D-002](../qa/defectos/D-002.md) | **Alta** | Panel bajo el SW: sin Montserrat ni Material Symbols, íconos como texto, 2 errores de consola por página | 02 (`src/app.js:24`, C-0) y 13 (`sw.js`, C-1/C-2) | Abierto |
| [D-003](../qa/defectos/D-003.md) | Media | "Saltar al contenido" invisible al enfocarse en P6, P7 y P8 | 04 (`_simple-inicio.ejs:16`) | Abierto |
| [D-001](../qa/defectos/D-001.md) | Baja | K2 dice "Producto agregado/actualizado/Pares sumados…" en vez de "Producto guardado" (§10) | 08 (`js/inventario/panel.js:442`) | Abierto |
| [D-004](../qa/defectos/D-004.md) | Baja | P8: texto "Escribe tu contraseña actual y la nueva." fuera de la especificación | 04 (`cambiar-contrasena.ejs:16`) | Abierto |
| [D-005](../qa/defectos/D-005.md) | Baja | P6–P8 siguen con el layout provisional `_simple-inicio`/`_simple-fin` | 04 | Abierto |
| [D-006](../qa/defectos/D-006.md) | Baja | K5 a 1280 px: "Selecciona destin" cortado | 11 (`traspasos.ejs`) | Abierto |

D-002, D-004 y D-005 ya estaban en el plan (D-42/D-43, C-2 y C-3 de 04); QA confirma que **siguen sin aplicarse**. D-006 es la O-3 de 11 ("si QA lo reporta, 11 lo ajusta").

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
| `docs/qa/defectos/D-001.md` … `D-006.md` | Defectos |
| `docs/qa/capturas/**` | Evidencia visual, CSV y PDF |

## 8. Decisiones tomadas sin consultar
- **E02**: el bloqueo se prueba con clave IP + usuario, como decidió D-05. Otro usuario desde la misma IP no queda bloqueado.
- **"1 par" frente a "par(es)"** en el mensaje de WhatsApp: se aceptan los dos. Es una interpretación válida de la plantilla de la §10, así que no se registró como defecto.
- **E10** acepta los dos textos de aviso para que el flujo no quede oculto por D-001. La prueba exacta de D-001 está marcada `test.fail`: cuando 08 lo corrija, Playwright la marcará como "pasó inesperadamente" y habrá que quitar la marca.
- **E20**: se espera a que termine la precarga del SW antes de adelantar el reloj. Con un reloj que salta 30 minutos, esa precarga contaría como actividad. En uso real ocurre en los primeros segundos, así que no es defecto.
- **K6 Movimientos** es una lista de tarjetas por diseño. La regla "tablas → tarjetas" se verifica en K2, la única pantalla con tabla.
- Descartado: la sospecha de que el panel del admin mostraba "Menú" a 1280 px. No se reproduce: a 1280 y 1440 px se ven los 9 enlaces.

## 9. Criterios de aceptación de 14

- [ ] Los 23 escenarios pasan en escritorio y celular: **22/23** (falla el 23 por D-002).
- [ ] Cero defectos críticos o altos abiertos: **1 Alto abierto (D-002)**.
- [x] La matriz cubre módulos, funcionalidades y reglas (con los huecos señalados en §3).
- [x] Captura de cada pantalla por rol en ambos tamaños.
- [x] `npm run test:e2e` en menos de 10 minutos (7,2 min).

Siguiente paso propuesto al orquestador:
1. Aplicar C-0 (02) y C-1/C-2 (13) para D-002, y C-2/C-3 (04) para D-003 a D-005.
2. Asignar D-001 a 08 y D-006 a 11.
3. Después QA verifica cada corrección, cambia el estado de cada defecto y vuelve a correr toda la suite.
