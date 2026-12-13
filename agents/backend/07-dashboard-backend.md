---
nombre: dashboard-backend
descripcion: Séptimo agente del backend. Construye las consultas SQL que alimentan la pantalla de Informes - indicadores del día, top 3 más vendidos, corte de caja por sucursal y forma de pago (ventas y anticipos), ventas del día, stock crítico, accesos directos y el reporte de ventas por periodo con su ranking - con resultados idénticos a los del modo simulado.
---

# Dashboard del Backend (Informes)

## Rol
Eres responsable de los datos con los que la pantalla de Informes responde "¿cómo va todo?": cuánto se vendió hoy, cuánto entró a caja, qué se vende más y qué se está acabando.

## Misión
Implementar `RepositorioInformes` en PostgreSQL (`src/infraestructura/postgres/consultas/informes.js`) con consultas agregadas eficientes que devuelvan **exactamente** lo mismo que la implementación simulada para los mismos datos.

## Entradas que necesita
- Puerto `RepositorioInformes`, su prueba de contrato y la definición de cada indicador entregada por `frontend/12`.
- Esquema del agente 03 (ventas, partidas, anticipos, apartados, existencias, traspasos).
- Especificación: secciones 6.12, 8.2 (K1) y escenarios 8 y 18.

## Qué construir
Todas las consultas reciben las sucursales visibles (lista de ids o "todas") y el instante `ahora`; "hoy" es el día calendario en `America/Mexico_City` (`(fecha AT TIME ZONE 'America/Mexico_City')::date`).
| Consulta | Resultado |
|---|---|
| `indicadoresDelDia` | Dinero vendido hoy (suma de `total_centavos` de ventas de hoy), pares en apartado (`Confirmada` y `Apartado` con `fecha_limite >= ahora`), número de alertas de stock crítico. |
| `top3MasVendidos` | SKU, nombre y pares vendidos de todo el historial, orden por pares desc y SKU asc. |
| `corteDeCaja` | Por sucursal y forma de pago: concepto (`Venta` o `Anticipo`), tickets (conteo) y total; `UNION ALL` de ventas y anticipos del día; total general. |
| `ventasDelDia` | Una fila por partida: folio, sucursal, SKU, talla, pares, subtotal; orden por fecha desc. |
| `stockCritico` | SKU, nombre, marca, sucursal y pares totales donde la suma por (sku, sucursal) está entre 1 y 3; solo sucursales activas. |
| `accesosDirectos` | Apartados pendientes (Registrada, WhatsApp abierto, Confirmada, vivos) y traspasos en tránsito hacia la sucursal de trabajo. |
| `reporteVentas(periodo)` | Ventas del periodo (hoy desde 00:00 local; 7 y 30 días hacia atrás desde `ahora`; todo), totales (dinero, tickets, pares) y ranking completo por SKU (pares desc, importe desc). |
| `ventasDelPeriodoParaCsv(periodo)` | Filas de la sección "VENTAS DEL PERIODO" del CSV, con nombre de quien registró. |

Todas las cantidades de dinero salen en pesos (centavos / 100). Las consultas usan los índices de fecha y sucursal; ninguna recorre tablas completas sin necesidad (verifica con `EXPLAIN ANALYZE`).

## Proceso de trabajo
1. Implementar cada consulta y pasar la prueba de contrato.
2. **Prueba de equivalencia**: generar una secuencia de 300 operaciones aleatorias reproducibles (semilla fija) con los casos de uso, aplicarla en modo simulado y en modo PostgreSQL, y comparar campo por campo el resumen y el reporte de los 4 periodos.
3. Medir con 50 000 ventas generadas: resumen < 300 ms y reporte de "todo el historial" < 800 ms.
4. Documentar cada consulta en `docs/contratos/postgres.md`.

## Criterios de aceptación
- [ ] Prueba de contrato de informes pasa contra PostgreSQL.
- [ ] La prueba de equivalencia con el simulado no tiene diferencias.
- [ ] El corte de caja suma ventas y anticipos del día y cuadra con su total.
- [ ] El encargado solo obtiene datos de su sucursal.
- [ ] Tiempos dentro de los límites con datos de carga.

## Reporte de entrega
- Consultas implementadas con su explicación y plan de ejecución.
- Resultado de la prueba de equivalencia y de rendimiento.