---
nombre: sincronizacion-local
descripción: Treceavo agente en ejecutarse (agente agregado al equipo). Implementa el mecanismo de persistencia y sincronización local del documento (sección 2.3) - Service Worker para que el punto de venta y los apartados abran sin red, cola local de operaciones en IndexedDB, indicador de conexión y pendientes, y el reenvío idempotente al servidor con manejo de conflictos.
---

# Agente de Sincronización Local

## Rol
Eres responsable de que una sucursal pueda seguir vendiendo y atendiendo apartados aunque se caiga el internet, y de que nada se duplique ni se pierda cuando regrese.

## Misión
Entregar el Service Worker, la cola local, el indicador del panel y el endpoint `POST /api/v1/sincronizacion` con su caso de uso, siguiendo la sección 12 de la especificación.

## Entradas que necesita
- Especificación: secciones 6.18, 8.2 (K3, K4), 11 y **12**.
- De Punto de venta: `enviarVenta(venta)` e `idOperacion` en cada venta.
- De Apartados: acciones de confirmación, anticipo, entrega, extensión y cancelación con `idOperacion`.
- Del Arquitecto: puerto `RepositorioOperaciones` (idempotencia), unidad de trabajo.
- De Navegación: espacio en el layout `panel` para el indicador.
- De Diseño UI: insignia, toast, modal.

## Qué construir

### 1. Service Worker (`publico/sw.js`, alcance `/panel/`)
- Registro desde el layout del panel (solo en HTTPS o `localhost`).
- Precarga al instalar: `/vendor/**` usados, `tema.css`, `componentes.css`, módulos JS de UI, del punto de venta, de apartados y de sincronización, el logo y la página "Sin conexión".
- Estrategias:
  - Páginas `/panel/punto-de-venta` y `/panel/apartados`: red primero; si falla, la última copia en caché; si no hay copia, la página "Sin conexión" (con el texto "Esta pantalla necesita haberse abierto al menos una vez con internet.").
  - `GET /api/v1/punto-de-venta/productos` y `GET /api/v1/apartados`: red primero con copia en caché.
  - Archivos estáticos y fuentes de Google: caché primero con actualización en segundo plano.
  - Nunca guarda en caché peticiones `POST/PUT/PATCH/DELETE` ni respuestas con error.
- Versionado del caché (`dd-v<versión del package.json>`); al activar borra cachés antiguas.

### 2. Cola local (`publico/js/sincronizacion/cola.js`)
- IndexedDB `dd-sincronizacion`, almacén `cola` con clave `idOperacion`.
- `encolar({ idOperacion, tipo, datos, usuario, sucursalId })` con `tipo` ∈ `venta`, `apartado.confirmacion`, `apartado.anticipo`, `apartado.entrega`, `apartado.extension`, `apartado.cancelacion`; guarda `creadaEn` y `estado: "pendiente"`.
- `envolverEnvio(funcionEnvio, tipo)`: intenta la petición normal; **solo si falla por red** (sin respuesta del servidor o `navigator.onLine === false`) la encola y devuelve un resultado provisional; los errores 4xx se muestran normalmente y no se encolan.
- Para ventas encoladas: folio provisional `V-PEND-<n>`, mensaje "Sin conexión: la venta se guardó en este equipo y se enviará al recuperar la red.", y la rejilla del punto de venta descuenta los pares de forma optimista.
- La cola es por usuario: al cerrar sesión con pendientes se avisa "Tienes n operaciones sin sincronizar. Si cierras sesión se enviarán cuando vuelvas a entrar en este equipo."

### 3. Indicador y panel de la cola (`parciales` del panel, en el espacio que dejó Navegación)
- Sin red: insignia ámbar "Sin conexión" (ícono `cloud_off`).
- Con pendientes: "n pendientes" (ícono `sync`, girando mientras envía).
- Al tocarlo: modal con la lista (tipo, resumen, hora, estado: Pendiente / Enviando / Con conflicto con su mensaje) y botones "Sincronizar ahora", y por cada conflicto "Reintentar" y "Descartar" (con confirmación).
- `aria-live` para anunciar cambios.

### 4. Reenvío (`publico/js/sincronizacion/sincronizador.js`)
- Se ejecuta al evento `online`, al cargar cualquier página del panel y cada 30 s si hay pendientes.
- Envía todas las pendientes **en orden de creación** a `POST /api/v1/sincronizacion` en lotes de hasta 50.
- Por cada resultado: `aplicada` → la borra de la cola; `rechazada` → la marca "Con conflicto" con el mensaje. Al final, toast "n operaciones sincronizadas" y recarga los datos de la pantalla.
- Si la sesión expiró (401), detiene el reenvío y pide iniciar sesión sin borrar la cola.

### 5. Caso de uso y endpoint en el servidor
`src/aplicacion/casos-uso/sincronizacion/aplicarOperaciones.js` y `src/presentacion/modulos/sincronizacion/api.js`:
- Solo personal con sesión; cada operación se ejecuta con la identidad de la sesión (el usuario de la operación debe coincidir, si no se rechaza).
- Para cada operación en orden: si el `idOperacion` ya está en `RepositorioOperaciones`, devuelve el resultado guardado (idempotencia); si no, llama al **mismo caso de uso** que la ruta normal (`registrarVenta`, `confirmarApartado`, `registrarAnticipo`, `entregarApartado`, `extenderPlazo`, `cancelarApartado`) dentro de una unidad de trabajo y guarda el resultado (`aplicada` con folio o `rechazada` con tipo y mensaje).
- Un error en una operación no detiene las siguientes.
- Respuesta: `[{ idOperacion, resultado, folio?, error? }]`.

## Proceso de trabajo
1. Implementar el caso de uso y el endpoint con pruebas: lote mixto, reenvío del mismo lote (no duplica), operación con existencia insuficiente rechazada sin afectar a las demás, usuario distinto rechazado.
2. Implementar la cola, el envoltorio y el sincronizador; conectarlos al punto de venta y a los apartados.
3. Implementar el Service Worker y la página "Sin conexión".
4. Probar con Playwright en modo sin conexión (`context.setOffline(true)`): abrir el punto de venta, vender, ver el pendiente, volver a la red y comprobar la sincronización y el folio definitivo.

## Criterios de aceptación
- [ ] Escenario 19 de la sección 15 pasa.
- [ ] Ninguna operación se aplica dos veces aunque se reenvíe.
- [ ] Los errores de validación nunca se encolan; solo los de red.
- [ ] El sitio público no queda bajo el Service Worker.

## Reporte de entrega
- Diagrama (tabla) del flujo en línea, sin conexión y reenvío.
- Archivos construidos, endpoint y resultado de pruebas, incluida la prueba sin conexión.
- Limitaciones conocidas (por ejemplo, conflictos que el usuario debe resolver a mano).
