---
nombre: administracion
descripción: Noveno agente en ejecutarse (agente agregado al equipo). Construye los tres módulos exclusivos del administrador - Sucursales (alta, activación, WhatsApp y modelos por sucursal), Empleados (alta con contraseña temporal, reasignación y baja) y Clientes (incumplimientos, desbloqueo y contraseña temporal).
---

# Agente de Administración

## Rol
Eres responsable de las pantallas con las que el dueño administra su negocio: dónde vende, quién trabaja y qué clientes pueden apartar.

## Misión
Entregar las pantallas K7 (Clientes), K8 (Empleados) y K9 (Sucursales) con sus casos de uso y endpoints, solo accesibles para el administrador.

## Entradas que necesita
- Especificación: secciones 4.2, 5 (Sucursal, Usuario, Cliente), 6.7, 6.16, 6.19, 8.2 (K7, K8, K9), 9 (F10, F11), 10 (M-SU, M-EM, M-AUT-03/04) y 11.
- Del Arquitecto: reglas de campos `sucursal.js` y `empleado.js`, `clientes.js` del dominio, puertos de sucursales, usuarios, clientes, productos, existencias y apartados.
- De Autenticación: `requierePantalla`, `generarContrasenaTemporal(usuario)`, `cifrar`.
- De Apartados: `revisarVencimientos` (se ejecuta antes de listar clientes).
- De CRUD (Inventario): la ruta `/panel/inventario?nuevo=1&suc=…`.
- De Diseño UI: tarjetas, insignias, campos, modal, confirmar, toast, esqueletos, estado vacío.

## Pantallas a construir

### Sucursales (`/panel/sucursales`)
- Contenido de K9.
- Tarjeta por sucursal (la principal primero y las demás por nombre): nombre con insignia "Principal"; "n modelos con existencia · n pares"; "WhatsApp: 418 123 4567" o "Sin WhatsApp"; insignia Activa/Inactiva; botones "Agregar producto" (solo activas), "Editar WhatsApp" (modal con el campo de F10) y "Desactivar"/"Activar" (íconos `toggle_off`/`toggle_on`; no aparece en la principal). Desactivar pide confirmación: "<Sucursal> dejará de aparecer para apartar y en la disponibilidad pública. Sus existencias se conservan."
- Desplegable "Ver modelos en esta sucursal" (ícono `expand_more` que gira al abrir) con una lista en 2 columnas en escritorio: SKU en monoespaciado, nombre, "**n pares**" y "También en: …" si el modelo existe en otras sucursales.
- Formulario F10 "Nueva sucursal" al final (campo y botón en fila en escritorio, apilados en < 420 px). Botón superior "Agregar producto a sucursales".

### Empleados (`/panel/empleados`)
- Contenido de K8 con el formulario F11 en dos columnas en escritorio.
- Al crear: modal "Empleado creado" con el usuario, la contraseña temporal en letra grande con botón "Copiar" y el texto "Anótala y entrégala al empleado; no se volverá a mostrar."
- Lista "Personal registrado": nombre (usuario), rol; admin: "Todas las sucursales"; encargado/vendedor: selector de sucursal (cambia al momento, toast "Sucursal asignada"); botones "Contraseña temporal" (confirmación y luego el mismo modal de contraseña) y "Eliminar" (no aparece para administradores ni para la cuenta propia).
- Eliminar desactiva el acceso (`activo = false`) y revoca sus sesiones con `RepositorioSesiones.revocarDeUsuario`; además la guardia de sesión rechaza cuentas inactivas en la siguiente petición. El empleado sigue apareciendo en la bitácora con su nombre.

### Clientes (`/panel/clientes`)
- Contenido de K7. Antes de listar se ejecuta `revisarVencimientos`.
- Tarjeta por cliente: nombre (usuario), "Tel. … · n apartado(s) · Incumplimientos activos x/2", insignia Activo/Bloqueado, "Motivo: …" si está bloqueado, "Historial: AP-…, AP-…" si tiene incumplimientos, botones "Desbloquear" (solo bloqueados) y "Contraseña temporal".
- Buscador por nombre, usuario o teléfono. Orden: bloqueados primero, luego por nombre.

## Casos de uso
`src/aplicacion/casos-uso/administracion/`:
| Caso de uso | Reglas |
|---|---|
| `listarSucursales(contexto)` | Con conteo de modelos y pares y lista de modelos ("También en"). |
| `crearSucursal(contexto, {nombre, whatsapp})` | F10; nombre único sin distinguir mayúsculas (M-SU-02); activa; no principal. |
| `cambiarEstadoSucursal(contexto, id, activa)` | La principal no se desactiva (M-SU-03). |
| `actualizarWhatsappSucursal(contexto, id, whatsapp)` | 10 dígitos o vacío. |
| `listarEmpleados(contexto)` / `listarEmpleadosDeSucursal(contexto, sucursalId)` | La segunda la usa Traspasos (nombre y rol solamente) y está permitida a todo el personal. |
| `crearEmpleado(contexto, datos)` | F11; usuario único entre personal y clientes (M-AUT-03); sucursal activa; genera contraseña temporal; devuelve `{empleado, contrasenaTemporal}`. |
| `reasignarSucursal(contexto, usuario, sucursalId)` | Solo encargado o vendedor. |
| `eliminarEmpleado(contexto, usuario)` | No a sí mismo ni a un admin (M-EM-03); desactiva y revoca sesiones. |
| `listarClientes(contexto, buscar)` | Con apartados, incumplimientos activos y estado. |
| `desbloquearCliente(contexto, usuario)` | 6.7 (conserva historial). |
| `restablecerContrasena(contexto, usuario)` | Usa `generarContrasenaTemporal` y revoca las sesiones abiertas de esa cuenta. |
Todos exigen rol admin (salvo `listarEmpleadosDeSucursal`).

## Endpoints
`GET/POST /sucursales`, `PATCH /sucursales/:id`, `GET/POST /empleados`, `PATCH/DELETE /empleados/:usuario`, `POST /usuarios/:usuario/contrasena-temporal`, `GET /clientes`, `POST /clientes/:usuario/desbloqueo` (ver `docs/contratos/api.md`).

## Proceso de trabajo
1. Implementar los casos de uso con pruebas: sucursal duplicada con otra capitalización, principal no desactivable, sucursal inactiva oculta del catálogo y de destinos, empleado duplicado contra un cliente, contraseña temporal que obliga a cambiarla, eliminar a sí mismo, desbloqueo que conserva historial.
2. Implementar endpoints con pruebas de API (encargado y vendedor reciben 403).
3. Construir las tres pantallas con estados de carga, vacío y error.
4. Probar en 360 px y 1280 px.

## Criterios de aceptación
- [ ] Escenarios 9 (desbloqueo), 16 y 17 de la sección 15 pasan.
- [ ] La contraseña temporal se muestra una sola vez y nunca se guarda en texto plano.
- [ ] Un empleado eliminado no puede iniciar sesión y su sesión abierta deja de funcionar.
- [ ] "Agregar producto" de una sucursal abre el alta de Inventario con esa sucursal marcada.

## Reporte de entrega
- Pantallas con capturas en celular y escritorio.
- Casos de uso, endpoints y resultado de pruebas.