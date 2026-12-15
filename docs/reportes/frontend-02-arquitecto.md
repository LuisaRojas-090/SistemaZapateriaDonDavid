# Reporte — Agente 02 Arquitecto (frontend)

**Fecha:** 13/12/2026 · **Rama:** `frontend-celeste` (sin commits: todo queda como cambios locales para revisión) · **Estado:** terminado. Hay 9 mensajes nuevos y 3 archivos fuera de mi territorio que el orquestador debe aprobar (§7).

**Fuentes:** `docs/especificacion-funcional.md` §2–7, 9, 10 y 11 · `docs/datos-semilla.json` · `docs/plan.md` (F13, F14, D-01…D-14, territorios §5).

## Criterios de aceptación

| Criterio | Resultado | Evidencia |
|---|---|---|
| `npm run dev` arranca sin errores y `npm test` pasa | ✅ | `npm test`: **124 pruebas, 124 pasan, 0 fallan** (~6 s). `npm run dev` → `GET /api/v1/salud` = `{"estado":"ok","baseDatos":"ok","version":"0.1.0"}`, `GET /` = 200 |
| Las capas están separadas (`dominio` no importa nada) | ✅ | `pruebas/unitarias/dominio/capas.test.js` revisa los `import` de todo `src/` |
| Hay datos simulados para las 11 entidades y `npm run datos:reiniciar` restaura la semilla | ✅ | Probado a mano y en `pruebas/unitarias/infraestructura/simulado.test.js` |
| Cada regla de la §6 tiene al menos una prueba unitaria | ✅ | Tabla en §2.3 |
| Cada formulario F1–F12 (y F13, F14) tiene su archivo de reglas con los textos de la tabla | ✅ | `src/dominio/reglas-campos/` + `reglas-campos.test.js` |
| Las pruebas de contrato pasan con el simulado | ✅ | `pruebas/contratos/simulado.test.js`: 33 de 33 |
| `docs/contratos/` explica cómo conectar PostgreSQL cambiando solo `MODO_DATOS` | ✅ | `docs/contratos/README.md` §5 |

## 1. Estructura de carpetas generada

```
package.json  .env.example  .gitignore            (npm: dev, start, test, test:e2e, datos:reiniciar)
src/
  servidor.js                     arranque, tareas, apagado ordenado (SIGINT/SIGTERM)
  app.js                          Helmet + CSP, JSON/formularios, estáticos, EJS, sesión (04), rutas, errores
  configuracion/  entorno.js  contenedor.js        ← PUNTO ÚNICO de datos (MODO_DATOS)
  dominio/                        puro, también se sirve en /js/dominio/
    mensajes.js  errores.js  permisos.js  index.js
    entidades/      11 entidades + _comun.js
    reglas-negocio/ configuracion, formato, fechas, apartados, clientes, inventario, ventas,
                    traspasos, catalogo, informes, folios, contrasenas, sesion
    reglas-campos/  motor.js + F1…F14
  aplicacion/
    puertos/        14 repositorios + almacen-fotos + unidad-de-trabajo + index (typedefs, faltantes())
    comun/          unidad-de-trabajo, folios, bitacora, contexto, reloj
    casos-uso/_ejemplo/  LEEME.md + ajustar-existencia.js   (plantilla; ver §7)
  infraestructura/simulado/
    almacen.js  cargar.js  semilla.js  unidad-de-trabajo.js  almacen-fotos.js  index.js  reiniciar.js
    repositorios/   14 repositorios + _util.js
  presentacion/
    rutas/index.js                cargador de módulos (rutas.js, api.js) y de tareas (tareas.js)
    middlewares/errores.js        404 y manejador de errores (JSON en /api, vista en páginas)
    modulos/  vistas/  publico/   vacías, para los demás agentes
pruebas/
  unitarias/dominio/          13 archivos (dominio puro)
  unitarias/comun/            servicios comunes y plantilla de caso de uso          (ver §7)
  unitarias/infraestructura/  persistencia del simulado y reinicio                  (ver §7)
  contratos/                  ejecutar-contrato.js + 13 suites + simulado.test.js
  api/arquitectura/           ensamble de Express con supertest                    (ver §7)
docs/contratos/  README.md  api.md  openapi.yaml  puertos.md
```

130 archivos de código y pruebas. Archivos que el proyecto crea y git ignora: `datos/simulado.json`, `almacen/fotos/`, `.env`.

## 2. Entidades, reglas y puertos publicados

### 2.1 Entidades (`src/dominio/entidades/`)

Sucursal, Usuario, Cliente, Producto, Existencia, Venta, Anticipo, Apartado, Traspaso, Movimiento y OperacionSincronizada. Cada una tiene su función `normalizar*`, que deja los campos de la §5 en `camelCase` y congela el objeto, y sus constantes: `ROLES`, `FORMAS_PAGO`, `ESTADOS_APARTADO`, `ESTADOS_VIVOS`, colores de estado (§7), `TIPOS_MOVIMIENTO`, `MOTIVOS`, `RANURAS_FOTO`, etc.

**Convenciones:**
- Ids enteros para sucursal, usuario, anticipo y movimiento.
- El dinero va en pesos con 2 decimales.
- Las fechas van en ISO UTC y se muestran en hora de `America/Mexico_City`.

### 2.2 Permisos, mensajes y errores

- `permisos.js`:
  - `PANTALLAS` (clave, título, ruta, icono, roles, alcance) y `ACCIONES`, que forman la matriz §4.
  - `puede` / `exigir` / `exigirPantalla`.
  - `pantallaInicial` y `rutaSiguienteSegura` (evita redirecciones abiertas).
  - `sucursalesVisibles` y `opcionesTrabajandoEn` (6.10).
- `mensajes.js`: todos los textos de la §10 con marcadores `{x}`, más `EXITOS`.
- `errores.js`: los 8 tipos de la §11 con su código HTTP (`ErrorValidacion`, `ErrorConflicto`, etc.).

### 2.3 Reglas de negocio 6.1–6.21 y su prueba

| Regla | Archivo del dominio | Prueba |
|---|---|---|
| 6.1–6.6 y 6.8 (anticipo, plazo, extensión, estados, acciones, vencimiento, duplicados, WhatsApp) | `apartados.js` | `apartados.test.js` |
| 6.7 bloqueo por incumplimientos | `clientes.js` | `clientes.test.js` |
| 6.9, 6.12, 6.14–6.17 (disponibilidad, stock crítico, alta y suma, baja, sucursal activa, fotos) | `inventario.js` | `inventario.test.js` |
| 6.10 sucursal de trabajo | `permisos.js`, `aplicacion/comun/contexto.js` | `permisos.test.js`, `servicios-comunes.test.js` |
| 6.11 ventas atómicas / traspasos | `ventas.js`, `traspasos.js` | `ventas-traspasos.test.js` + contrato `existencias` (descuento simultáneo del último par) |
| 6.13 más vendidos | `catalogo.js`, `informes.js` | `catalogo-informes.test.js` |
| 6.18 folios | `folios.js`, `aplicacion/comun/folios.js` | `folios-contrasenas-sesion.test.js`, `servicios-comunes.test.js`, contrato `folios` |
| 6.19 contraseñas temporales · 6.20 sesión | `contrasenas.js`, `sesion.js` | `folios-contrasenas-sesion.test.js` |
| 6.21 bitácora | `aplicacion/comun/bitacora.js` | `servicios-comunes.test.js`, contrato `movimientos` |

### 2.4 Reglas de campos F1–F14 (`src/dominio/reglas-campos/`)

- `motor.js` valida cada campo en este orden: transformar → obligatorio → tipo → longitud/rango → formato/opciones. Devuelve **todos** los errores a la vez.
- `atributosHtml()` / `atributosHtmlTexto()` pintan `required`, `min`, `maxlength`, `pattern`, `inputmode` y `autocomplete` a partir de la misma regla.
- `leerFiltros` limpia los filtros de la URL.

| Formulario | Archivo |
|---|---|
| F1 iniciar sesión | `iniciar-sesion.js` |
| F2 crear cuenta | `crear-cuenta.js` |
| F3 cambiar contraseña | `cambiar-contrasena.js` |
| F4 apartar | `apartar.js` |
| F5 producto + matriz | `producto.js` |
| F6 filtros del catálogo | `filtros-catalogo.js` |
| F7 anticipo | `anticipo.js` |
| F8 entrega | `entrega.js` |
| F9 traspaso | `traspaso.js` |
| F10 sucursal y WhatsApp | `sucursal.js` |
| F11 empleado | `empleado.js` |
| F12 filtros del panel y F14 filtros de K2, K4, K5 y K7 | `filtros-panel.js` |
| F13 punto de venta | `punto-de-venta.js` |

### 2.5 Puertos (`src/aplicacion/puertos/`, detalle en `docs/contratos/puertos.md`)

- **Repositorios (14):** sucursales, usuarios, clientes, productos, existencias, ventas, anticipos, apartados, traspasos, movimientos, operaciones, folios, informes y sesiones.
- **Otros puertos:** `unidadDeTrabajo`, `almacenFotos` y `reloj`.
- `faltantes(infra)` compara cada implementación con `METODOS_POR_REPOSITORIO`. El servidor no arranca si falta un método.

## 3. Servicios comunes y plantilla de caso de uso

| Servicio (`src/aplicacion/comun/`) | Qué hace |
|---|---|
| `ejecutar(contenedor, trabajo)` | Unidad de trabajo: todo o nada, también en el simulado. Revierte existencias, folios y movimientos. |
| `ejecutarIdempotente(contenedor, { idOperacion, tipo, usuarioId }, trabajo)` | Aplica la operación una sola vez (§12). Guarda el resultado como "aplicada" o "rechazada" y lo devuelve igual si el id se repite. |
| `siguienteFolio(repos, 'V'\|'AP'\|'T')` | `V-000001`, sin huecos si la unidad falla (6.18) |
| `registrarMovimiento(s)(repos, usuario, datos)` | Agrega quién hizo el movimiento, su rol, su sucursal base ("Todas" para el admin) y la fecha (6.21) |
| `armarContexto` / `crearContexto` | Arma `req.contexto`: sucursal de trabajo, sucursales visibles, pantallas y pantalla inicial |
| `reloj` (`fijarAhora`, `avanzarDias`, `restablecerReloj`) | Hora inyectable, para probar vencimientos |

**Plantilla:** `src/aplicacion/casos-uso/_ejemplo/` (`LEEME.md` + `ajustar-existencia.js`). Sigue estos pasos: permiso → validación con reglas F → `ejecutar` → regla del dominio → bitácora → resultado serializable. Está probada en `servicios-comunes.test.js`: permiso negado, validación, conflicto sin dejar movimiento y caso feliz.

**Contratos de integración publicados en `docs/contratos/README.md`:**
- Forma de los módulos `rutas.js`, `api.js` y `tareas.js` (con `orden` opcional).
- Middleware de sesión de 04: `crearMiddlewareSesion({ entorno, contenedor })`, con la forma de `req.session.usuario` y de `req.contexto`.
- Vistas de error de 05 y sus variables locales.
- CSP y rutas de estáticos.

## 4. Contrato de la API

- `docs/contratos/api.md` (para leer) y `docs/contratos/openapi.yaml` (OpenAPI 3.0.3, para máquinas): **48 operaciones** de la §11 y 24 esquemas. El YAML se generó y se validó con un parser: 48 operaciones y todas las `$ref` existen.
- Por área:
  - Sesión y cuentas: 6
  - Catálogo: 3
  - Inventario y fotos: 6
  - Administración: 10
  - Punto de venta: 3
  - Apartados: 10
  - Traspasos y movimientos: 5
  - Informes: 3
  - Sincronización y salud: 2
- **Formato de error:** `{ "error": { "tipo", "mensaje", "campos" } }`. Cada tipo tiene su código HTTP:

  | Tipo | HTTP |
  |---|---|
  | `validacion` | 400 |
  | `no_autenticado` / `sesion_expirada` | 401 |
  | `sin_permiso` | 403 |
  | `no_encontrado` | 404 |
  | `conflicto` | 409 |
  | `demasiadas_peticiones` | 429 |
  | `interno` | 500 (sin detalles técnicos) |

- Ya funciona: `GET /api/v1/salud`, los 404 en JSON o en HTML según la ruta, y el mapeo de errores (probado en `pruebas/api/arquitectura/app.test.js`).
- El resto lo implementan los módulos 04–13 con los casos de uso.

## 5. Datos simulados y pruebas

```bash
cp .env.example .env            # llena SECRETO_SESION y CONTRASENA_SEMILLA
npm run datos:reiniciar         # regenera datos/simulado.json desde docs/datos-semilla.json (se niega en producción;
                                # detén el servidor antes o reinícialo después)
npm test                        # node --test "pruebas/unitarias/**/*.test.js" "pruebas/contratos/*.test.js" "pruebas/api/**/*.test.js"
node --test "pruebas/contratos/*.test.js"   # solo contratos (33; postgres se omite sin DATABASE_URL_PRUEBAS)
npm run test:e2e                # Playwright (cuando 15 agregue escenarios)
```

- El archivo se crea solo en el primer arranque si no existe.
- Las cuentas `admin`, `encargado` y `vendedor` usan `CONTRASENA_SEMILLA` como contraseña **temporal**: piden cambiarla al entrar (6.19).
- Las pruebas no tocan `datos/`: trabajan en memoria con bcrypt de costo 4.

## 6. Decisiones tomadas (para `docs/decisiones.md`, si el orquestador las aprueba)

1. **WhatsApp:** el mensaje dice "1 par" / "n pares" en lugar del literal "par(es)" de la §6.8.
2. **Sucursal inactiva en la URL:** una sucursal inactiva en `?suc=` del catálogo se ignora y no causa error.
3. **CSP:** `style-src` incluye `'unsafe-inline'` para atributos `style` en EJS. `script-src` es solo `'self'`, sin scripts en línea.
4. **Fechas en filtros:** `desde` es inclusivo y `hasta` exclusivo en todos los filtros por fecha.
5. **Dinero:** en pesos en la API y las entidades. PostgreSQL convierte a centavos dentro del repositorio.
6. **Contraseña semilla:** sin `CONTRASENA_SEMILLA` no se crean los datos y el error lo explica. En desarrollo, si falta `SECRETO_SESION`, se genera uno aleatorio por arranque y se avisa en consola.

## 7. Pendientes que debe aprobar el orquestador

**Mensajes nuevos.** Están en `mensajes.js`; la §10 no los tenía:

| Código | Para qué |
|---|---|
| M-GEN-07 | Rango numérico |
| M-GEN-08 | Opción no válida |
| M-GEN-09 | No encontrado |
| M-AUT-11 | La nueva contraseña debe ser distinta |
| M-AUT-12 | Inicia sesión para continuar |
| M-AP-09 | Anticipo mayor que el total |
| M-PR-10 | Formato de SKU |
| M-PR-11 | El SKU ya existe |
| M-TR-06 | El traspaso ya no está en tránsito |

El WhatsApp de sucursal reutiliza M-AUT-05.

**Archivos fuera de mi territorio** (plan §5). Propongo agregarlos con ➕:
- `src/aplicacion/casos-uso/_ejemplo/**`: plantilla que pide mi encargo.
- `pruebas/unitarias/comun/**` y `pruebas/unitarias/infraestructura/**`: prueban mis servicios comunes y el simulado.
- `pruebas/api/arquitectura/**`: prueba de `app.js` y del cargador.

Si no se aprueban, los muevo a `pruebas/contratos/`.

**Otros pendientes:**
- **`.env` local:** creé uno (git lo ignora) con un `SECRETO_SESION` aleatorio y una `CONTRASENA_SEMILLA` de desarrollo (su valor no se anota aquí, D-19). Cada integrante crea su `.env` desde `.env.example`.
- **Para 04:** crear `src/presentacion/middlewares/sesion.js` con el contrato de `docs/contratos/README.md` §7. Mientras no exista, la app funciona sin sesión.
- **Para 05:** las vistas `vistas/paginas/errores/{404,403,solo-personal,500,error}.ejs`. Mientras no existan, se muestra una página mínima.
- **Para el backend:** `src/infraestructura/postgres/index.js` y `pruebas/contratos/postgres.test.js` según `README.md` §5. Las dependencias `pg` y `connect-pg-simple` se piden por D-14.

## Corrección (13/12/2026)

Encargo del orquestador: D-23 (P-2 de 03) y `docs/plan.md` §9, fase 3 ("Antes de 04").

**Qué se pidió:** agregar en `src/app.js` `app.set('view options', { views: [<ruta de vistas>] })` para que `include('componentes/x', …)` funcione desde cualquier profundidad, y anotarlo en `docs/contratos/CAMBIOS.md`.

**Qué hice y por qué cambia la forma:**
- Comprobé que `view options` **no funciona** con las versiones instaladas: ni Express 4.22.3 ni EJS 7.0.2 leen esa opción. Con ella, el include desde una vista anidada falla con "Could not find the include file".
- EJS sí recibe `settings.views` de Express y busca en esas carpetas **solo si es un arreglo**. Por eso cambié `app.set('views', path)` por `app.set('views', [path])`, con la misma carpeta. El efecto es el que pedía P-2.
- Express 4 acepta `views` como arreglo para `res.render`. Nada del proyecto lee `app.get('views')` como texto.

**Archivos (todos de mi territorio, salvo `CAMBIOS.md`):**

| Archivo | Cambio |
|---|---|
| `src/app.js` | `views` como arreglo, con un comentario que explica por qué no se usa `view options` |
| `pruebas/api/arquitectura/app.test.js` | Prueba nueva: una vista en una carpeta temporal anidada hace `include('componentes/icono')` y obtiene el ícono real; también verifica que `app.get('views')` es el arreglo |
| `docs/contratos/README.md` §3 | Regla de includes para 04–13 |
| `docs/contratos/CAMBIOS.md` | Archivo creado con la primera entrada. Es de 01 (plan §5); lo edité porque el encargo de D-23 y del plan §9 me lo pide. 01 puede reformatearlo |
| `docs/reportes/frontend-02-arquitecto.md` | Esta sección. Además, quité de §7 el valor de `CONTRASENA_SEMILLA` (O-1 de la fase 1, D-19) |

**Verificación:**
- `npm test`: 125/125 (124 anteriores + 1 nueva).
- En desarrollo, `/dev/componentes` (incluye componentes con rutas relativas) responde 200, `/` responde 200 y una ruta inexistente responde 404.

**Para el orquestador:**
- D-23 dice `view options`. Conviene corregir el texto a "`views` como arreglo" o remitir a `CAMBIOS.md`.
- La nota de `componentes.md` ("Ruta relativa a la vista que incluye… ver P-2") es de 03. Ahora puede decir que `include('componentes/x')` funciona desde cualquier profundidad.

## Correcciones

### D-002 (QA) · encargo C-0 de D-43 — 13/12/2026

**Defecto:** en el panel controlado por el Service Worker no cargaban Montserrat ni Material Symbols. Los íconos se veían como texto y cada página dejaba 2 errores `net::ERR_FAILED` en la consola, por lo que fallaba el escenario 23. Mi parte de la causa estaba en la CSP de `src/app.js`: `connect-src 'self'` impedía que el worker hiciera `fetch()` a Google Fonts.

**Qué hice:**

| Archivo | Cambio |
|---|---|
| `src/app.js` | En `directivasCsp`, `connectSrc` pasa a `["'self'", 'https://fonts.googleapis.com', 'https://fonts.gstatic.com']`, con un comentario que remite a D-43. No cambia ninguna otra directiva. |
| `pruebas/api/arquitectura/app.test.js` | Prueba nueva: lee la CSP de `/sw.js` y comprueba que `connect-src` incluye `'self'` y los dos orígenes. También comprueba que esos orígenes son exactamente los que ya tenían `style-src` y `font-src`, para que no se abra ningún origen nuevo por accidente. |
| `docs/contratos/CAMBIOS.md` | Entrada del cambio (lo pide D-43) |
| `docs/qa/defectos/D-002.md` | Solo la línea `Estado`: mi parte queda como **Corregido** y la de 13 sigue Abierta |

**Verificación:**
- `npm test`: **412/412** (411 anteriores + 1 nueva).
- Ejecución aislada en Chrome, **sin** la caché de fuentes del arnés de QA. Con admin, entré a `/panel/informes` y luego a `/panel/apartados` y `/panel/traspasos`, ya controladas por el SW. Resultado: cargan Montserrat y Material Symbols Rounded, sin errores de consola y sin peticiones fallidas.
- `npx playwright test e23 visual-recorrido -g admin --project=escritorio`: 2/2 (antes fallaban por D-002).

**Lo que queda fuera de mi territorio:** C-1 y C-2 de 13 en `sw.js`. Son el segundo intento en `cachePrimero` cuando falla el `fetch` a otro origen, y la prueba de fuentes en `navegador-sin-conexion.mjs`. Por eso D-002 sigue **Abierto** en su conjunto. Además, QA (14) debe verificar con la suite completa en los dos tamaños y con los tres roles del panel.

### `npm test` falla en Node.js 22 o superior — 14/12/2026

**Defecto:** desde Node.js 22, `node --test` ya no acepta carpetas como argumento, solo archivos o patrones glob. El script `test` (`node --test pruebas/unitarias pruebas/contratos pruebas/api`) trataba cada carpeta como un módulo y fallaba con `Cannot find module ...\pruebas\api`. Lo mismo pasaba con `pruebas\contratos` y `pruebas\unitarias`. El fallo se reprodujo con Node v24.18.0.

**Qué hice:**

| Archivo | Cambio |
|---|---|
| `package.json` | `test` pasa a `node --test "pruebas/unitarias/**/*.test.js" "pruebas/contratos/*.test.js" "pruebas/api/**/*.test.js"` |
| `docs/reportes/frontend-02-arquitecto.md` | Sección 5: comandos actualizados a la forma con patrones |

- Los patrones van **entre comillas dobles**. Así ni `sh` (Linux) ni `cmd.exe` los expanden, y el glob lo resuelve Node. `npm` usa `cmd.exe` en Windows aunque se llame desde PowerShell.
- Solo toman `*.test.js`. Así quedan fuera los auxiliares:
  - `_app.js` y `_infra.js`;
  - `pruebas/contratos/ejecutar-contrato.js`;
  - `pruebas/contratos/suites/*.js`, que carga cada `*.test.js` del contrato y que no son pruebas por sí solos;
  - `pruebas/api/sincronizacion/navegador-sin-conexion.mjs`.
- En contratos el patrón es `pruebas/contratos/*.test.js` (sin `**`), porque las pruebas solo están en ese nivel: `simulado.test.js` y `postgres.test.js`.
- `test:contratos:postgres` y `test:infra:postgres` ya apuntaban a un archivo concreto (no a carpetas), así que no se cambiaron. Ejecuté `npm run test:contratos:postgres` y corre: 33 pruebas, 28 pasan y 5 fallan con `No implementado: repos.informes.* (backend/07)` y `repos.operaciones.* (backend/08)`. Esos fallos son trabajo pendiente del backend y no vienen de este cambio.

**Verificación:** `npm test` con Node v24.18.0 da **415 pruebas: 414 pasan, 0 fallan, 1 omitida**. La omitida es el contrato de PostgreSQL, que `npm test` salta a propósito.

**Pendiente para el orquestador:** `node --test` acepta patrones glob desde Node 21. `engines` sigue en `>=20` como pide el encargo, pero con Node 20 este script ya no funcionaría. Propongo subir `engines` a `>=22`, porque Node 20 ya no recibe soporte.
