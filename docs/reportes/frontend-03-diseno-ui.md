# Reporte — Agente 03 Diseño UI (frontend)

**Fecha:** 13/12/2026
**Rama:** `frontend-celeste`. Nada está en commit: todo queda como cambios locales para revisión.
**Estado:** terminado. Quedan 3 asuntos fuera de mi territorio para el orquestador (§8).

**Fuentes:**
- `docs/especificacion-funcional.md`: §7 (estados), §9 (formularios), §10 (mensajes) y §13 (diseño).
- `docs/contratos/` del arquitecto: `README.md` (CSP, estáticos, capas) y `motor.js` (`atributosHtml`, `{ valido, campos }`).
- `recursos/logo-don-david.png`.
- `docs/plan.md` (territorios §5, fase 2).

**Contrato publicado:** [`docs/contratos/componentes.md`](../contratos/componentes.md) (v1.0).

> **Skill `ui-ux-pro-max`:** no está instalada en este entorno; tampoco aparece en las skills de la sesión (D-12, riesgo R4). La revisión de diseño se hizo a mano con su lista de verificación (§5): contraste, objetivos táctiles, foco, jerarquía, espaciado, estados, movimiento reducido y responsividad. Toda la revisión se midió con Playwright, no a ojo.

## Criterios de aceptación

| Criterio | Resultado | Evidencia |
|---|---|---|
| Ninguna pantalla necesita estilos propios fuera del tema y de `componentes.css` | ✅ | El catálogo completo se arma solo con parciales, `dd-*` y utilidades de Bootstrap. Las únicas excepciones son las muestras de color y de sombra del propio catálogo |
| Todos los componentes interactivos tienen estados de carga, error, vacío y deshabilitado | ✅ | Ver §3 (tabla de estados por componente) |
| Radios, sombras, Montserrat y Material Symbols en todo el catálogo | ✅ | Fuente calculada `Montserrat…` y `document.fonts.check('Material Symbols Rounded') = true` en los 4 anchos |
| Contraste AA verificado; foco visible en todos los controles | ✅ (con 1 observación) | §1.2. El borde de campo de la §13.1 da 1.70:1 (observación O-1). Foco: anillo `0 0 0 .25rem` en botones, campos y casillas; `outline` de 3 px en el resto |
| La tabla responsiva es tarjetas a 360 px, tabla a 1280 px y tabla al imprimir | ✅ | Playwright: `tr` con `display: block` a 360, `table-row` a 768, 1280 y 1440, y `table-row` con `media: print` a 360 |
| No existe ningún uso de `alert`, `confirm` ni `prompt` | ✅ | `grep` sin usos. En la prueba, 0 diálogos nativos (`page.on('dialog')`) |

**Verificación automática:** 49 de 49 comprobaciones de interacción pasan (script de Playwright con Edge; lista en §4).
- `npm test`: 124 de 124 pasan (las capas siguen limpias).
- `/dev/componentes`: 200 en desarrollo y **404 en producción**.
- 0 errores de consola a 360, 768, 1280 y 1440 px.

---

## 1. Catálogo de tokens visuales

### 1.1 Color

Todos los tokens de la §13.1 están en `publico/css/tema.css`. Además sobrescribí las variables de Bootstrap: `--bs-primary`, `--bs-body-bg`, `--bs-body-font-family`, `--bs-border-color`, `--bs-border-radius`, `--bs-success`, `--bs-warning`, `--bs-danger`, `--bs-info` y sus versiones `-rgb`, `-text-emphasis` y `-bg-subtle`, más los enlaces, los encabezados y el anillo de foco.

Agregué 5 tokens derivados que la §13.1 no tenía, para cumplir el contraste en los estados de §7:

| Token | Valor | Para qué |
|---|---|---|
| `--dd-texto-atenuado` | `#5C6670` | Texto secundario |
| `--dd-acento-oscuro` | `#7A5A1E` | Texto de la insignia "Venta" y "Más vendido" |
| `--dd-acento-100` | `#F6EDD9` | Fondo de esa misma insignia |
| `--dd-exito-fuerte` | `#065F46` | Estado "Recogido" (verde oscuro) |
| `--dd-neutro` / `--dd-neutro-100` | `#3F4A54` / `#E7E5E0` | Estados grises |

### 1.2 Contraste (WCAG 2.1, calculado con la fórmula de luminancia relativa)

| Combinación | Razón | AA |
|---|---|---|
| Texto `#0F2A3A` / fondo `#F5F1E8` | 13.19 | ✅ |
| Texto `#0F2A3A` / tarjeta `#FFFFFF` | 14.87 | ✅ |
| Blanco / primario `#173B50` (botón principal, barra) | 11.81 | ✅ |
| Primario / beige `#E9E1CC` (chip) | 9.06 | ✅ |
| Enlace `#2E6A8A` / fondo | 5.26 | ✅ |
| Atenuado `#5C6670` / fondo | 5.19 | ✅ |
| `#0F2A3A` / acento `#C5A365` (botón "Entrar") | 6.23 | ✅ |
| Acento / primario (subrayado del menú, logo) | 4.95 | ✅ |
| Éxito / `#D1FAE5` · Advertencia / `#FEF3C7` · Error / `#FEE2E2` · Info / `#E0F2FE` | 4.84 · 4.51 · 5.30 · 5.17 | ✅ |
| Dorado oscuro / `#F6EDD9` (insignia acento) | 5.45 | ✅ |
| Neutro / `#E7E5E0` (insignia gris) | 7.19 | ✅ |
| Blanco / éxito fuerte · Blanco / peligro | 7.68 · 6.47 | ✅ |
| **Blanco / acento** | 2.39 | ❌ No se usa: el botón acento lleva texto oscuro |
| **Borde de campo `#CFC6B0` / blanco** (§13.1) | 1.70 | ⚠️ No llega al 3:1 de WCAG 1.4.11. Ver O-1 |

### 1.3 Tipografía

- Montserrat 400, 500, 600, 700 y 800 de Google Fonts. La CSP ya lo permite.
- Escala:

  | Elemento | Tamaño y peso |
  |---|---|
  | h1 | 1.75rem · 700 |
  | h2 | 1.25rem · 700 |
  | h3 | 1.125rem · 700 |
  | Texto | 1rem · 400 |
  | `.small` | 0.875rem |
  | Etiqueta de campo | 0.75rem · 600, mayúsculas |
  | Cifra de indicador | 2rem · 800 |

- Todas las medidas están en `rem`, así que el ajuste de 90–130 % escala la interfaz completa.

### 1.4 Forma

- **Radios:** tarjetas y modales 16 px; botones, campos y selectores 12 px; chips e insignias, píldora.
- **Sombras:** `--dd-sombra-1` (tarjeta), `-2` (cursor encima y desplegables), `-3` (modal).
- **Objetivo táctil:** 44 px (`--dd-alto-control`). El botón pequeño mide 36 px a la vista y completa los 44 px de área táctil con `::after`.

### 1.5 Movimiento

| Token | Valor | Uso |
|---|---|---|
| Rápida | 150 ms | Cursor encima, foco, cambios sutiles |
| Estándar | 300 ms | `--animate-duration` de Animate.css: modales, paneles y toasts con `fadeInUp` / `fadeIn` |

- Curva: `ease-in-out`.
- Con `prefers-reduced-motion: reduce` todas las animaciones y transiciones bajan a 0.01 ms. Verificado: la duración del esqueleto es `1e-05s`.

## 2. Librería de componentes

El detalle de parámetros y los ejemplos están en [`componentes.md`](../contratos/componentes.md).

**Parciales (`vistas/componentes/`, 23):**
- Íconos y botones: `icono`, `boton`, `boton-flotante`.
- Campos: `campo`, `selector`, `buscador`, `casilla`, `radio-tarjeta`, `chip-casilla`.
- Contenedores: `tarjeta` (normal e indicador), `modal`, `tabla-responsiva`.
- Etiquetas: `insignia`, `chip` (enlace, filtro removible, etiqueta).
- Estados: `esqueleto` (tarjetas, tabla, lista), `spinner`, `estado-vacio`, `estado-error`.
- Accesibilidad y formularios: `panel-accesibilidad`, `resumen-errores`, `pasos` (P4).
- Recursos de layout: `recursos-cabeza`, `recursos-pie`.

**Módulos (`publico/js/ui/`, 11):**
- Formularios y botones: `formularios.js` (`conectarFormulario`, `enviarJson`, `ErrorApi`), `botones.js`.
- Diálogos y avisos: `modal.js`, `confirmar.js`, `toast.js`.
- Accesibilidad: `accesibilidad.js` + `accesibilidad-inicial.js` (script clásico para el `<head>`, porque la CSP prohíbe scripts en línea).
- Datos: `estados.js`, `formato.js`.
- Conexión: `iniciar.js` (conecta `data-dd-*`), `catalogo-componentes.js` (solo para el catálogo).

**Servidor:**
- `modulos/dev/ayudantes-ui.js`: `res.locals.ui` con `atributosRegla`, `ayuda`, `opciones`, `formato`, `mensaje`, tonos y utilidades.
- Al arrancar, verifica que `estados.js` coincida con `COLORES_ESTADO_APARTADO`, `COLORES_ESTADO_TRASPASO` y `COLORES_TIPO_MOVIMIENTO` del dominio.

**Decisiones de diseño:**
1. **Modal sobre `<dialog>` nativo** en lugar del JS de Bootstrap. `showModal()` vuelve inerte el resto de la página (foco atrapado sin trucos). Además el foco se devuelve explícitamente al disparador y se anima con los tokens.
2. **`campo.ejs` no repite reglas.** `required`, `minlength`, `maxlength`, `pattern`, `inputmode`, `autocomplete` y `placeholder` salen de `atributosHtml(regla)`. La validación en el navegador usa `validarCampo` y `validarFormulario` del mismo `motor.js` servido en `/js/dominio/`.
3. **Espacio fijo para el error** bajo cada campo (`min-height`), para que el formulario no "salte" al validar.
4. **En confirmaciones destructivas el foco inicial va a "Cancelar"**, la opción segura.
5. **Botón acento con texto oscuro:** el blanco sobre dorado no cumple contraste.
6. **El logo (dorado sobre transparente) solo va sobre `--dd-primario`** (4.95:1). Sobre el beige se pierde.

## 3. Estados por componente

| Componente | Predeterminado | Encima | Foco | Activo | Deshabilitado | Cargando | Error | Vacío |
|---|---|---|---|---|---|---|---|---|
| Botón (6 variantes) | ✅ | ✅ | ✅ anillo | ✅ −1 px | ✅ 55 % | ✅ spinner + "Procesando…" | — | — |
| Campo / selector | ✅ | ✅ borde | ✅ anillo | — | ✅ | — | ✅ anillo rojo + mensaje + resumen | placeholder |
| Casilla / radio-tarjeta / chip-casilla | ✅ | ✅ | ✅ | ✅ marcado (ícono relleno) | ✅ (radio: borde punteado) | — | ✅ grupo (`data-dd-grupo`) | — |
| Formulario | ✅ | — | primer error | — | ✅ al enviar | ✅ | ✅ 400 de la API en los campos | — |
| Tabla | ✅ | ✅ fila | — | — | — | esqueleto `tabla` | `estado-error` | ✅ `vacio` |
| Modal / confirmar | ✅ | — | ✅ atrapado | — | `bloquearModal` | botón cargando | ✅ (formulario dentro) | — |
| Chip | ✅ | ✅ | ✅ | ✅ resaltado | — | — | — | — |
| Buscador | ✅ | ✅ | ✅ | — | ✅ | — | — | limpiar oculto |
| Toast | 4 tonos con ícono | pausa | pausa | — | — | — | ✅ `peligro` | — |
| Panel de accesibilidad | ✅ | ✅ | ✅ | — | ✅ en los límites 90 y 130 | — | — | — |

## 4. Verificación con Playwright (Edge, 49 de 49)

**Accesibilidad**
- Abre con teclado; 130 % es el máximo; "Aumentar" se deshabilita; `<html>` queda en 130 %.
- Esc cierra y devuelve el foco. Tocar fuera cierra. "Restablecer" borra la clave. 90 % es el mínimo.
- **Se aplica antes de pintar:** el tamaño ya es 130 % en `readyState = interactive` tras recargar.
- 130 % sin desplazamiento horizontal a 360, 768, 1280 y 1440 px.
- A 360 px el panel ocupa el ancho bajo la barra.

**Modal**
- Foco inicial dentro y Tab atrapado (8 tabulaciones).
- F7 con $50 → "El anticipo mínimo es $130 (10% del total)." (M-AP-03).
- Esc cierra y devuelve el foco al disparador; lo capturado se conserva.

**Confirmar**
- Usa un diálogo propio; "Aceptar" resuelve `true`.
- En modo peligro el foco inicial está en "Cancelar"; Esc cancela y retira el diálogo.

**Formulario F2**
- Vacío: el resumen muestra los 4 errores y el foco va al primer campo.
- `.is-invalid` y `aria-invalid` aplicados. Al salir del campo aparece M-AUT-04.
- Al enviar: botón deshabilitado con "Procesando…".
- El error 400 de la API ("Ese usuario ya existe…") se pinta en el campo `usuario`; no se pierde lo capturado.
- Mostrar/Ocultar funciona y cambia `aria-pressed`.

**Toast**
- `aria-live="polite"`; se cierra solo a los 4 s.

**Buscador**
- "Limpiar" aparece con texto; al limpiar vacía el campo y se oculta.

**Radio-tarjeta**
- Las flechas mueven la selección y saltan la tarjeta deshabilitada.

**Tabla**
- A 360 px es tarjeta, la celda `vacio` se oculta y `::before` muestra `data-etiqueta`.
- Al imprimir a 360 px es tabla (`thead` = `table-header-group`).

**Global**
- `prefers-reduced-motion` desactiva las animaciones.
- 0 diálogos nativos y 0 errores de consola.

**Correcciones hechas durante la revisión visual:**
- La radio-tarjeta desbordaba a 360 px con texto al 130 %: la insignia ahora salta de línea.
- A 768 px la tabla de 8 columnas se recortaba: ahora se desplaza dentro de su contenedor.
- El selector con error perdía la flecha.
- Los folios se partían en "V-" / "000123": nueva opción de columna `nowrap`.
- El esqueleto de tabla era invisible sobre el beige.
- El color de `code` era rosa de Bootstrap: ahora es `--dd-primario-claro`.

## 5. Guía de uso responsivo y de accesibilidad para el equipo

Resumen; la versión completa está en `componentes.md` §7.

1. Prueba a **360, 768, 1280 y 1440 px**, y también con el texto al **130 %**. Ninguna página debe desplazarse a lo ancho; usa `min-w-0` en hijos de flex o grid.
2. **Tablas:** usa `tabla-responsiva`. Por debajo de 768 px son tarjetas; marca la columna `principal` y usa `nowrap` en folios y SKU.
3. **Formularios:**
   - Usa `campo` y `selector` con la regla del dominio y `conectarFormulario`.
   - Una columna en celular; `.dd-formulario__rejilla--dos` en escritorio.
   - En formularios largos, `.dd-formulario__pie--fijo`.
4. Cada pantalla muestra `esqueleto` al cargar y en cada recarga parcial, `estado-vacio` y `estado-error` con "Reintentar".
5. Botones de solo ícono con `etiqueta`. Íconos `aria-hidden`. Sin emojis.
6. `confirmar()` para toda acción destructiva y `avisar()` para los éxitos de la §10. Nunca `alert`, `confirm` ni `prompt`.
7. Sin `<script>` en línea ni `onclick` (CSP): usa `data-dd-*` o el módulo de la pantalla.
8. Lista de `ui-ux-pro-max` aplicada:
   - Contraste ≥ 4.5:1 en texto.
   - Táctil ≥ 44 px.
   - Foco visible.
   - Una acción principal por bloque.
   - Etiqueta siempre visible.
   - Errores junto al campo y en el resumen.
   - Estados de carga sin saltos de diseño.
   - Movimiento ≤ 300 ms y respeto a `prefers-reduced-motion`.
   - Números tabulares y alineados a la derecha.

## 6. Capturas (`docs/reportes/capturas/frontend-03/`)

| Archivo | Qué muestra |
|---|---|
| [`catalogo-360.png`](capturas/frontend-03/catalogo-360.png) | Catálogo completo a 360 px (página completa) |
| [`catalogo-1280.png`](capturas/frontend-03/catalogo-1280.png) | Catálogo completo a 1280 px (página completa) |
| [`accesibilidad-360.png`](capturas/frontend-03/accesibilidad-360.png) · [`accesibilidad-1280.png`](capturas/frontend-03/accesibilidad-1280.png) | Panel de accesibilidad abierto (360 px al 130 %) |
| [`modal-360.png`](capturas/frontend-03/modal-360.png) · [`modal-1280.png`](capturas/frontend-03/modal-1280.png) | Modal F7 con fondo desenfocado |

## 7. Archivos creados (todos dentro de mi territorio, salvo los de §8)

```
src/presentacion/publico/css/tema.css · componentes.css
src/presentacion/publico/js/ui/  accesibilidad.js · accesibilidad-inicial.js · botones.js · catalogo-componentes.js · confirmar.js
                                 estados.js · formato.js · formularios.js · iniciar.js · modal.js · toast.js
src/presentacion/vistas/componentes/  (23 parciales de §2)
src/presentacion/vistas/paginas/catalogo-componentes.ejs
src/presentacion/modulos/dev/rutas.js · ayudantes-ui.js
docs/contratos/componentes.md
docs/reportes/frontend-03-diseno-ui.md · docs/reportes/capturas/frontend-03/*.png
```

No modifiqué ningún archivo existente.

## 8. Pendientes y observaciones para el orquestador

| # | Tema | Detalle | Propuesta |
|---|---|---|---|
| T-1 | **Archivo en territorio de 05** | Por instrucción explícita copié el logo a `src/presentacion/publico/img/logo-don-david.png`. Esa carpeta es de 05 (plan §5). Es un archivo nuevo, sin cambios a otros | Aprobarlo como entrega de 03 a 05, o anotar ➕ para 03 solo en ese archivo |
| T-2 | **Capturas del reporte** | `docs/reportes/capturas/frontend-03/` no figura en la tabla de territorios | Anotar que cada agente es dueño de `docs/reportes/capturas/frontend-NN/` |
| T-3 | **Favicon** | El catálogo usa el logo PNG como ícono para no dejar un 404 en la consola (escenario 23). Los layouts de 05 no tienen favicon todavía | 05 agrega un favicon cuadrado en `publico/img/` y su `<link rel="icon">` en los layouts |
| O-1 | **Borde de campo (§13.1)** | `#CFC6B0` sobre blanco da 1.70:1, por debajo del 3:1 de WCAG 1.4.11 para componentes. Respeté la especificación; la etiqueta visible, el hover (`#A99E84`), el foco y el error sí cumplen | Cambiar `--dd-borde-campo` a `#8A7F66` (3.96:1) o similar en la §13.1. Es un cambio de un token y no toca ningún componente |
| P-2 | **Includes de EJS** | Las vistas incluyen con ruta relativa (`../componentes/x`, `../../componentes/x`), porque EJS solo busca en `views` si es un arreglo | 02 agrega en `app.js` `app.set('view options', { views: [path.join(PRESENTACION, 'vistas')] })`. Así funciona `include('componentes/boton', …)` desde cualquier profundidad. Las rutas relativas siguen funcionando |
| P-3 | **`res.locals.ui`** | Lo instala `modulos/dev/rutas.js` (`orden = -100`) en todas las páginas, también en producción; solo `/dev/componentes` se limita a desarrollo. El nombre `dev` puede confundir | Opcional: que 02 monte `instalarAyudantesUi` en `app.js` (o crear un módulo `ui`) y dejar `dev` solo para el catálogo |
| P-4 | **Dependencias** | No agregué ninguna. Para las capturas usé el `@playwright/test` ya instalado con Edge del sistema (`channel: 'msedge'`), sin descargar navegadores | — |

**Siguiente fase (3):** 04 Autenticación y 05 Navegación ya pueden consumir el contrato. 05 incluye `recursos-cabeza` y `recursos-pie` en sus 3 layouts, coloca `panel-accesibilidad` en la barra (o `flotante: true` en el layout simple) y usa `body.dd-con-barra-inferior` en el sitio público.
