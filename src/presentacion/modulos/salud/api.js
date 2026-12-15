// GET /api/v1/salud (agente backend/09, SC-04) → { estado, baseDatos, version, modo }.
// 200 si la base responde; 503 si no responde o tarda más de TIEMPO_MAXIMO_MS (el balanceador
// no debe quedarse esperando a un pool bloqueado). Sin sesión y sin caché.
// La monta el cargador (rutas/index.js) siempre y antes que los demás módulos, aun con otra carpeta de
// módulos en las pruebas (propuesta SC-04); por eso el cargador omite la carpeta `salud` al recorrerlas.
export const TIEMPO_MAXIMO_MS = 2000;

/** true si `verificarConexion()` responde true antes del tiempo máximo; nunca lanza. */
export async function baseResponde(contenedor, tiempoMaximoMs = TIEMPO_MAXIMO_MS) {
  let temporizador;
  const limite = new Promise((resolver) => {
    temporizador = setTimeout(() => resolver(false), tiempoMaximoMs);
    temporizador.unref?.();
  });
  try {
    return Boolean(await Promise.race([Promise.resolve().then(() => contenedor.verificarConexion()), limite]));
  } catch {
    return false;
  } finally {
    clearTimeout(temporizador);
  }
}

export default function rutasApiSalud(router, { contenedor, entorno }) {
  router.get('/salud', async (req, res) => {
    const ok = await baseResponde(contenedor);
    res
      .status(ok ? 200 : 503)
      .set('Cache-Control', 'no-store')
      .json({ estado: ok ? 'ok' : 'degradado', baseDatos: ok ? 'ok' : 'error', version: entorno.version, modo: contenedor.modo ?? entorno.modoDatos });
  });
}
