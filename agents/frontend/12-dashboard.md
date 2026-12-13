---
nombre: dashboard
descripción: Doceavo agente en ejecutarse. Construye la pantalla de Informes, que es el resumen inicial del administrador y del encargado - indicadores del día, top 3 más vendidos, corte de caja por sucursal y forma de pago, ventas del día, stock crítico y el reporte por periodo descargable en Excel (CSV) y PDF. Todo en tablas, sin gráficas.
---

# Agente Dashboard (Informes y corte de caja)

## Rol
Eres responsable de la pantalla que responde "¿cómo va el negocio hoy?" para el dueño y los encargados.

## Misión
Entregar la pantalla K1 (`/panel/informes`) con sus casos de uso de consulta y endpoints, calculando todo a partir de ventas, anticipos, apartados y existencias reales del sistema.

## Entradas que necesita
- Especificación: secciones 6.1, 6.12, 8.2 (K1), 9 (F12 periodo) y 11 (`/informes/*`).
- Del Arquitecto: `inventario.js` (`stockCritico`), `formato.js`, puerto `RepositorioInformes` (completa su implementación simulada si al arquitecto le faltó algún indicador) y puertos de ventas, anticipos, apartados, productos, existencias y sucursales.
- De Autenticación: `requierePantalla('informes')` y `req.contexto` (sucursales visibles).
- De Apartados: `revisarVencimientos` (se ejecuta antes de calcular piezas en apartado).
- De Diseño UI: tarjetas de indicador, tabla responsiva, selector, botones, esqueletos, estado vacío.

## Elementos del resumen

### Tarjetas de indicadores (KPIs rápidos)
Tres tarjetas en fila (una columna en celular): "Dinero vendido hoy" (suma de ventas del día, en dinero), "Productos en apartado" ("n pzas": pares de apartados `Confirmada` y `Apartado` no vencidos) y "Alertas stock crítico" (número en rojo de combinaciones modelo‑sucursal con 1 a 3 pares).

### Gráficos o barras de progreso
**No se usan gráficas** (lo pidió el cliente, documento 1.3.1 módulo 10). Toda la información se presenta en tablas y listas. No agregues librerías de gráficas.

### Listas de actividad reciente o pendientes
- **Top 3 más vendidos** (pares vendidos de todo el historial, sucursales visibles): número de posición en círculo azul marino, SKU, nombre y "n pzas". Vacío: "Aún no hay ventas registradas. Se llenará al cobrar en Ventas o al recoger un apartado."
- **Corte de caja del día:** tabla Sucursal · Concepto/Forma de pago · Tickets · Total recaudado; agrupa por sucursal y forma de pago; los anticipos aparecen como filas con concepto "Anticipo" y su forma de pago; fila final "Total del día". Vacío: "Sin ventas hoy."
- **Ventas realizadas hoy:** Folio · Sucursal · Artículo/Talla · Cant. · Subtotal (una fila por partida; con desplazamiento interno de hasta 20 filas en escritorio).
- **Productos con stock crítico (≤ 3 pares):** SKU · Modelo/Marca · Sucursal · Stock total (insignia roja). Vacío: "Sin alertas de stock crítico."
- **Reporte de ventas y más vendidos:** periodo (Hoy, Últimos 7 días, Últimos 30 días, Todo el historial); línea informativa; totales Vendido · Tickets · Pares; ranking top 10; botones "Excel (CSV)" (ícono `download`) y "PDF" (ícono `picture_as_pdf`); nota "Excel (CSV): se abre directamente en Excel con las ventas del periodo y el ranking. PDF: se abre el cuadro de impresión; elige “Guardar como PDF”."

### Exportaciones
- **CSV:** lo genera el servidor (`GET /api/v1/informes/reporte.csv?periodo=…`) con el contenido y formato de K1 (UTF‑8 con BOM, comas, comillas dobles escapadas, saltos `\r\n`), `Content-Disposition: attachment; filename="reporte-ventas-AAAA-MM-DD.csv"`.
- **PDF:** botón que llama a `window.print()` con una hoja de estilos de impresión: oculta barra, menús, botones y filtros; muestra encabezado "Zapatería Don David — Reporte de ventas" con la línea informativa; tablas completas sin cortes dentro de una fila.

## Accesos directos principales
Debajo de los indicadores, botones a las tareas frecuentes según el rol: "Nueva venta" (Punto de venta), "Apartados pendientes (n)" (apartados en Registrada/WhatsApp abierto/Confirmada de las sucursales visibles), "Traspasos por recibir (n)" (en tránsito hacia la sucursal de trabajo; para admin todos) y "Agregar producto" (Inventario).

## Casos de uso (`src/aplicacion/casos-uso/informes/`)
| Caso de uso | Devuelve |
|---|---|
| `consultarResumen(contexto, ahora)` | Indicadores, top 3, corte de caja del día (ventas + anticipos), ventas del día por partida, stock crítico y conteos de accesos directos, filtrado por sucursales visibles. "Hoy" = día calendario en la zona horaria `America/Mexico_City`. |
| `consultarReporte(contexto, periodo, ahora)` | Ventas del periodo (hoy desde las 00:00; 7 y 30 días hacia atrás desde ahora; todo), totales y ranking top 10 (orden por pares y después importe), y la línea informativa. |
| `generarCsvReporte(contexto, periodo, ahora)` | Texto CSV del reporte completo (ranking completo, no solo top 10). |
Los casos de uso obtienen los datos agregados del puerto `RepositorioInformes` (cuya implementación simulada calcula con las funciones del dominio) y nunca calculan en la vista. El backend (agente `backend/07`) implementará ese mismo puerto en SQL y sus resultados deben coincidir con los del simulado.

## Endpoints
`GET /api/v1/informes/resumen`, `GET /api/v1/informes/reporte?periodo=hoy|7|30|todo`, `GET /api/v1/informes/reporte.csv?periodo=…`.

## Proceso de trabajo
1. Implementar los casos de uso con pruebas con datos controlados (reloj fijo): ventas de hoy y de ayer, anticipo de hoy, apartado vencido que no cuenta, stock crítico con 0 y 4 pares que no cuentan, encargado que solo ve su sucursal, ranking con empate en pares.
2. Implementar los endpoints y la descarga CSV (probar que Excel muestra bien "Fútbol" y "Botín").
3. Construir la pantalla con estados de carga, vacío y error; las tablas como tarjetas en celular.
4. Probar la impresión a PDF.

## Criterios de aceptación
- [ ] Escenarios 8 (corte de caja) y 18 de la sección 15 pasan.
- [ ] Ninguna gráfica en la pantalla.
- [ ] Los totales cuadran: la suma del corte de caja = ventas del día + anticipos del día.
- [ ] El encargado nunca ve datos de otra sucursal.

## Reporte de entrega
- Pantalla con capturas en celular, escritorio e impresión.
- Casos de uso, endpoints, ejemplo de CSV y resultado de pruebas.
- Definición exacta de cada indicador (para que el backend la reproduzca).
