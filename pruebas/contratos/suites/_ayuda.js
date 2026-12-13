// Ayudas compartidas por las suites de contrato.
import assert from 'node:assert/strict';

/** Crea una infraestructura nueva, ejecuta la prueba y la cierra. */
export async function conInfra(crearInfra, prueba) {
  const infra = await crearInfra();
  try {
    return await prueba(infra);
  } finally {
    await infra.cerrar?.();
  }
}

/** Ids de las sucursales de la semilla por nombre. */
export async function idsSemilla(repos) {
  const lista = await repos.sucursales.listar();
  const id = (nombre) => lista.find((s) => s.nombre === nombre).id;
  return { donDavid: id('Don David'), elInge: id('El Inge'), herVaz: id('Her-Vaz') };
}

export async function rechazaCon(promesa, tipo, verificar = () => true) {
  await assert.rejects(promesa, (e) => {
    assert.equal(e.tipo, tipo, `se esperaba error ${tipo} y llegó ${e.tipo}: ${e.message}`);
    return verificar(e) !== false;
  });
}

export const UUID = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
