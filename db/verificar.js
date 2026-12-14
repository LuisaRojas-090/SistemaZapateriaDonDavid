// Verificación del esquema (dueño: backend/03).
//
//   node db/verificar.js                   usa DATABASE_URL_PRUEBAS (la base debe llamarse *prueba*/*test*)
//   node db/verificar.js --planes          además imprime los planes EXPLAIN ANALYZE completos
//
// 1. Reinicia la base de pruebas (db/reiniciar.js) y compara la semilla con el MODO SIMULADO,
//    leyendo el simulado por sus repositorios (mismos registros, conteos, pares por sucursal).
// 2. DB-20: todos los nombres de restricción que traduce errores.js existen en la base.
// 3. Restricciones: cada caso intenta un dato inválido dentro de un SAVEPOINT y exige el SQLSTATE,
//    el nombre de la restricción y la traducción de errores.js. Todo se revierte.
// 4. Planes: con volumen sintético (se revierte) ejecuta EXPLAIN ANALYZE de las consultas
//    principales y exige que usen los índices esperados.
// Sale con código 1 si algo falla.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import pg from 'pg';
import { crearInfraestructura as crearSimulado } from '../src/infraestructura/simulado/index.js';
import { RESTRICCIONES, traducirError } from '../src/infraestructura/postgres/errores.js';
import { reiniciarBase } from './reiniciar.js';
import { RUTA_SEMILLA } from './sembrar.js';

const verPlanes = process.argv.includes('--planes');
let fallas = 0;
const ok = (cond, texto) => {
  console.log(`  ${cond ? '✔' : '✖'} ${texto}`);
  if (!cond) fallas += 1;
};

await import('dotenv/config');
const url = process.env.DATABASE_URL_PRUEBAS;
if (!url) throw new Error('Falta DATABASE_URL_PRUEBAS.');
const base = decodeURIComponent(new URL(url).pathname.slice(1));
if (!/prueba|test/i.test(base)) throw new Error(`La base debe llamarse con "prueba" o "test" (es "${base}"): se borra.`);
if (process.env.DATABASE_URL && process.env.DATABASE_URL === url) throw new Error('DATABASE_URL_PRUEBAS no puede ser DATABASE_URL.');

// ── 1. Semilla vs simulado ─────────────────────────────────────────────────────────────────
console.log('\n1. Semilla de PostgreSQL vs modo simulado');
const r = await reiniciarBase({
  databaseUrl: url,
  entorno: { ...process.env, CONTRASENA_SEMILLA: process.env.CONTRASENA_SEMILLA || 'verificacion' },
  registro: { log() {} },
});
ok(r.ms < 10_000, `db:reiniciar en ${r.ms} ms (< 10 000) con ${r.migraciones.length} migraciones`);

const carpetaFotos = fs.mkdtempSync(path.join(os.tmpdir(), 'dd-verificar-'));
const sim = await crearSimulado({ rutaDatos: null, rutaSemilla: RUTA_SEMILLA, rutaFotos: carpetaFotos, contrasenaSemilla: 'x', costoBcrypt: 4 });
const cliente = new pg.Client({ connectionString: url, options: '-c TimeZone=UTC' });
await cliente.connect();
const filas = async (sql, v) => (await cliente.query(sql, v)).rows;

const porClave = (lista, clave) => [...lista].sort((a, b) => String(clave(a)).localeCompare(String(clave(b)), 'es'));
const igual = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const simSuc = (await sim.repos.sucursales.listar()).map((s) => ({ id: s.id, nombre: s.nombre, principal: s.principal, activa: s.activa, whatsapp: s.whatsapp }));
const pgSuc = (await filas('SELECT id, nombre, principal, activa, whatsapp FROM sucursales')).map((s) => ({ ...s, whatsapp: s.whatsapp ?? '' }));
ok(igual(porClave(simSuc, (s) => s.id), porClave(pgSuc, (s) => s.id)), `sucursales idénticas (${pgSuc.length})`);

const simUsu = (await sim.repos.usuarios.listar({})).map((u) => ({ id: u.id, usuario: u.usuario, nombre: u.nombre, rol: u.rol, sucursalId: u.sucursalId, temporal: u.contrasenaTemporal, activo: u.activo }));
const pgUsu = (await filas('SELECT id, usuario, nombre, rol, sucursal_id, contrasena_temporal, activo, hash_contrasena FROM usuarios')).map((u) => ({ id: u.id, usuario: u.usuario, nombre: u.nombre, rol: u.rol, sucursalId: u.sucursal_id, temporal: u.contrasena_temporal, activo: u.activo, _hash: u.hash_contrasena }));
ok(igual(porClave(simUsu, (u) => u.id), porClave(pgUsu.map(({ _hash, ...u }) => u), (u) => u.id)), `usuarios idénticos (${pgUsu.length}), todos con contraseña temporal`);
ok(pgUsu.every((u) => /^\$2[aby]\$12\$/.test(u._hash)), 'contraseñas semilla cifradas con bcrypt costo 12');

const simProd = (await sim.repos.productos.listar()).map((p) => ({ sku: p.sku, nombre: p.nombre, marca: p.marca, categoria: p.categoria, genero: p.genero, material: p.material, precio: p.precio, descripcion: p.descripcion, tallas: [...p.tallas], masVendido: p.masVendidoSemilla }));
const pgProd = (await filas('SELECT * FROM productos')).map((p) => ({ sku: p.sku, nombre: p.nombre, marca: p.marca, categoria: p.categoria, genero: p.genero, material: p.material ?? '', precio: p.precio_centavos / 100, descripcion: p.descripcion, tallas: p.tallas, masVendido: p.mas_vendido_semilla }));
ok(igual(porClave(simProd, (p) => p.sku), porClave(pgProd, (p) => p.sku)), `productos idénticos (${pgProd.length}), con precio, tallas y masVendidoSemilla`);

const clave = (e) => `${e.sku}|${e.sucursalId}|${String(e.talla).padStart(2, '0')}`;
const simEx = (await sim.repos.existencias.listar()).map((e) => ({ sku: e.sku, sucursalId: e.sucursalId, talla: e.talla, pares: e.pares }));
const pgEx = (await filas('SELECT sku, sucursal_id, talla, pares FROM existencias')).map((e) => ({ sku: e.sku, sucursalId: e.sucursal_id, talla: e.talla, pares: e.pares }));
ok(igual(porClave(simEx, clave), porClave(pgEx, clave)), `existencias idénticas fila por fila (${pgEx.length})`);

const resumen = (lista) => {
  const m = {};
  for (const e of lista) {
    m[e.sucursalId] ??= { filas: 0, pares: 0 };
    m[e.sucursalId].filas += 1;
    m[e.sucursalId].pares += e.pares;
  }
  return m;
};
const rs = resumen(simEx);
const rp = resumen(pgEx);
for (const s of pgSuc) {
  ok(igual(rs[s.id], rp[s.id]), `${s.nombre}: ${rp[s.id]?.filas} filas, ${rp[s.id]?.pares} pares (simulado: ${rs[s.id]?.filas}, ${rs[s.id]?.pares})`);
}
const totalSim = simEx.reduce((t, e) => t + e.pares, 0);
const totalPg = pgEx.reduce((t, e) => t + e.pares, 0);
ok(totalSim === totalPg, `pares totales: ${totalPg} (simulado: ${totalSim})`);
ok(igual(await filas('SELECT tipo, ultimo FROM folios ORDER BY tipo'), [{ tipo: 'AP', ultimo: 0 }, { tipo: 'T', ultimo: 0 }, { tipo: 'V', ultimo: 0 }]), 'folios V, AP y T en 0');
ok((await sim.repos.folios.actual('V')) === 0, 'el simulado también arranca con folios en 0');
const sec = await filas(`SELECT nextval(pg_get_serial_sequence('sucursales','id')) AS s, nextval(pg_get_serial_sequence('usuarios','id')) AS u`);
ok(sec[0].s === '4' && sec[0].u === '4', 'las secuencias continúan después de la semilla (siguiente id = 4)');
await sim.cerrar?.();
fs.rmSync(carpetaFotos, { recursive: true, force: true });

// ── 2. Nombres de restricción (DB-20) ──────────────────────────────────────────────────────
console.log('\n2. Nombres de restricción que traduce errores.js (DB-20)');
const nombres = new Set((await filas(
  `SELECT conname AS n FROM pg_constraint c JOIN pg_namespace s ON s.oid = c.connamespace WHERE s.nspname = 'public'
   UNION SELECT indexname FROM pg_indexes WHERE schemaname = 'public'`,
)).map((f) => f.n));
// usuarios_usuario_key y sucursales_nombre_key son alias que errores.js acepta, pero el esquema usa
// la forma normalizada (_ci_key) a propósito (DB-10, DB-20). operaciones_id_operacion_ci_key no hace
// falta: la columna es uuid y la llave primaria ya no distingue mayúsculas (DB-08).
const alias = new Set(['usuarios_usuario_key', 'sucursales_nombre_key', 'operaciones_id_operacion_ci_key']);
for (const n of Object.keys(RESTRICCIONES)) {
  if (alias.has(n)) ok(!nombres.has(n), `${n}: alias sin uso (cubierto por la forma normalizada)`);
  else ok(nombres.has(n), `${n} existe`);
}

// ── 3. Restricciones ───────────────────────────────────────────────────────────────────────
console.log('\n3. Restricciones (cada intento se revierte)');
await cliente.query('BEGIN');
// Datos de apoyo para los casos que los necesitan (se revierten al final).
await cliente.query(`INSERT INTO usuarios (usuario, nombre, rol, telefono, hash_contrasena) VALUES ('cliente.uno', 'Cliente Uno', 'cliente', '4181234567', 'h')`);
await cliente.query(`INSERT INTO clientes (usuario_id) SELECT id FROM usuarios WHERE usuario = 'cliente.uno'`);
await cliente.query(`INSERT INTO movimientos (fecha, tipo, usuario_id, usuario, sucursal_id, motivo) VALUES ('2026-12-13T10:00Z', 'Entrada', 1, 'admin', 1, 'prueba')`);
await cliente.query(`INSERT INTO ventas (folio, sucursal_id, usuario_id, total_centavos, fecha, id_operacion) VALUES ('V-000001', 1, 1, 129900, '2026-12-13T10:00Z', '00000000-0000-4000-8000-00000000000a')`);
await cliente.query(`INSERT INTO operaciones (id_operacion, tipo, usuario_id, resultado) VALUES ('00000000-0000-4000-8000-0000000000aa', 'venta', 3, 'aplicada')`);

const AP = (extra = {}) => {
  const c = { folio: "'AP-000001'", cliente_id: 4, sku: "'DD-1110'", nombre: "'Bota'", talla: 27, pares: 1, sucursal_id: 1, total_centavos: 129900, fecha_solicitud: "'2026-12-01T00:00Z'", fecha_limite: "'2026-12-31T00:00Z'", ...extra };
  return `INSERT INTO apartados (${Object.keys(c).join(', ')}) VALUES (${Object.values(c).join(', ')})`;
};
const casos = [
  ['existencia negativa', `UPDATE existencias SET pares = -1 WHERE sku = 'DD-1110' AND sucursal_id = 3 AND talla = 30`, '23514', 'existencias_pares_check', 'No hay existencia suficiente.'],
  ['descontar más de lo que hay (sin la guarda pares >= n)', `UPDATE existencias SET pares = pares - 999 WHERE sku = 'DD-1110' AND sucursal_id = 3 AND talla = 30`, '23514', 'existencias_pares_check', 'No hay existencia suficiente.'],
  ['talla fuera de 18–35', `INSERT INTO existencias VALUES ('DD-1110', 1, 36, 1)`, '23514', 'existencias_talla_check'],
  ['existencia de un SKU que no existe', `INSERT INTO existencias VALUES ('XX-999', 1, 27, 1)`, '23503', 'existencias_sku_fkey', 'M-GEN-09'],
  ['segunda sucursal principal', `UPDATE sucursales SET principal = true WHERE nombre = 'El Inge'`, '23505', 'sucursales_principal_key'],
  ['desactivar la principal (6.16)', `UPDATE sucursales SET activa = false WHERE principal`, '23514', 'sucursales_principal_check'],
  ['sucursal duplicada con otra capitalización', `INSERT INTO sucursales (nombre) VALUES ('don david')`, '23505', 'sucursales_nombre_ci_key', 'Esa sucursal ya existe.'],
  ['sucursal duplicada con espacios extra', `INSERT INTO sucursales (nombre) VALUES ('  EL   INGE ')`, '23505', 'sucursales_nombre_ci_key', 'Esa sucursal ya existe.'],
  ['WhatsApp que no son 10 dígitos', `UPDATE sucursales SET whatsapp = '418-555' WHERE id = 2`, '23514', 'sucursales_whatsapp_check'],
  ['usuario duplicado (ya normalizado)', `INSERT INTO usuarios (usuario, nombre, rol, hash_contrasena) VALUES ('admin', 'Otro', 'cliente', 'h')`, '23505', 'usuarios_usuario_ci_key', 'Ese usuario ya existe. Elige otro.'],
  ['usuario con otra capitalización sin normalizar', `INSERT INTO usuarios (usuario, nombre, rol, hash_contrasena) VALUES ('Admin', 'Otro', 'cliente', 'h')`, '23514', 'usuarios_usuario_check'],
  ['usuario con formato inválido', `INSERT INTO usuarios (usuario, nombre, rol, hash_contrasena) VALUES ('a b', 'Otro', 'cliente', 'h')`, '23514', 'usuarios_usuario_check'],
  ['vendedor sin sucursal', `INSERT INTO usuarios (usuario, nombre, rol, hash_contrasena) VALUES ('vend2', 'V', 'vendedor', 'h')`, '23514', 'usuarios_sucursal_check'],
  ['admin con sucursal', `INSERT INTO usuarios (usuario, nombre, rol, sucursal_id, hash_contrasena) VALUES ('adm2', 'A', 'admin', 1, 'h')`, '23514', 'usuarios_sucursal_check'],
  ['empleado con teléfono', `INSERT INTO usuarios (usuario, nombre, rol, sucursal_id, telefono, hash_contrasena) VALUES ('vend3', 'V', 'vendedor', 1, '4181234567', 'h')`, '23514', 'usuarios_telefono_rol_check'],
  ['cliente registrado dos veces', `INSERT INTO clientes (usuario_id) SELECT id FROM usuarios WHERE usuario = 'cliente.uno'`, '23505', 'clientes_pkey', 'M-AUT-03'],
  ['incumplimiento contado dos veces por folio', `INSERT INTO incumplimientos (usuario_id, apartado_folio) SELECT id, 'AP-000009' FROM usuarios, generate_series(1, 2) WHERE usuario = 'cliente.uno'`, '23505', 'incumplimientos_pkey'],
  ['SKU duplicado', `INSERT INTO productos (sku, nombre, precio_centavos) VALUES ('DD-1110', 'Otra', 100)`, '23505', 'productos_pkey', 'M-PR-11'],
  ['SKU en minúsculas', `INSERT INTO productos (sku, nombre, precio_centavos) VALUES ('dd-1', 'Otra', 100)`, '23514', 'productos_sku_check'],
  ['precio 0', `INSERT INTO productos (sku, nombre, precio_centavos) VALUES ('DD-9001', 'Otra', 0)`, '23514', 'productos_precio_check'],
  ['categoría fuera del catálogo', `INSERT INTO productos (sku, nombre, precio_centavos, categoria) VALUES ('DD-9002', 'Otra', 100, 'Sandalia')`, '23514', 'productos_categoria_check'],
  ['foto en la ranura 4', `INSERT INTO fotos_producto (sku, ranura, ruta) VALUES ('DD-1110', 4, '/fotos/x.jpg')`, '23514', 'fotos_producto_ranura_check'],
  ['folio de venta repetido', `INSERT INTO ventas (folio, sucursal_id, usuario_id, total_centavos, fecha) VALUES ('V-000001', 1, 1, 100, now())`, '23505', 'ventas_pkey', 'El folio V-000001 ya existe.'],
  ['idOperacion de venta repetido (otra capitalización)', `INSERT INTO ventas (folio, sucursal_id, usuario_id, total_centavos, fecha, id_operacion) VALUES ('V-000002', 1, 1, 100, now(), '00000000-0000-4000-8000-00000000000A')`, '23505', 'ventas_id_operacion_key', 'La operación ya se registró.'],
  ['folio con formato inválido', `INSERT INTO ventas (folio, sucursal_id, usuario_id, total_centavos, fecha) VALUES ('V-PEND-1', 1, 1, 100, now())`, '23514', 'ventas_folio_check'],
  ['venta de apartado sin folio de apartado', `INSERT INTO ventas (folio, sucursal_id, usuario_id, origen, total_centavos, fecha) VALUES ('V-000003', 1, 1, 'Apartado', 100, now())`, '23514', 'ventas_apartado_check'],
  ['forma de pago inexistente', `INSERT INTO ventas (folio, sucursal_id, usuario_id, forma_pago, total_centavos, fecha) VALUES ('V-000004', 1, 1, 'Cheque', 100, now())`, '22P02', null],
  ['partida con 0 pares', `INSERT INTO partidas_venta VALUES ('V-000001', 1, 'DD-1110', 'Bota', 27, 0, 129900, 0)`, '23514', 'partidas_venta_pares_check'],
  ['apartado de 6 pares', AP({ pares: 6 }), '23514', 'apartados_pares_check'],
  ['anticipo pagado mayor que el total (6.1)', AP({ anticipo_pagado_centavos: 200000 }), '23514', 'apartados_pagado_check'],
  ['plazo de más de 60 días (6.2)', AP({ fecha_limite: "'2027-01-31T00:00:01Z'" }), '23514', 'apartados_plazo_check'],
  ['incumplimiento en un apartado no vencido', AP({ cuenta_incumplimiento: true }), '23514', 'apartados_incumplimiento_check'],
  ['anticipo de $0', `INSERT INTO anticipos (apartado_folio, sucursal_id, usuario_id, monto_centavos, fecha) VALUES ('AP-000001', 1, 1, 0, now())`, '23514', 'anticipos_monto_check'],
  ['traspaso con origen = destino', `INSERT INTO traspasos (folio, origen_id, destino_id, sku, talla, pares) VALUES ('T-000001', 1, 1, 'DD-1110', 27, 1)`, '23514', 'traspasos_destino_check'],
  ['traspaso Recibido sin firma de recepción (7.2)', `INSERT INTO traspasos (folio, origen_id, destino_id, sku, talla, pares, estado) VALUES ('T-000002', 1, 2, 'DD-1110', 27, 1, 'Recibido')`, '23514', 'traspasos_estado_check'],
  ['borrar un movimiento', `DELETE FROM movimientos`, '42501', null],
  ['modificar un movimiento', `UPDATE movimientos SET motivo = 'otro'`, '42501', null],
  ['operación repetida (otra capitalización)', `INSERT INTO operaciones (id_operacion, tipo, usuario_id) VALUES ('00000000-0000-4000-8000-0000000000AA', 'venta', 3)`, '23505', 'operaciones_pkey', 'La operación ya se registró.'],
  ['idOperacion que no es UUID', `INSERT INTO operaciones (id_operacion, tipo, usuario_id) VALUES ('no-uuid', 'venta', 3)`, '22P02', null],
  ['tipo de folio inexistente', `INSERT INTO folios VALUES ('X', 0)`, '23514', 'folios_tipo_check'],
  ['borrar una sucursal en uso (sin cascada)', `DELETE FROM sucursales WHERE id = 1`, '23503', null, 'El registro está en uso y no se puede eliminar.'],
];
for (const [nombre, sql, codigo, restriccion, textoEsperado] of casos) {
  await cliente.query('SAVEPOINT caso');
  let error = null;
  try {
    await cliente.query(sql);
  } catch (e) {
    error = e;
  }
  await cliente.query('ROLLBACK TO SAVEPOINT caso');
  if (!error) {
    ok(false, `${nombre}: se ACEPTÓ`);
    continue;
  }
  const traducido = traducirError(error);
  const textoOk = !textoEsperado || traducido.message === textoEsperado || traducido.codigo === textoEsperado;
  const correcto = error.code === codigo && (restriccion === null || error.constraint === restriccion) && textoOk;
  ok(correcto, `${nombre} → ${error.code}${error.constraint ? ` ${error.constraint}` : ''} → ${traducido.tipo ?? traducido.name}: "${traducido.message}"`);
}
// Casos válidos que NO deben rechazarse.
const validos = [
  ['apartado de 5 pares, 60 días exactos', AP({ pares: 5, fecha_limite: "'2027-01-30T00:00:00Z'" })],
  ['apartado "Vencer (simulación)": fecha límite en el pasado', AP({ folio: "'AP-000002'", fecha_limite: "'2026-11-30T00:00Z'" })],
  ['existencia en 0 conserva la talla', `UPDATE existencias SET pares = 0 WHERE sku = 'DD-1110' AND sucursal_id = 3 AND talla = 30`],
  ['cliente sin teléfono (contrato usuariosClientes)', `INSERT INTO usuarios (usuario, nombre, rol, hash_contrasena) VALUES ('cli', 'Cliente', 'cliente', 'h')`],
  ['movimiento del autor Sistema (usuario_id NULL, rol sistema)', `INSERT INTO movimientos (fecha, tipo, usuario, nombre, rol, sucursal_id, motivo) VALUES (now(), 'Entrada', 'sistema', 'Sistema', 'sistema', 1, 'Apartado vencido AP-000001')`],
  ['TRUNCATE de movimientos (reinicio de pruebas) sí se permite', `TRUNCATE movimientos`],
];
for (const [nombre, sql] of validos) {
  await cliente.query('SAVEPOINT caso');
  try {
    await cliente.query(sql);
    ok(true, `válido: ${nombre}`);
  } catch (e) {
    ok(false, `válido: ${nombre} → rechazado ${e.code} ${e.constraint ?? e.message}`);
  }
  await cliente.query('ROLLBACK TO SAVEPOINT caso');
}
// Descuento atómico (postgres.md §7): dos ventas del último par.
await cliente.query('SAVEPOINT caso');
await cliente.query(`UPDATE existencias SET pares = 1 WHERE sku = 'DD-1110' AND sucursal_id = 3 AND talla = 30`);
const desc = `UPDATE existencias SET pares = pares - 1 WHERE sku = 'DD-1110' AND sucursal_id = 3 AND talla = 30 AND pares >= 1 RETURNING pares`;
const d1 = await cliente.query(desc);
const d2 = await cliente.query(desc);
ok(d1.rowCount === 1 && d2.rowCount === 0, 'descuento atómico: el primero deja 0, el segundo no encuentra fila (sin negativos)');
// Folios: UPDATE … RETURNING y ROLLBACK sin huecos.
const f1 = (await cliente.query(`UPDATE folios SET ultimo = ultimo + 1 WHERE tipo = 'V' RETURNING ultimo`)).rows[0].ultimo;
await cliente.query('ROLLBACK TO SAVEPOINT caso');
const f2 = (await cliente.query(`UPDATE folios SET ultimo = ultimo + 1 WHERE tipo = 'V' RETURNING ultimo`)).rows[0].ultimo;
ok(f1 === 1 && f2 === 1, 'folio revertido con la transacción: se vuelve a asignar el 1 (sin huecos)');
await cliente.query('ROLLBACK');

// ── 4. Planes de ejecución con volumen ─────────────────────────────────────────────────────
console.log('\n4. Planes de ejecución (volumen sintético, se revierte)');
await cliente.query('BEGIN');
await cliente.query(`
  INSERT INTO productos (sku, nombre, marca, categoria, genero, precio_centavos, tallas)
  SELECT 'SY-' || lpad(g::text, 5, '0'), 'Modelo sintético ' || g, 'Duran', 'Casual', 'Unisex', 50000 + g, '{24,25,26,27,28}'
    FROM generate_series(1, 3000) g;
  INSERT INTO existencias (sku, sucursal_id, talla, pares)
  SELECT 'SY-' || lpad(g::text, 5, '0'), s, t, CASE WHEN (g + s + t) % 4 = 0 THEN 0 ELSE (g + t) % 7 END
    FROM generate_series(1, 3000) g, generate_series(1, 3) s, generate_series(24, 28) t;
  INSERT INTO ventas (folio, sucursal_id, usuario_id, total_centavos, fecha)
  SELECT 'V-' || lpad(g::text, 6, '0'), 1 + g % 3, 1, 89900, timestamptz '2026-01-01' + g * interval '17 minutes'
    FROM generate_series(1, 30000) g;
  INSERT INTO partidas_venta (folio, renglon, sku, nombre, talla, pares, precio_unitario_centavos, subtotal_centavos)
  SELECT 'V-' || lpad(g::text, 6, '0'), 1, 'SY-' || lpad((1 + g % 3000)::text, 5, '0'), 'x', 26, 1, 89900, 89900
    FROM generate_series(1, 30000) g;
  INSERT INTO anticipos (apartado_folio, sucursal_id, usuario_id, monto_centavos, fecha)
  SELECT 'AP-' || lpad(g::text, 6, '0'), 1 + g % 3, 1, 15000, timestamptz '2026-01-01' + g * interval '50 minutes'
    FROM generate_series(1, 10000) g;
  INSERT INTO apartados (folio, cliente_id, sku, nombre, talla, pares, sucursal_id, total_centavos, estado, fecha_solicitud, fecha_limite)
  SELECT 'AP-' || lpad(g::text, 6, '0'), 100 + g % 2000, 'DD-1110', 'Bota', 27, 1, 1 + g % 3, 129900,
         (ARRAY['Registrada','Confirmada','Apartado','Recogido','Cancelado','Vencido','Recogido','Recogido']::estado_apartado[])[1 + g % 8],
         timestamptz '2026-01-01' + g * interval '50 minutes', timestamptz '2026-01-31' + g * interval '50 minutes'
    FROM generate_series(1, 10000) g;
  INSERT INTO movimientos (fecha, tipo, usuario_id, usuario, rol, sucursal_id, destino_id, sku, talla, pares, motivo)
  SELECT timestamptz '2026-01-01' + g * interval '5 minutes',
         (ARRAY['Entrada','Salida','Venta','Traspaso','Apartado']::tipo_movimiento[])[1 + g % 5],
         1 + g % 3, 'u', 'admin', 1 + g % 3, CASE WHEN g % 5 = 3 THEN 1 + (g + 1) % 3 END, 'DD-1110', 27, 1, 'sintético'
    FROM generate_series(1, 100000) g;
  ANALYZE;`);

const planes = [
  ['Catálogo público: modelos con disponibilidad en sucursales activas, por nombre',
    `SELECT p.sku, p.nombre, p.precio_centavos,
            EXISTS (SELECT 1 FROM existencias e JOIN sucursales s ON s.id = e.sucursal_id
                     WHERE e.sku = p.sku AND e.pares > 0 AND s.activa) AS disponible
       FROM productos p ORDER BY lower(p.nombre) LIMIT 24`, /productos_nombre_idx|existencias_pkey/],
  ['Inventario de una sucursal (solo con pares)',
    `SELECT sku, talla, pares FROM existencias WHERE sucursal_id = 2 AND pares > 0`, /existencias_sucursal_id_idx/],
  ['Stock crítico (1–3 pares por modelo y sucursal)',
    `SELECT sku, sucursal_id, sum(pares) AS total FROM existencias WHERE pares > 0 AND sucursal_id = ANY('{1,2}')
      GROUP BY sku, sucursal_id HAVING sum(pares) BETWEEN 1 AND 3`, /existencias_sucursal_id_idx/],
  ['Movimientos: página 1, todas las sucursales',
    `SELECT * FROM movimientos ORDER BY fecha DESC, id DESC LIMIT 25 OFFSET 0`, /movimientos_fecha_id_idx/],
  ['Movimientos de una sucursal (origen o destino)',
    `SELECT * FROM movimientos WHERE (sucursal_id = 2 OR destino_id = 2) ORDER BY fecha DESC, id DESC LIMIT 25`, /movimientos_fecha_id_idx|movimientos_sucursal_id_idx/],
  ['Movimientos por tipo y periodo, con total',
    `SELECT count(*) FROM movimientos WHERE tipo = 'Traspaso' AND fecha >= '2026-06-01' AND fecha < '2026-07-01'`, /movimientos_(tipo|fecha_id)_idx/],
  ['Informe: totales de ventas del día por sucursal',
    `SELECT count(*), sum(total_centavos) FROM ventas WHERE sucursal_id = ANY('{2}') AND fecha >= '2026-06-10' AND fecha < '2026-06-11'`, /ventas_(sucursal_id_)?fecha_idx/],
  ['Informe: ranking de modelos del mes',
    `SELECT pv.sku, sum(pv.pares) AS pares FROM ventas v JOIN partidas_venta pv ON pv.folio = v.folio
      WHERE v.fecha >= '2026-06-01' AND v.fecha < '2026-07-01' GROUP BY pv.sku ORDER BY pares DESC LIMIT 10`, /ventas_fecha_idx|ventas_sucursal_id_fecha_idx/],
  ['Corte de caja: anticipos del día',
    `SELECT forma_pago, sum(monto_centavos) FROM anticipos WHERE fecha >= '2026-03-10' AND fecha < '2026-03-11' GROUP BY forma_pago`, /anticipos_(fecha|sucursal_id_fecha)_idx/],
  ['Vencimientos: apartados vivos con fecha límite pasada',
    `SELECT folio FROM apartados WHERE estado = ANY('{Registrada,WhatsApp abierto,Confirmada,Apartado}') AND fecha_limite < '2026-02-15'`, /apartados_estado_fecha_limite_idx/],
  ['Apartados de un cliente',
    `SELECT folio, estado FROM apartados WHERE cliente_id = 150 ORDER BY fecha_solicitud DESC`, /apartados_cliente_id_idx/],
];
for (const [nombre, sql, indice] of planes) {
  const plan = (await cliente.query(`EXPLAIN (ANALYZE, BUFFERS OFF, COSTS OFF, SUMMARY ON) ${sql}`)).rows.map((f) => f['QUERY PLAN']);
  const tiempo = plan.find((l) => /Execution Time/.test(l))?.match(/[\d.]+ ms/)?.[0];
  const usados = [...new Set(plan.join('\n').match(/\b[a-z_]+_(idx|pkey)\b/g) ?? [])];
  ok(indice.test(plan.join('\n')), `${nombre}: ${tiempo} — ${usados.join(', ') || 'sin índice'}`);
  if (verPlanes) console.log(plan.map((l) => `      ${l}`).join('\n'));
}
await cliente.query('ROLLBACK');
await cliente.end();

console.log(fallas ? `\n✖ ${fallas} verificaciones fallaron.` : '\n✔ Todas las verificaciones pasaron.');
process.exit(fallas ? 1 : 0);
