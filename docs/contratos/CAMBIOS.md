# Historial de cambios de los contratos — Zapatería Don David

> Dueño: agente 01 Orquestador. Cada cambio a un contrato publicado (`docs/contratos/**`, `/js/dominio/`, `src/app.js` y lo que consumen otros agentes) se anota aquí con su decisión.
> Formato: el más reciente arriba.

| Fecha | Contrato / archivo | Cambio | Decisión | Autor | Compatible | Efecto en otros agentes |
|---|---|---|---|---|---|---|
| 13/12/2026 | `src/app.js` (vistas EJS) · `docs/contratos/README.md` §3 | `app.set('views', …)` pasa de texto a **arreglo** con la misma carpeta (`src/presentacion/vistas`). Ahora `include('componentes/x', …)` funciona desde cualquier profundidad. **Desviación de P-2:** la propuesta decía `app.set('view options', { views: [...] })`, pero ni Express 4.22 ni EJS 7.0 leen `view options` (comprobado: el include falla). El arreglo en `views` logra el mismo efecto y EJS lo recibe de Express. | D-23 (P-2) | 02 | Sí: las rutas relativas (`../componentes/x`) se resuelven primero y siguen funcionando; `res.render('paginas/…')` no cambia. Prueba: `pruebas/api/arquitectura/app.test.js` | 04–13 pueden usar `include('componentes/x')` sin `../`. Quien lea `app.get('views')` recibe un arreglo, no texto. `componentes.md` (03) puede actualizar su nota de "Ruta relativa a la vista que incluye". |
