// Arranque: lee el entorno, crea el contenedor (punto único de datos), monta la app,
// escucha el puerto e inicia las tareas programadas de los módulos.
import { leerEntorno } from './configuracion/entorno.js';
import { obtenerContenedor } from './configuracion/contenedor.js';
import { crearApp } from './app.js';
import { cargarTareas } from './presentacion/rutas/index.js';

try {
  const entorno = leerEntorno();
  const contenedor = await obtenerContenedor();
  const app = await crearApp({ contenedor, entorno });
  const servidor = app.listen(entorno.puerto, () => {
    console.log(`Zapatería Don David en http://localhost:${entorno.puerto} (datos: ${contenedor.modo}, ${entorno.nodeEnv})`);
  });
  const tareas = await cargarTareas({ contenedor, entorno });
  if (tareas.tareas.length) console.log(`Tareas programadas: ${tareas.tareas.join(', ')}`);

  const apagar = (senal) => {
    console.log(`${senal}: cerrando…`);
    tareas.detener();
    servidor.close(async () => {
      await contenedor.cerrar();
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10000).unref();
  };
  process.on('SIGINT', () => apagar('SIGINT'));
  process.on('SIGTERM', () => apagar('SIGTERM'));
} catch (error) {
  console.error(`No se pudo arrancar: ${error.message}`);
  process.exit(1);
}
