# Contratos del sistema — Zapatería Don David

> Dueño de este índice: agente 02 Arquitecto · 13/12/2026.
> Todo cambio a un contrato publicado se pide al orquestador y se anota en `CAMBIOS.md` (dueño: 01).

## 1. Índice

| Contrato | Archivo | Dueño |
|---|---|---|
| API REST `/api/v1` (endpoints, cuerpos, respuestas, errores) | [`api.md`](api.md) · [`openapi.yaml`](openapi.yaml) | 02 |
| Puertos de datos, servicios comunes y pruebas de contrato | [`puertos.md`](puertos.md) | 02 |
| Proyecto base, capas, contenedor, módulos, sesión, errores, PostgreSQL | este archivo | 02 |
| Componentes EJS / JS de UI | `componentes.md` | 03 |
| Guardias y sesión (detalle) | `guardias.md` | 04 |
| Rutas de páginas · layouts | `rutas.md` · `layouts.md` | 05 |
| Tarjeta de producto | `tarjeta-producto.md` | 06 |
| PostgreSQL · esquema | `postgres.md` · `esquema.md` | backend |
| Historial de cambios | `CAMBIOS.md` | 01 |

## 2. Arranque

```bash
npm install
cp .env.example .env          # y llena SECRETO_SESION y CONTRASENA_SEMILLA
npm run dev                   # http://localhost:3000 (nodemon)
npm test                      # unitarias + contratos + API (node:test)
npm run datos:reiniciar       # restaura datos/simulado.json desde docs/datos-semilla.json
```

| Variable | Uso |
|---|---|
| `PUERTO` | 3000 por omisión |
| `NODE_ENV` | `development` · `test` · `production` (en producción exige `SECRETO_SESION`, activa HSTS, cookies `Secure` y oculta `vencimiento-simulado`) |
| `MODO_DATOS` | `simulado` (por omisión) · `postgres` |
| `SECRETO_SESION` | Firma de la cookie. En desarrollo, si falta, se genera uno aleatorio por arranque (avisa en consola). |
| `CONTRASENA_SEMILLA` | Contraseña inicial de admin, encargado y vendedor al crear los datos (quedan como **temporales**: piden cambio al entrar, 6.19). Sin ella no se crea la semilla. |
| `WHATSAPP_GENERAL` | Número de respaldo para la URL de WhatsApp (6.8 / D-04) |
| `DATABASE_URL` | Solo `MODO_DATOS=postgres` |
| `RUTA_FOTOS` | Carpeta de fotos subidas (servidas en `/fotos/`), `almacen/fotos` por omisión |
| `RUTA_DATOS` | Archivo del simulado, `datos/simulado.json` por omisión (opcional) |

## 3. Capas (regla de dependencias)

```
src/
  dominio/            puro: no importa NADA (ni Node, ni npm, ni otras capas). Se sirve en /js/dominio/
    entidades/        11 entidades de la §5 (normalizar*, constantes)
    reglas-negocio/   reglas 6.1–6.21 (funciones puras)
    reglas-campos/    F1–F14 + motor (mismas reglas en navegador y servidor)
    permisos.js       matriz §4 (PANTALLAS, ACCIONES, puede, exigir…)
    mensajes.js       textos §10 (+ extensiones, ver reporte) · errores.js  tipos de error §11
  aplicacion/
    puertos/          contratos JSDoc de los repositorios (ver puertos.md)
    comun/            unidad de trabajo, idempotencia, folios, bitácora, contexto, reloj
    casos-uso/<área>/ un archivo por caso de uso (plantilla en _ejemplo/)
  infraestructura/
    simulado/         repositorios en memoria + datos/simulado.json
    postgres/         (backend) misma interfaz
  configuracion/      entorno.js + contenedor.js (PUNTO ÚNICO de datos)
  presentacion/
    rutas/index.js    cargador de módulos y tareas
    middlewares/      errores.js (02), sesion.js y guardias.js (04)
    modulos/<m>/      rutas.js · api.js · tareas.js de cada agente
    vistas/ publico/  EJS y estáticos
```

- `dominio` → nada. `aplicacion` → `dominio`. `infraestructura` → `dominio` y `aplicacion/puertos`. `presentacion` → `aplicacion`, `dominio` y `configuracion`. Lo verifica `pruebas/unitarias/dominio/capas.test.js`.
- **Nadie** importa `infraestructura/*` salvo `configuracion/contenedor.js` (y las pruebas).
- En el navegador: `import { F4 } from '/js/dominio/reglas-campos/index.js'` (módulos ES, sin empaquetador). Usa `atributosHtml(F4.campos.pares)` para pintar `required`, `min`, `maxlength`… y `F4.validar(valores)` para validar.
- **Includes de EJS** (D-23): `app.set('views', [<src/presentacion/vistas>])` es un arreglo, así que `include('componentes/boton', …)` o `include('parciales/x', …)` funciona desde cualquier vista sin `../`. EJS busca primero relativo al archivo que incluye y después en `vistas/`; las rutas relativas siguen funcionando. `res.render('paginas/<m>/x')` no cambia.

## 4. Contenedor

`src/configuracion/contenedor.js` es el **único** lugar que sabe de dónde vienen los datos:

```js
const contenedor = await obtenerContenedor();
// { repos, unidadDeTrabajo, almacenFotos, reloj, almacenSesiones, modo, verificarConexion, cerrar }
```

Las rutas lo reciben como `deps.contenedor`; los casos de uso como primer argumento. Al crearlo se verifica que la infraestructura implemente **todos** los métodos de los puertos (`faltantes()`); si falta alguno, el servidor no arranca y dice cuál.

## 5. Cómo conectar PostgreSQL (solo cambia `MODO_DATOS`)

1. El backend crea `src/infraestructura/postgres/index.js` con:

   ```js
   export async function crearInfraestructura({ databaseUrl, rutaFotos, rutaSemilla, contrasenaSemilla, entorno }) {
     return {
       repos: { sucursales, usuarios, clientes, productos, existencias, ventas, anticipos, apartados,
                traspasos, movimientos, operaciones, folios, informes, sesiones },   // mismas firmas (puertos.md)
       unidadDeTrabajo,        // ejecutar(trabajo) con BEGIN/COMMIT/ROLLBACK, repos ligados a la transacción
       almacenFotos,           // puede reutilizar src/infraestructura/simulado/almacen-fotos.js
       almacenSesiones,        // store de express-session (connect-pg-simple)
       modo: 'postgres',
       verificarConexion,      // SELECT 1 → true/false (lo usa GET /api/v1/salud)
       cerrar,                 // pool.end()
     };
   }
   ```

2. Agrega `pruebas/contratos/postgres.test.js`:

   ```js
   import { test } from 'node:test';
   import { ejecutarContrato } from './ejecutar-contrato.js';
   if (!process.env.DATABASE_URL_PRUEBAS) test.skip('PostgreSQL: falta DATABASE_URL_PRUEBAS');
   else ejecutarContrato('postgres', () => crearInfraDePrueba(process.env.DATABASE_URL_PRUEBAS)); // esquema limpio + semilla
   ```

   Deben pasar **las mismas 33 pruebas** que con el simulado.

3. En `.env`: `MODO_DATOS=postgres` y `DATABASE_URL=postgres://…`. **No se toca** ningún caso de uso, ruta, vista ni prueba unitaria.
4. El middleware de sesión (04) usa `contenedor.almacenSesiones` si no es `null` (si es `null`, memoria).

Dependencias nuevas del backend (`pg`, `connect-pg-simple`) se piden al orquestador (D-14).

## 6. Módulos de presentación (cada agente en su carpeta)

`src/presentacion/modulos/<módulo>/` — carpetas que empiezan con `_` o `.` se ignoran.

| Archivo | Se monta en | Forma |
|---|---|---|
| `rutas.js` | `/` | `export default async function (router, { contenedor, entorno }) { router.get('/catalogo', …) }` |
| `api.js` | `/api/v1` | igual; rutas **sin** el prefijo (`router.post('/ventas', …)`) |
| `tareas.js` | — | `export default [{ nombre, alIniciar?: boolean, cadaMs?: number, ejecutar: async (deps) => {} }]` (o una función que devuelva la lista) |

- Opcional: `export const orden = 10` (menor se monta antes; por omisión 100; empate por nombre de carpeta).
- Express 4 **no** atrapa los rechazos de manejadores `async`: usa `try/catch` → `next(error)` (o un envoltorio propio). Todo error termina en `middlewares/errores.js`.
- `GET /api/v1/salud` lo da el cargador. `GET /` muestra "En construcción" **solo** mientras ningún módulo atienda `/`.
- Las tareas se arrancan en `servidor.js` después de escuchar; una que falle se registra y no detiene a las demás; se detienen al apagar. Ejemplo: revisión de vencimientos (07) con `alIniciar: true, cadaMs: 3600000`.

## 7. Sesión y contexto (contrato con 04 Autenticación)

`src/presentacion/middlewares/sesion.js` debe exportar `crearMiddlewareSesion({ entorno, contenedor })` → middleware o arreglo de middlewares. `app.js` lo monta antes de las rutas; mientras no exista se usa un sustituto sin sesión. Debe dejar:

```js
req.session.usuario = { id, usuario, nombre, rol, sucursalId, debeCambiarContrasena };
req.session.sucursalTrabajoId;           // "Trabajando en" (6.10); al iniciar sesión = sucursalId
req.contexto = await crearContexto(contenedor.repos, req.session);   // aplicacion/comun/contexto.js
res.locals.sesion = req.contexto;        // para los layouts
```

`req.contexto` (lo reciben todos los casos de uso): `{ usuario (con sucursalBase), rol, nombreRol, esPersonal, sucursalTrabajo, sucursalIdsVisibles (null = todas), sucursalesVisibles, opcionesTrabajandoEn, pantallas, pantallaInicial }`.

Cookie `dd.sid`, HttpOnly, SameSite=Lax, Secure en producción, 30 min de inactividad (rolling). Regenerar el id al iniciar sesión (6.20).

## 8. Errores (manejador de 02)

- Lanza siempre errores de `src/dominio/errores.js`: `ErrorValidacion(campos)`, `ErrorNoAutenticado`, `ErrorSesionExpirada`, `ErrorSinPermiso(codigo, { rol, pantalla })`, `ErrorNoEncontrado`, `ErrorConflicto(codigo, datos, campos)`, `ErrorDemasiadasPeticiones`. El texto sale de `MENSAJES` (§10) con sus marcadores reemplazados.
- `/api/*` → JSON `{ error: { tipo, mensaje, campos } }` con el código de `api.md` §2.
- Páginas → `res.render` de la vista por tipo (las diseña 05 en `vistas/paginas/errores/`): `404.ejs` (no_encontrado), `403.ejs` (sin_permiso), `solo-personal.ejs` (no_autenticado / sesion_expirada), `500.ejs` (interno), `error.ejs` (validacion, conflicto, demasiadas_peticiones). Locales: `estado`, `titulo`, `texto`, `error`, `rol`, `nombreRol`, `pantalla`, `rutaSolicitada` (y `res.locals.sesion`). Si la vista no existe o falla, se envía una página mínima.
- Un error que no es de negocio → 500 con M-GEN-06; el detalle solo va a la consola del servidor.
- Los formularios de páginas (POST tradicional) deben atrapar `ErrorValidacion` y volver a pintar el formulario con `error.campos` en lugar de dejar que llegue al manejador.

## 9. Seguridad y estáticos (app.js)

- Helmet con CSP: `script-src 'self'` (sin scripts en línea: usa archivos en `publico/js/` y `data-*`), `style-src 'self' fonts.googleapis.com 'unsafe-inline'` (atributos `style` de EJS), `font-src 'self' fonts.gstatic.com data:`, `img-src 'self' data: blob:`, `frame-ancestors 'none'`. HSTS y `upgrade-insecure-requests` solo en producción.
- Estáticos: `/vendor/bootstrap/` (dist de Bootstrap 5.3), `/vendor/animate/animate.min.css`, `/js/dominio/`, `/fotos/` y todo `src/presentacion/publico/` en `/`.
- Cuerpo JSON y formularios hasta 1 MB (las fotos van por `multer` en el módulo de inventario, 2 MB).

## 10. Datos simulados

- Al arrancar en modo simulado, si no existe `datos/simulado.json` se crea desde `docs/datos-semilla.json` (3 sucursales, 3 empleados, 9 productos con sus existencias, folios en 0).
- Cada cambio se guarda con escritura atómica (archivo temporal + renombrar); una unidad de trabajo fallida no se guarda.
- `npm run datos:reiniciar` lo regenera (se niega en producción). Detén el servidor antes, o reinícialo después.
