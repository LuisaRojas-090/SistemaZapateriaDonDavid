# Contrato de componentes de UI — Zapatería Don David

> Dueño: agente 03 Diseño UI · Versión 1.0 · 13/12/2026.
> Catálogo vivo: `GET /dev/componentes` (solo fuera de producción; en producción responde 404).
> Todo cambio a este contrato se pide al orquestador y se anota en `docs/contratos/CAMBIOS.md`.

**Regla de oro:** ninguna pantalla escribe estilos propios. Todo sale de `tema.css`, de `componentes.css` y de las utilidades de Bootstrap 5.3. Si falta algo, se le pide a 03.

---

## 1. Archivos

| Archivo | Qué es |
|---|---|
| `src/presentacion/publico/css/tema.css` | Tokens `--dd-*`, variables de Bootstrap con la marca, tipografía, foco, `prefers-reduced-motion` |
| `src/presentacion/publico/css/componentes.css` | Clases `dd-*` de los componentes, tabla responsiva y estilos de impresión |
| `src/presentacion/vistas/componentes/*.ejs` | Parciales (§4) |
| `src/presentacion/publico/js/ui/*.js` | Módulos ES del navegador (§5) |
| `src/presentacion/modulos/dev/ayudantes-ui.js` | Ayudantes `ui` para los parciales (§2) |
| `src/presentacion/modulos/dev/rutas.js` | Instala `res.locals.ui` y sirve `/dev/componentes` |
| `src/presentacion/publico/img/logo-don-david.png` | Logo (dorado sobre transparente: **solo sobre `--dd-primario`**) |

## 2. Cómo se usan en una vista

### 2.1 Recursos del layout (05 Navegación)

```ejs
<head>
  <meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
  <%- include('../componentes/recursos-cabeza') %>   <%# tamaño de texto antes de pintar + fuentes + CSS %>
</head>
<body>
  …
  <%- include('../componentes/recursos-pie') %>     <%# Bootstrap JS + /js/ui/iniciar.js %>
  <script type="module" src="/js/<modulo>/<pantalla>.js"></script>
</body>
```

- Orden de CSS: Bootstrap → Animate.css → `tema.css` → `componentes.css`.
- `recursos-cabeza` carga `/js/ui/accesibilidad-inicial.js` (script clásico y bloqueante). Debe ir **antes** de las hojas de estilo.
- Sin `<script>` en línea ni `onclick` (CSP, D-18). El comportamiento se conecta con `data-dd-*` (§5.1) o con el módulo de la pantalla.

### 2.2 Incluir un parcial

```ejs
<%- include('../componentes/boton', { texto: 'Guardar', variante: 'primario', icono: 'save', tipo: 'submit' }) %>
```

- **Ruta relativa a la vista que incluye.** Desde `vistas/paginas/x.ejs` es `'../componentes/boton'`; desde `vistas/paginas/<modulo>/x.ejs` es `'../../componentes/boton'`. EJS solo busca en la carpeta `views` si esta es un arreglo (ver la propuesta P-2 del reporte de 03).
- **Herencia de variables.** EJS pasa al parcial todas las variables de la vista. Si la página tiene una variable `titulo` y no le pasas `titulo` a `estado-vacio`, el parcial usará la de la página. Pasa siempre los parámetros que el componente usa; para dejar uno vacío, pásalo como `null`.
- `ui` está disponible en todas las vistas (`res.locals.ui`). Lo instala `modulos/dev/rutas.js` con `orden = -100`.

### 2.3 Ayudantes `ui` (servidor)

| Ayudante | Uso |
|---|---|
| `ui.atributosRegla(regla, contexto)` | Objeto de atributos de `atributosHtml()` del dominio |
| `ui.ayuda(regla, ctx)` · `ui.opciones(regla, ctx)` | Ayuda y opciones resueltas de la regla |
| `ui.atributos({ … })` | Objeto → texto de atributos escapado (omite `false`, `null` y `undefined`; `true` da un atributo booleano) |
| `ui.clases(...)` · `ui.escapar(t)` · `ui.idUnico(prefijo)` | Utilidades |
| `ui.formato.dinero/fecha/fechaHora/hora/pares/numero` | Formatos del dominio (§6) |
| `ui.mensaje('M-GEN-05')` | Textos de la §10 |
| `ui.tonoDe(texto, grupo)` · `ui.tonoApartado` · `ui.tonoTraspaso` · `ui.tonoMovimiento` · `ui.TONOS` | Tono de insignia (§7) |

---

## 3. Tokens

| Token | Valor | Uso |
|---|---|---|
| `--dd-primario` | `#173B50` | Barras, botón principal, estados activos |
| `--dd-primario-oscuro` | `#0F2A3A` | Hover de primario, títulos, texto (`--dd-texto`) |
| `--dd-primario-claro` | `#2E6A8A` | Enlaces, anillo de foco |
| `--dd-acento` | `#C5A365` | Botón "Entrar" y "Más vendido" (siempre con texto `#0F2A3A`) |
| `--dd-acento-oscuro` / `--dd-acento-100` | `#7A5A1E` / `#F6EDD9` | Insignia acento (texto y fondo) |
| `--dd-fondo` · `--dd-superficie` · `--dd-superficie-suave` | `#F5F1E8` · `#FFFFFF` · `#FAF8F2` | Fondo general, tarjetas, encabezados de tabla |
| `--dd-borde` · `--dd-borde-campo` · `--dd-beige` | `#DDD5C2` · `#CFC6B0` · `#E9E1CC` | Bordes, bordes de campo, chips |
| `--dd-texto-atenuado` | `#5C6670` | Texto secundario (5.19:1 sobre el fondo) |
| `--dd-exito` / `-advertencia` / `-peligro` / `-info` | `#047857` / `#B45309` / `#B91C1C` / `#0369A1` | Estados (fondos `-100`: `#D1FAE5` / `#FEF3C7` / `#FEE2E2` / `#E0F2FE`) |
| `--dd-exito-fuerte` · `--dd-neutro` / `--dd-neutro-100` | `#065F46` · `#3F4A54` / `#E7E5E0` | "Recogido" · insignias grises |
| `--dd-radio-tarjeta` · `--dd-radio-control` · `--dd-radio-pildora` | 16 px · 12 px · completo | Tarjetas y modales · botones y campos · chips e insignias |
| `--dd-alto-control` | 2.75rem (44 px) | Objetivo táctil |
| `--dd-sombra-1/2/3` | — | Tarjeta · cursor encima y desplegables · modales |
| `--dd-duracion-rapida` · `--dd-duracion-estandar` · `--dd-curva` | 150 ms · 300 ms · `ease-in-out` | Cursor y foco · modales, paneles y toasts |

**Tipografía:** Montserrat. h1 1.75rem/700 · h2 1.25rem/700 · h3 1.125rem/700 · texto 1rem/400 · `.fw-medium` 500 · `.small` 0.875rem · `.form-label` 0.75rem/600 en mayúsculas · `.dd-indicador__cifra` 2rem/800. Todo en `rem`, para que el ajuste de accesibilidad (90–130 %) escale la interfaz completa.

Contraste verificado: tabla en `/dev/componentes` y en el reporte de 03.

---

## 4. Parciales EJS (`vistas/componentes/`)

Parámetros entre `[ ]` = opcionales.

| Parcial | Parámetros | Notas de accesibilidad |
|---|---|---|
| `icono` | `nombre, [clase, etiqueta, relleno]` | `aria-hidden="true"`; con `etiqueta` → `role="img"`. Solo Material Symbols Rounded, **sin emojis**. `relleno` = estado activo |
| `boton` | `texto, [variante: primario\|secundario\|fantasma\|peligro\|acento\|exito, tamano: normal\|pequeno, icono, iconoFinal, tipo, href, cargando, deshabilitado, soloIcono, etiqueta, bloque, id, clase, atributos]` | `soloIcono` exige `etiqueta` (aria-label). `cargando` → spinner + "Procesando…", `disabled`, `aria-busy`. Con `href` + `deshabilitado` → `aria-disabled` y `tabindex=-1` |
| `campo` | `regla, [valor, error, contexto, id, icono, etiqueta, ayuda, deshabilitado, soloLectura, clase, atributos]` | Etiqueta arriba (`for`), `aria-describedby` = ayuda + error, `aria-invalid`. Contraseña → botón Mostrar/Ocultar (`aria-pressed`). `regla.control === 'area'` → `<textarea>` |
| `selector` | `regla, [valor, error, contexto, id, opciones, placeholder, etiqueta, ayuda, icono, deshabilitado, clase, atributos]` | Opción vacía con el placeholder de la regla (`placeholder: null` la quita) |
| `casilla` | `nombre, etiqueta, [valor, marcada, deshabilitada, conteo, id, clase, atributos]` | Fila de 44 px. El conteo también se anuncia como "(n)" |
| `radio-tarjeta` | `nombre, valor, titulo, [texto, insignia: { texto, tono }, marcada, deshabilitada, id, clase, atributos]` | Radio nativo (flechas). Agrupa en `<fieldset><legend>` |
| `chip-casilla` | `nombre, valor, etiqueta, [marcada, deshabilitada, id, atributos]` | Casilla nativa con aspecto de chip. Grupo: `<fieldset class="dd-chips" data-dd-grupo="<nombre>">` |
| `tarjeta` | `[titulo, nivel, cuerpo \| parcial + datos, acciones, tipo: normal\|indicador, cifra, nota, icono, interactiva, id, clase, etiqueta]` | `<section>`. Normal `p-4 p-lg-5`; indicador `p-4` con cifra 800 |
| `insignia` | `texto, [tono, grupo, icono]` | Sin `tono` usa `ui.tonoDe(texto, grupo)` |
| `modal` | `id, titulo, [cuerpo \| parcial + datos, pie, tamano: normal\|grande, peligro]` | `<dialog>` con `aria-labelledby`; los botones `data-dd-cerrar` cierran |
| `tabla-responsiva` | `columnas, filas, [titulo, acciones(fila), etiquetaAcciones, pie, vacio, id, clase]` | Ver §4.1 |
| `chip` | `texto, [tipo: enlace\|filtro\|etiqueta, href, resaltado, icono, clave, valor, atributos]` | Filtro: `aria-label="Quitar filtro <texto>"`; con `href` es enlace, sin `href` es botón con `data-dd-quitar-filtro`. Resaltado → `aria-current="true"` |
| `boton-flotante` | `icono, etiqueta, [variante: primario\|acento, posicion: abajo\|arriba, href, id, atributos]` | En celular sube sobre la barra inferior si `<body class="dd-con-barra-inferior">` |
| `buscador` | `[regla, nombre, valor, etiqueta, placeholder, etiquetaVisible, id, contexto, clase, atributos]` | `type="search"`, `role="search"`, botón "Limpiar búsqueda" visible solo con texto |
| `esqueleto` | `[tipo: tarjetas\|tabla\|lista, cantidad, etiqueta]` | `role="status"`, `aria-busy`, texto oculto "Cargando…" |
| `spinner` | `[texto, enLinea]` | `role="status"` |
| `estado-vacio` | `icono, titulo, [texto, accion: { texto, href, icono, variante, atributos }, nivel]` | — |
| `estado-error` | `[mensaje: 'M-GEN-05'\|'M-GEN-06'\|texto, reintentar: true\|'<url>', titulo, nivel]` | `role="alert"`. `true` → botón `data-dd-reintentar` (lo escucha la pantalla) |
| `panel-accesibilidad` | `[flotante, sobreOscuro, id]` | Ver §5.6. 05 decide dónde se coloca |
| `resumen-errores` | `[campos, errores]` | Primer hijo del `<form>`; `role="alert"`, `tabindex=-1` |
| `pasos` | `pasos: string[], actual, [etiqueta]` | `<ol>` con `aria-current="step"` (P4) |
| `recursos-cabeza` · `recursos-pie` | — | §2.1 |

### 4.1 Tabla responsiva

```ejs
<%- include('../componentes/tabla-responsiva', {
  titulo: 'Ventas realizadas hoy',
  columnas: [
    { clave: 'folio', titulo: 'Folio', principal: true, nowrap: true },
    { clave: 'sucursal', titulo: 'Sucursal' },
    { clave: 'cantidad', titulo: 'Cant.', tipo: 'numero' },
    { clave: 'subtotal', titulo: 'Subtotal', tipo: 'dinero' },
    { clave: 'estado', titulo: 'Estado', tipo: 'insignia', grupo: 'apartado' },
  ],
  filas: ventas,
  acciones: (f) => include('../componentes/boton', { soloIcono: true, icono: 'edit', etiqueta: 'Editar ' + f.folio, variante: 'fantasma', tamano: 'pequeno' }),
  pie: [{ texto: 'Total general', colspan: 2 }, { texto: 4, tipo: 'numero', etiqueta: 'Pares' }, { texto: 3646.5, tipo: 'dinero', etiqueta: 'Total' }],
  vacio: { icono: 'receipt_long', titulo: 'Aún no hay ventas registradas', texto: '…', accion: null },
}) %>
```

- Tipos de columna: `texto` (escapado), `numero`, `dinero`, `pares`, `fecha`, `fechaHora`, `insignia` y `html` (**sin escapar**: solo HTML armado por la propia vista).
- Las columnas numéricas se alinean a la derecha.
- **≥ 768 px y en impresión:** tabla. Si no cabe en tableta, se desplaza dentro de su contenedor (la página nunca se desplaza a lo ancho).
- **< 768 px:** cada fila es una tarjeta y cada celda muestra su encabezado (`data-etiqueta`). La columna `principal` va arriba y en negrita.
- Una celda vacía (`null`, `undefined` o `''`) se pinta como `<td class="vacio">` sin etiqueta y no aparece en la tarjeta.
- Si la pantalla arma la tabla a mano, usa las clases `dd-tabla-contenedor` > `table.dd-tabla`, `td[data-etiqueta]`, `.dd-num`, `.dd-acciones`, `.dd-principal` y `.vacio`.

### 4.2 Clases para armar pantallas

| Clase | Para qué |
|---|---|
| `.dd-formulario__rejilla` (+ `--dos`) · `.dd-ancho-completo` | Formulario de 1 columna en celular y 2 desde `lg` cuando la tabla del formulario lo permite |
| `.dd-formulario__pie` (+ `--fijo`) | Pie de botones. `--fijo`: barra fija abajo en celular, para formularios largos |
| `.dd-chips` | Fila de chips con separación |
| `.dd-tarjeta`, `.dd-tarjeta--interactiva`, `.dd-tarjeta__encabezado` | Tarjetas armadas a mano (p. ej. tarjeta de apartado en K4) |
| `.dd-estado` | Contenedor de estado vacío o de error |
| `.text-atenuado`, `.fw-medium`, `.fw-extrabold`, `.min-w-0`, `.dd-visualmente-oculto`, `.dd-separador` | Utilidades |
| `.dd-no-imprimir` | Se oculta al imprimir (además de botones, navegación, toasts y diálogos) |
| `.dd-logo` | Logo de 40 px de alto (sobre `--dd-primario`) |

---

## 5. Módulos JS (`/js/ui/`)

Todos son módulos ES sin dependencias externas. Importan el dominio desde `/js/dominio/`.

### 5.1 `iniciar.js` (lo carga `recursos-pie`)

Conecta automáticamente:

| Atributo | Comportamiento |
|---|---|
| `[data-dd-alternar-contrasena]` | Mostrar u ocultar contraseña |
| `[data-dd-buscador]` | Botón para limpiar la búsqueda |
| `[data-dd-abrir-modal="id"]` | Abre un modal |
| `[data-dd-confirmar="mensaje"]` | Pide confirmación. Opcionales: `data-dd-confirmar-titulo`, `-aceptar`, `-peligro` |
| `[data-dd-accesibilidad-raiz]` | Panel de accesibilidad |
| `<div hidden data-dd-toast="Producto guardado" data-dd-toast-tono="exito">` | Toast que viene del servidor tras redirigir |

Con `data-dd-confirmar`, si el usuario acepta se envía el formulario o se sigue el enlace. Si el elemento no está en un formulario ni es enlace, se emite el evento `dd:confirmado`.

### 5.2 `formularios.js`

```js
import { F7 } from '/js/dominio/reglas-campos/index.js';
import { conectarFormulario, enviarJson } from '/js/ui/formularios.js';
import { avisar } from '/js/ui/toast.js';

const contexto = { total: 1299, anticipoSugerido: 195 };
conectarFormulario(form, F7.reglas, {
  validar: (crudos) => F7.validar(crudos, contexto),  // opcional (por omisión: validarFormulario de las reglas)
  contexto,                                           // para validar al salir de cada campo
  alEnviar: ({ valores }) => enviarJson(`/api/v1/apartados/${folio}/anticipo`, { ...valores, idOperacion }),
  alTerminar: () => avisar('Anticipo registrado', 'exito'),
});
```

- Valida al salir de cada campo y al enviar con las **mismas reglas** del dominio. Pinta `.is-invalid`, `aria-invalid`, el mensaje en `[data-dd-error-de="<campo>"]` y el resumen (con enlaces a cada campo). Después enfoca el primer campo con error.
- Mientras envía: botón deshabilitado, con spinner y "Procesando…".
- Un error 400 de la API (`ErrorApi.campos`) se pinta en los mismos campos. Los errores sin campo van al resumen. Sin red → M-GEN-05. Lo capturado nunca se borra.
- **Sin `alEnviar`:** POST tradicional. Si el cliente lo da por válido, se envía con el spinner. Los errores que el servidor pinte en `[data-dd-error-de]` se suben al resumen al cargar la página.
- Para campos de grupo (casillas o chips con el mismo `name`), pon un contenedor `[data-dd-error-de]` para el grupo.
- Exporta `conectarFormulario`, `enviarJson(url, cuerpo, { metodo })`, `ErrorApi`, `pintarErrores(form, campos, generales)`, `limpiarErrores(form)` y `leerValores(form, reglas)`.

### 5.3 `modal.js`

`abrirModal(idODialogo, { disparador, enfocar }) → Promise<motivo>` · `cerrarModal(id, motivo)` · `bloquearModal(id, true|false)` (impide cerrar mientras se envía).

Comportamiento:
- Usa `<dialog>.showModal()`: el resto de la página queda inerte y Tab no sale del modal.
- Cierra con Esc, la X, el clic en el fondo o los botones `data-dd-cerrar`.
- El foco vuelve al disparador.
- Entra con `animate__fadeInUp` (300 ms).
- En celular ocupa casi todo el alto, con desplazamiento interno. `tamano: 'grande'` ocupa el alto completo.

### 5.4 `confirmar.js`

`await confirmar({ titulo, mensaje, textoAceptar, textoCancelar, peligro }) → true | false`

- Con `peligro`: `role="alertdialog"`, botón rojo y el foco inicial en "Cancelar".
- **Prohibidos** `alert`, `confirm` y `prompt` del navegador.

### 5.5 `toast.js`

`avisar(texto, tono = 'exito', { duracion = 4000 })`. Tonos: `exito`, `info`, `advertencia` y `peligro`.

- Arriba a la derecha en escritorio; en celular, a todo el ancho arriba.
- `aria-live="polite"`.
- Se pausa con el cursor o el foco encima.
- Tiene botón "Cerrar notificación".

### 5.6 `accesibilidad.js`

Exporta `aplicarTamanoGuardado()`, `fijarTamano(v)`, `leerTamano()`, `conectarAccesibilidad()` y las constantes `CLAVE='dd.tamanoTexto'`, `MINIMO=90`, `MAXIMO=130` y `PASO=10`.

- El panel tiene Reducir, porcentaje (`<output aria-live>`), Aumentar y "Restablecer (100%)". Cada botón se deshabilita en su límite.
- Cierra con Esc (y devuelve el foco), con la X, al tocar fuera o cuando el foco sale del panel con Tab.
- Escritorio: desplegable de 288 px alineado al botón. Celular: ancho completo bajo la barra. La altura se calcula a partir del `header` o `nav` que contiene el botón.
- Se sincroniza entre pestañas.
- `accesibilidad-inicial.js` aplica el tamaño en el `<head>` antes de pintar.

### 5.7 Otros

| Módulo | Exporta |
|---|---|
| `botones.js` | `ponerCargando(boton, bool, texto?)`, `conCargando(boton, async () => …)` |
| `estados.js` | `TONOS`, `TONO_ESTADO_APARTADO`, `TONO_ESTADO_TRASPASO`, `TONO_TIPO_MOVIMIENTO`, `TONO_OTROS`, `TONO_POR_COLOR`, `tonoDe(texto, grupo)`, `tonoApartado`, `tonoTraspaso`, `tonoMovimiento`. Al arrancar el servidor se verifica contra `COLORES_*` del dominio (aviso en consola si no coinciden) |
| `formato.js` | Reexporta el formato del dominio (`dinero`, `numero`, `fecha`, `hora`, `fechaHora`, `fechaArchivo`, `pares`, `normalizarBusqueda`, `contieneTexto`) y agrega `porcentaje(0.15) → "15%"` |

**Mapa de estados (§7).** Registrada y WhatsApp abierto → `neutro` · Confirmada → `info` · Apartado → `exito` · Recogido → `exito-fuerte` · Cancelado y Vencido → `peligro` · En tránsito → `advertencia` · Recibido → `exito` · Entrada → `exito` · Salida → `peligro` · Venta → `acento` · Traspaso → `info` · Apartado (movimiento) → `neutro`.

---

## 6. Formatos

| Función | Resultado |
|---|---|
| `dinero(1299)` / `dinero(1549.5)` | `$1,299` / `$1,549.50` |
| `fecha(iso)` / `fechaHora(iso)` | `13/12/2026` / `13/12/2026 11:05` (America/Mexico_City) |
| `porcentaje(0.15)` | `15%` |
| `pares(1)` / `pares(3)` | `1 par` / `3 pares` |

## 7. Reglas responsivas y de accesibilidad para todo el equipo

1. Breakpoints: `sm` 576 · `md` 768 · `lg` 992 · `xl` 1200 · panel 1280 (§13.4). Prueba cada pantalla a 360, 768, 1280 y 1440 px, y también con el texto al 130 %.
2. Ninguna pantalla debe desplazarse a lo ancho a 360 px. Usa `min-w-0` en hijos de flex o grid que contengan texto largo.
3. Tablas: usa `tabla-responsiva`. Filtros laterales: a pantalla completa en celular (botón cerrar y "Ver resultados" fijo abajo). Formularios largos: `.dd-formulario__pie--fijo`.
4. Todo control mide al menos 44 × 44 px. Los botones pequeños completan el área táctil con `::after`.
5. Todo campo lleva etiqueta visible. El placeholder no la sustituye.
6. Un botón de solo ícono lleva `etiqueta` (aria-label).
7. Mensajes y contadores que cambian van en `aria-live`.
8. El foco siempre es visible. No quites el `outline` ni el anillo del tema.
9. Cada pantalla muestra **esqueleto** mientras carga, **estado vacío** y **estado de error con "Reintentar"**. Las recargas parciales también usan esqueleto o spinner.
10. El movimiento solo usa los tokens (150 y 300 ms). Con `prefers-reduced-motion` no hay animaciones (lo hace el tema).
11. Prohibidos `alert`, `confirm`, `prompt` y los emojis.

## 8. Tarjeta de producto (agente 06)

Parcial `vistas/componentes/tarjeta-producto.ejs` + comportamiento en `/js/catalogo/tarjeta-producto.js`. La usan la portada (P1), el catálogo (P2) y cualquier pantalla que muestre modelos del catálogo. No lleva CSS propio: solo clases del tema y de Bootstrap.

### 8.1 Uso

```ejs
<%- include('componentes/tarjeta-producto', { producto, sucursalPreseleccionada: 'Her-Vaz', nivel: 'h3' }) %>
```

| Parámetro | Tipo | Por omisión | Qué hace |
|---|---|---|---|
| `producto` | `ProductoCatalogo` (api.md §3) | obligatorio | Datos del modelo. `sucursales` = solo activas con existencia (`{ sucursalId, nombre, tallas }`). |
| `sucursalPreseleccionada` | nombre, id u objeto `{ id, nombre }`, o `null` | `null` | Sucursal resaltada (`dd-chip--resaltado` + `aria-current="true"`). El enlace al detalle y el chip llevan `?suc=<nombre>`. |
| `nivel` | `'h2'`…`'h6'` | `'h3'` | Etiqueta del nombre del modelo, según la jerarquía de la página. |
| `cargaDiferida` | booleano | `true` | `false` solo en las tarjetas visibles al cargar (la foto sin `loading="lazy"`). |
| `atributos` | objeto | `{}` | Atributos extra del `<article>` (p. ej. `{ hidden: true }`). |

### 8.2 Qué muestra

1. Foto 4:3 con esqueleto mientras carga; sin foto: ícono `steps` + "Sin imagen".
2. Insignia "Más vendido" (acento) arriba a la izquierda si `masVendido`.
3. Botón de ícono "Más información" arriba a la derecha (`aria-expanded`, `aria-controls`): abre una capa oscura con nombre, "Material: …" y "Tallas: …" (tallas con existencia en sucursales activas). Con cursor también se abre al pasar el puntero; Esc la cierra.
4. Cuerpo enlazado al detalle (`/producto/<SKU>[?suc=<nombre>]`): "MARCA · CATEGORÍA · GÉNERO", nombre, precio con `dinero` e insignia Disponible / Agotado.
5. Pie "Apartar en sucursal": un chip enlace por sucursal activa con existencia (`/producto/<SKU>?suc=<nombre>`), o "Sin existencia en sucursales".

No hay enlaces anidados: cuerpo, chips y botón de información son elementos hermanos.

### 8.3 API de JavaScript (`/js/catalogo/tarjeta-producto.js`)

Al importarse conecta todas las tarjetas `[data-dd-tarjeta-producto]` de la página (capa de información y esqueleto de la foto). Exporta:

| Función | Qué hace |
|---|---|
| `conectarTarjetas(raiz = document)` | Conecta las tarjetas de `raiz` que aún no lo estén (idempotente). |
| `fijarSucursalPreseleccionada(tarjeta, nombre \| null)` | Cambia el chip resaltado y el `?suc=` del enlace al detalle sin volver a pintar la tarjeta. |

Atributos de enganche: `data-dd-tarjeta-producto`, `data-sku`, `data-dd-boton-info`, `data-dd-capa-info`, `data-dd-enlace-detalle` (+ `data-href-base`), `data-dd-chip-sucursal="<nombre>"`.

### 8.4 Convención `suc`

En las URL públicas la sucursal se escribe por **nombre** (`?suc=Her-Vaz`, más legible y estable para compartir). Al leer se acepta id o nombre (sin distinguir mayúsculas). Una sucursal inactiva o desconocida se ignora. El detalle (`/producto/<SKU>`) acepta además `?talla=N` y el botón de apartar lleva a `/apartar/<SKU>?talla=N&suc=<nombre>` (módulo 07).
