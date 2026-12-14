// Semilla de PostgreSQL (dueño: backend/03).
//
//   npm run db:sembrar               carga docs/datos-semilla.json si la base está vacía (idempotente)
//   node db/sembrar.js --forzar      vacía TODAS las tablas (salvo `migraciones`) y vuelve a sembrar
//
// Carga EXACTAMENTE lo mismo que el modo simulado: el estado se arma con `estadoDesdeSemilla` (la
// misma función del simulado) y aquí solo se traduce a filas (pesos → centavos, '' → NULL).
// Cuentas semilla: bcrypt(CONTRASENA_SEMILLA, 12), contraseña temporal. Folios V, AP y T en 0.
//
// Gancho para las pruebas (postgres.md §11): `sembrar(ejecutor, { semilla, hashContrasena })`
// no abre ni cierra transacción y tarda < 1 s (una sentencia por tabla).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { estadoDesdeSemilla } from '../src/infraestructura/simulado/semilla.js';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
export const RUTA_SEMILLA = path.join(AQUI, '..', 'docs', 'datos-semilla.json');
export const COSTO_BCRYPT_SEMILLA = 12; // = CONTRASENAS.costoBcrypt del dominio

const centavos = (pesos) => Math.round(Number(pesos) * 100);
const oNull = (valor) => (valor === '' || valor === undefined ? null : valor);

export function leerSemilla(ruta = RUTA_SEMILLA) {
  return JSON.parse(fs.readFileSync(ruta, 'utf8'));
}

/**
 * Traduce el estado del simulado a filas de PostgreSQL (puro, sin base: se prueba aparte).
 * @param {object} semilla contenido de datos-semilla.json
 * @param {{ hashContrasena: string, ahora?: Date }} opciones
 */
export function filasDeSemilla(semilla, { hashContrasena, ahora = new Date() }) {
  if (!hashContrasena) throw new Error('sembrar necesita hashContrasena (bcrypt de CONTRASENA_SEMILLA).');
  const e = estadoDesdeSemilla(semilla, { hashContrasena, ahora });
  return {
    sucursales: e.sucursales.map((s) => ({
      id: s.id, nombre: s.nombre, principal: s.principal, activa: s.activa,
      whatsapp: oNull(s.whatsapp), creada_en: s.creadaEn,
    })),
    usuarios: e.usuarios.map((u) => ({
      id: u.id, usuario: u.usuario, nombre: u.nombre, rol: u.rol, sucursal_id: u.sucursalId,
      telefono: oNull(u.telefono), hash_contrasena: u.hashContrasena,
      contrasena_temporal: u.contrasenaTemporal, activo: u.activo, creado_en: u.creadoEn,
    })),
    productos: e.productos.map((p) => ({
      sku: p.sku, nombre: p.nombre, marca: p.marca, categoria: p.categoria, genero: p.genero,
      material: oNull(p.material), precio_centavos: centavos(p.precio), descripcion: p.descripcion,
      tallas: p.tallas, mas_vendido_semilla: p.masVendidoSemilla,
      creado_en: p.creadoEn, actualizado_en: p.actualizadoEn,
    })),
    existencias: e.existencias.map((x) => ({ sku: x.sku, sucursal_id: x.sucursalId, talla: x.talla, pares: x.pares })),
    folios: Object.entries(e.folios).map(([tipo, ultimo]) => ({ tipo, ultimo })),
  };
}

/**
 * Carga la semilla en una base ya migrada y VACÍA. No abre ni cierra transacción.
 * @param {import('pg').Pool|import('pg').ClientBase} ejecutor
 * @param {{ semilla: object, hashContrasena: string, ahora?: Date }} opciones
 */
export async function sembrar(ejecutor, { semilla, hashContrasena, ahora }) {
  const f = filasDeSemilla(semilla, { hashContrasena, ahora });
  const q = (sql, filas) => ejecutor.query(sql, [JSON.stringify(filas)]);

  await q(
    `INSERT INTO sucursales (id, nombre, principal, activa, whatsapp, creada_en)
     SELECT id, nombre, principal, activa, whatsapp, creada_en
       FROM jsonb_to_recordset($1::jsonb)
         AS r(id int, nombre text, principal bool, activa bool, whatsapp text, creada_en timestamptz)
      ORDER BY id`,
    f.sucursales,
  );
  await q(
    `INSERT INTO usuarios (id, usuario, nombre, rol, sucursal_id, telefono, hash_contrasena,
                           contrasena_temporal, activo, creado_en)
     SELECT id, usuario, nombre, rol, sucursal_id, telefono, hash_contrasena, contrasena_temporal, activo, creado_en
       FROM jsonb_to_recordset($1::jsonb)
         AS r(id int, usuario text, nombre text, rol rol_usuario, sucursal_id int, telefono text,
              hash_contrasena text, contrasena_temporal bool, activo bool, creado_en timestamptz)
      ORDER BY id`,
    f.usuarios,
  );
  await q(
    `INSERT INTO productos (sku, nombre, marca, categoria, genero, material, precio_centavos, descripcion,
                            tallas, mas_vendido_semilla, creado_en, actualizado_en)
     SELECT sku, nombre, marca, categoria, genero, material, precio_centavos, descripcion,
            ARRAY(SELECT jsonb_array_elements_text(tallas)::smallint), mas_vendido_semilla, creado_en, actualizado_en
       FROM jsonb_to_recordset($1::jsonb)
         AS r(sku text, nombre text, marca text, categoria text, genero text, material text,
              precio_centavos int, descripcion text, tallas jsonb, mas_vendido_semilla bool,
              creado_en timestamptz, actualizado_en timestamptz)`,
    f.productos,
  );
  await q(
    `INSERT INTO existencias (sku, sucursal_id, talla, pares)
     SELECT sku, sucursal_id, talla, pares
       FROM jsonb_to_recordset($1::jsonb) AS r(sku text, sucursal_id int, talla smallint, pares int)`,
    f.existencias,
  );
  await q(
    `INSERT INTO folios (tipo, ultimo)
     SELECT tipo, ultimo FROM jsonb_to_recordset($1::jsonb) AS r(tipo text, ultimo int)`,
    f.folios,
  );
  // Los ids se insertaron explícitos (1..n, como el simulado): las secuencias siguen desde ahí.
  await ejecutor.query(
    `SELECT setval(pg_get_serial_sequence('sucursales', 'id'), greatest((SELECT max(id) FROM sucursales), 1), (SELECT count(*) > 0 FROM sucursales)),
            setval(pg_get_serial_sequence('usuarios', 'id'),   greatest((SELECT max(id) FROM usuarios), 1),   (SELECT count(*) > 0 FROM usuarios))`,
  );
  return {
    sucursales: f.sucursales.length,
    usuarios: f.usuarios.length,
    productos: f.productos.length,
    existencias: f.existencias.length,
    pares: f.existencias.reduce((t, x) => t + x.pares, 0),
  };
}

/** Tablas de la aplicación (todas las de `public` salvo `migraciones`), para vaciarlas. */
export async function tablasDeLaAplicacion(ejecutor) {
  const { rows } = await ejecutor.query(
    `SELECT format('%I.%I', schemaname, tablename) AS tabla FROM pg_tables
      WHERE schemaname = 'public' AND tablename <> 'migraciones' ORDER BY tablename`,
  );
  return rows.map((r) => r.tabla);
}

/** bcrypt de CONTRASENA_SEMILLA con el mismo mensaje que el simulado si falta. */
export async function hashDeSemilla(contrasena = process.env.CONTRASENA_SEMILLA, costo = COSTO_BCRYPT_SEMILLA) {
  if (!contrasena) {
    throw new Error('Falta CONTRASENA_SEMILLA en el archivo .env: es la contraseña inicial de las cuentas semilla.');
  }
  const { default: bcrypt } = await import('bcrypt');
  return bcrypt.hash(contrasena, costo);
}

/**
 * Siembra con un cliente ya conectado, en UNA transacción. Si ya hay datos no hace nada, salvo
 * con `forzar` (vacía todo y vuelve a sembrar).
 * @returns {Promise<{ sembrada: boolean, conteos?: object }>}
 */
export async function sembrarBase(cliente, { forzar = false, semilla = leerSemilla(), hashContrasena } = {}) {
  const { rows } = await cliente.query(`SELECT to_regclass('public.folios') IS NOT NULL AS migrada`);
  if (!rows[0].migrada) throw new Error('La base no está migrada: ejecuta antes npm run db:migrar.');
  const hash = hashContrasena ?? (await hashDeSemilla());
  await cliente.query('BEGIN');
  try {
    const { rows: hay } = await cliente.query('SELECT EXISTS (SELECT 1 FROM sucursales) OR EXISTS (SELECT 1 FROM productos) AS hay');
    if (hay[0].hay && !forzar) {
      await cliente.query('ROLLBACK');
      return { sembrada: false };
    }
    if (forzar) {
      const tablas = await tablasDeLaAplicacion(cliente);
      await cliente.query(`TRUNCATE ${tablas.join(', ')} RESTART IDENTITY CASCADE`);
    }
    const conteos = await sembrar(cliente, { semilla, hashContrasena: hash });
    await cliente.query('COMMIT');
    return { sembrada: true, conteos };
  } catch (error) {
    await cliente.query('ROLLBACK').catch(() => {});
    throw error;
  }
}

export const describirConteos = (c) =>
  `${c.sucursales} sucursales, ${c.usuarios} usuarios, ${c.productos} productos, ${c.existencias} existencias (${c.pares} pares)`;

// ── Línea de comandos ──────────────────────────────────────────────────────────────────────
async function principal(argv) {
  await import('dotenv/config');
  const forzar = argv.includes('--forzar');
  if (forzar && process.env.NODE_ENV === 'production') {
    throw new Error('No se vacía la base con NODE_ENV=production (--forzar).');
  }
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error('Falta DATABASE_URL (en .env o en el entorno).');
  const { default: pg } = await import('pg');
  const cliente = new pg.Client({ connectionString: databaseUrl, options: '-c TimeZone=UTC -c client_encoding=UTF8' });
  await cliente.connect();
  try {
    const r = await sembrarBase(cliente, { forzar });
    if (r.sembrada) {
      console.log(`Semilla cargada: ${describirConteos(r.conteos)}.`);
      console.log('Cuentas semilla: admin, encargado y vendedor, con la contraseña de CONTRASENA_SEMILLA (temporal).');
    } else {
      console.log('La base ya tiene datos: no se sembró nada. Usa --forzar para vaciarla y volver a sembrar.');
    }
  } finally {
    await cliente.end();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  principal(process.argv.slice(2)).catch((error) => {
    console.error(`✖ ${error.message}`);
    process.exit(1);
  });
}
