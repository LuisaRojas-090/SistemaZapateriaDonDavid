# Matriz de trazabilidad — QA (frontend/14)

> Fecha: 13/12/2026 · Modo de datos: `simulado` (archivo JSON nuevo por archivo de prueba, igual a `npm run datos:reiniciar`) · Navegador: Chrome del sistema (Playwright 1.66, `channel: 'chrome'`) · Proyectos: **escritorio** 1280×800 y **celular** 375×812 (táctil).
> Ejecución completa: `npm run test:e2e` → 135 pasan, 13 fallan, 8 omitidas por diseño (pruebas de teclado o de anchos fijos que solo corren en escritorio), 0 intermitentes, 7,2 min.
> Resultados: ✅ pasa en ambos tamaños · ❌ falla (con defecto) · ⚠️ cubierto en parte (se dice qué falta) · 🖐 revisión manual.

La especificación no tiene apartados 1.3.1, 1.3.2 ni 1.3.4 (vienen del documento original). Se usan sus equivalentes: las dos caras de la §1 con sus pantallas de la §8 (P1–P8, K1–K9) y las reglas de la §6 (6.1–6.21).

## 1. Escenarios de aceptación (§15)

| # | Escenario | Prueba | Escritorio | Celular | Defecto |
|---|---|---|---|---|---|
| 1 | Iniciar sesión con cada rol → pantalla inicial; temporal obliga a cambiarla | `e01-inicio-sesion.spec.js` | ✅ | ✅ | — |
| 2 | 5 intentos fallidos → M-AUT-02 (clave IP + usuario, D-05) | `e02-intentos-fallidos.spec.js` | ✅ | ✅ | — |
| 3 | Cliente crea cuenta, queda con sesión y vuelve a la página de origen | `e03-crear-cuenta.spec.js` | ✅ | ✅ | — |
| 4 | Catálogo filtrado por Her-Vaz resalta Her-Vaz; URL conserva filtros; recarga restaura | `e04-catalogo-filtro-sucursal.spec.js` | ✅ | ✅ | — |
| 5 | DD-1110 en El Inge, talla 30 → sugerencia Her-Vaz → "Apartar talla 30 en Her-Vaz" | `e05-detalle-sugerencia.spec.js` | ✅ | ✅ | — |
| 6 | Apartar DD-1110 T30 Her-Vaz; duplicado "Ya tenías esta solicitud"; WhatsApp cambia el estado | `e06-apartar-cliente.spec.js` | ✅ | ✅ | — |
| 7 | Vendedor confirma, anticipo < 10 % rechazado, sugerido → existencia baja y `Salida` | `e07-confirmar-anticipo.spec.js` | ✅ | ✅ | — |
| 8 | Entrega cobra solo el saldo; corte con anticipo y saldo | `e08-entrega-corte.spec.js` | ✅ | ✅ | — |
| 9 | Vencer 2 apartados bloquea; no puede apartar; admin desbloquea y puede apartar | `e09-vencimiento-bloqueo.spec.js` | ✅ | ✅ | — |
| 10 | Alta en Don David y Her-Vaz; catálogo solo con esas; desmarcar Her-Vaz da de baja con movimiento | `e10-alta-producto.spec.js` | ✅ | ✅ | D-001 verificado (regresión "E10 · D-001" sin `test.fail`) |
| 11 | Encargado: alta solo en su sucursal de trabajo; sin bloque de fotos | `e11-encargado-alta.spec.js` | ✅ | ✅ | — |
| 12 | Venta de 2 modelos: descuenta, folio consecutivo, en informes y movimientos | `e12-venta-mostrador.spec.js` | ✅ | ✅ | — |
| 13 | Dos ventas simultáneas por el último par: una se aplica, otra M-VE-02 | `e13-venta-simultanea.spec.js` | ✅ | ✅ | — |
| 14 | Traspaso Don David → Her-Vaz; El Inge no recibe; Her-Vaz recibe y suma; cancelado regresa | `e14-traspasos.spec.js` | ✅ | ✅ | — |
| 15 | Vendedor en `/panel/inventario` → 403; `POST /api/v1/productos` → 403 (+ matriz §4.1 y §4.2) | `e15-permisos.spec.js` | ✅ | ✅ | — |
| 16 | Desactivar El Inge: fuera del catálogo y de destinos; la principal no se desactiva | `e16-desactivar-sucursal.spec.js` | ✅ | ✅ | — |
| 17 | Empleado nuevo: temporal una sola vez; al entrar debe cambiarla | `e17-empleado-temporal.spec.js` | ✅ | ✅ | — |
| 18 | Reporte 30 días: CSV con acentos; PDF sin barra ni controles | `e18-reporte-csv-pdf.spec.js` | ✅ | ✅ | 🖐 abrir el CSV en Excel e imprimir en papel |
| 19 | Venta sin conexión (V-PEND-n); sincroniza una vez aunque se reenvíe; conflicto "Con conflicto" | `e19-sin-conexion.spec.js` | ✅ | ✅ | — |
| 20 | Sesión expira tras 30 min sin actividad (M-AUT-09) | `e20-sesion-expira.spec.js` (reloj del servidor adelantado por IPC) | ✅ | ✅ | — |
| 21 | Accesibilidad: 90–130 %, restablecer, se conserva, Esc cierra y devuelve el foco | `e21-accesibilidad-texto.spec.js` | ✅ | ✅ | — |
| 22 | 360/768/1280/1440 px sin desplazamiento horizontal; tablas → tarjetas; "Menú" < 1280 px | `e22-responsivo.spec.js` (+ 130 % en 360 y 1280 px) | ✅ | ✅ (375 px) | D-006 y D-007 verificados · fuera de los anchos del escenario: **D-008 (Media)**, "Menú" a 1536–1759 px (prueba `test.fail`) |
| 23 | Sin errores en la consola en ninguna pantalla | `e23-consola.spec.js` | ✅ | ✅ | D-002 verificado |

**Escenarios aprobados (regresión final del 13/12/2026): 23 de 23** en escritorio y en celular. D-002 y D-007 verificados. Queda abierto D-008 (Media): la barra pasa a "Menú" entre 1536 y ~1759 px (admin) y a 1536 px (encargado). Son anchos que el escenario 22 no incluye, pero sí la regla de la §13.4.

## 2. Funcionalidades: sitio público (§1, cara 1; §8 P1–P8)

| Pantalla / funcionalidad | Pruebas | Resultado |
|---|---|---|
| P1 Portada | visual-recorrido (anónimo), e21, e22, e23, accesibilidad-teclado | ✅ |
| P2 Catálogo: filtros, chips, URL, vacío, "Limpiar filtros", disponibilidad por sucursal activa | e04, e10, e16, e22 (columnas y panel de filtros), visual (estado vacío) | ✅ |
| P3 Detalle: sucursal, talla, sugerencia, botón "Apartar talla X en Y" | e05, e16 (sin El Inge), visual | ✅ |
| P4 Apartar (3 pasos, F4, WhatsApp) | e06, e09 (bloqueado), e16 | ✅ |
| P5 Mis apartados | e06, e09, visual (cliente) | ✅ |
| P6 Iniciar sesión (F1, `siguiente`, temporal) | e01, e02, e20 | ✅ · D-003 y D-005 verificados |
| P7 Crear cuenta (F2) | e03, accesibilidad-teclado (errores con `aria-invalid`) | ✅ · D-003 y D-005 verificados |
| P8 Cambiar contraseña (F3) | e01, e17 | ✅ · D-003, D-004 y D-005 verificados |
| Solo personal (401), Acceso denegado (403), 404 | e15, visual (anónimo, vendedor) | ✅ |

## 3. Funcionalidades: panel del personal (§1, cara 2; §8 K1–K9)

| Pantalla / funcionalidad | Pruebas | Resultado |
|---|---|---|
| K1 Informes y corte de caja; reporte, CSV y PDF | e08, e12, e18 | ✅ |
| K2 Inventario multisucursal: alta, edición, suma de SKU, baja, filtros; fotos solo admin | e10, e11, e22 (tabla → tarjetas) | ✅ · D-001 verificado · ⚠️ la subida real de fotos no se prueba de punta a punta (cubierta por las pruebas de 08 en `pruebas/`) |
| K3 Punto de venta: ticket, cobro, folio, cambio de sucursal, sin conexión | e12, e13, e19 | ✅ |
| K4 Apartados: confirmar, anticipo, entrega, vencer, extender (diálogo) | e07, e08, e09, accesibilidad-teclado | ✅ · ⚠️ "Extender plazo" y "Cancelar" solo se abren y se cierran con Esc; su efecto lo cubren las pruebas de 07 |
| K5 Traspasos: enviar, recibir, cancelar, F9 | e14, e16 | ✅ · D-006 verificado (regresión "E14 · D-006") |
| K6 Movimientos / bitácora | e07, e10, e12, e14 | ✅ |
| K7 Clientes: desbloquear | e09 | ✅ · ⚠️ "Contraseña temporal" de cliente no se prueba en el navegador (sí por API en 09) |
| K8 Empleados: alta con temporal, F11, eliminar | e15, e16, e17 | ✅ |
| K9 Sucursales: desactivar/activar, principal protegida, F10, WhatsApp | e16 | ✅ · ⚠️ "Editar WhatsApp" no se prueba en el navegador |
| Sucursal de trabajo ("Trabajando en") | e07, e11, e14 | ✅ |
| Indicador y cola de sincronización | e19 | ✅ |
| Botón de accesibilidad en los tres layouts | e21 | ✅ |
| Menú del panel por rol (§4.1) | e15 (matriz rol × pantalla, página, menú y API) | ✅ |

## 4. Reglas de negocio (§6)

| Regla | Pruebas | Resultado |
|---|---|---|
| 6.1 Anticipo sugerido 15 % y mínimo 10 % | e06 (sugerido $195), e07 ($129 rechazado, mínimo $130) | ✅ |
| 6.2 Plazo 30 días; extender una sola vez | e06/P5 (fecha límite) | ⚠️ la extensión no se prueba en el navegador |
| 6.3 Separación al registrar anticipo | e07 (3 → 2 y `Salida`) | ✅ |
| 6.4 Entrega cobra el saldo y crea la venta | e08 | ✅ |
| 6.5 Cancelación regresa pares | — | ⚠️ sin prueba e2e (pruebas de 07) |
| 6.6 Vencimiento | e09 | ✅ |
| 6.7 Bloqueo por 2 incumplimientos y desbloqueo | e09 | ✅ |
| 6.8 Solicitud duplicada | e06 | ✅ |
| 6.9 Disponibilidad pública solo con sucursales activas | e04, e16 | ✅ |
| 6.10 Sucursal de trabajo | e07, e11, e14, e15 (§4.2) | ✅ |
| 6.11 Traspasos | e14 | ✅ |
| 6.12 Stock crítico | — | ⚠️ sin prueba e2e (pruebas de 12) |
| 6.13 Más vendidos | e18 (sección del CSV) | ✅ |
| 6.14 Producto en varias sucursales | e10, e11 | ✅ |
| 6.15 Baja de producto | e10 | ✅ |
| 6.16 Sucursal inactiva | e16 | ✅ |
| 6.17 Fotos (solo admin, 4 ranuras) | e11 | ⚠️ permisos y ranuras sí; la subida y la reducción de imagen no |
| 6.18 Folios consecutivos | e06, e12, e14 | ✅ |
| 6.19 Contraseñas (mínimo, temporal de 8, obliga cambio) | e01, e03, e17 | ✅ |
| 6.20 Sesión 30 min y renovación | e20 | ✅ |
| 6.21 Bitácora | e07, e10, e12, e14 | ✅ |

## 5. Transversales

| Revisión | Prueba | Resultado |
|---|---|---|
| Recorrido visual: cada pantalla de cada rol en los dos tamaños | `visual-recorrido.spec.js` → `docs/qa/capturas/<rol>/` (70 capturas: 34 pantallas × 2 tamaños, más menú del panel y filtros del catálogo abiertos en celular) | ✅ (D-002 y D-007 verificados: a 1280 px se ven los 9 enlaces del admin) |
| Estados de §13.4: cargando, vacío y error (API 500 forzada) | `visual-recorrido.spec.js` → `docs/qa/capturas/estados/` | ✅ |
| Campos con etiqueta, botones con nombre, `lang`, contraste AA calculado | `accesibilidad-teclado.spec.js` (5 roles, 2 tamaños) | ✅ |
| "Saltar al contenido" primero, visible y funcional | `accesibilidad-teclado.spec.js` | ✅ (D-003 verificado) |
| Foco visible con Tab | `accesibilidad-teclado.spec.js` (P2, P6, K2, K3) | ✅ |
| Esc cierra modales y devuelve el foco (K2, K4, K9, menú del panel) | `accesibilidad-teclado.spec.js` | ✅ |
| Errores de formulario: `aria-invalid`, `aria-describedby`, foco al primero | `accesibilidad-teclado.spec.js` | ✅ |
| Sitio público fuera del alcance del SW | `e19-sin-conexion.spec.js` | ✅ |
| axe-core / Lighthouse | — | No ejecutado: requiere aprobación del orquestador (agente 14, "si el orquestador lo aprueba"). |

## 6. Revisión manual pendiente (no automatizable)

- 🖐 Abrir `docs/qa/capturas/e18/reporte-30-dias-escritorio.csv` en Excel (Windows, es-MX) y comprobar acentos y columnas. Automatizado: BOM UTF-8, comillas, encabezados y "MÁS VENDIDOS" sin doble codificación.
- 🖐 Imprimir K1 en papel / "Guardar como PDF" del navegador. Automatizado: con `media: print` no se ven barra, filtros ni botones; PDF generado en `docs/qa/capturas/e18/reporte-30-dias.pdf`.
- 🖐 Lector de pantalla (NVDA/TalkBack) en P4, K3 y K4.
- 🖐 Contraste del borde de campos (O-1 de 03, D-22): queda pendiente del equipo; la revisión automática solo mide texto.
