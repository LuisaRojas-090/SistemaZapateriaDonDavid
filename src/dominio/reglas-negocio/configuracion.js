// Valores configurables de docs/datos-semilla.json → configuracion (y catálogos).
// Se copian aquí porque el dominio no puede importar archivos JSON (también corre en el
// navegador). La prueba pruebas/unitarias/dominio/configuracion.test.js verifica que
// coinciden con la semilla: si cambias la semilla, cambia este archivo.

export const CONFIGURACION = Object.freeze({
  anticipoSugeridoPct: 15,
  anticipoMinimoPct: 10,
  plazoDias: 30,
  plazoMaximoDias: 60,
  maxParesPorApartado: 5,
  incumplimientosParaBloqueo: 2,
  stockCriticoMaxPares: 3,
  tallaMin: 18,
  tallaMax: 35,
  textoMinPct: 90,
  textoMaxPct: 130,
  textoPasoPct: 10,
});

export const CATEGORIAS = Object.freeze(['Casual', 'Trabajo', 'Vaquera', 'Guarache', 'Fútbol']);
export const GENEROS = Object.freeze(['Caballero', 'Dama', 'Unisex']);
export const MARCAS_SEMILLA = Object.freeze(['Yukon', 'Duran', 'Cheyenne', 'El Cubilete']);

/** Tallas del filtro público del catálogo (F6). */
export const TALLAS_FILTRO_CATALOGO = Object.freeze([22, 23, 24, 25, 26, 27, 28, 29, 30]);

/** Días que cuenta "Más vendidos" de la portada (6.13). */
export const DIAS_MAS_VENDIDOS = 30;
export const CANTIDAD_MAS_VENDIDOS = 3;

/** Zona horaria de la operación (fechas en pantalla y límites de "hoy"). */
export const ZONA_HORARIA = 'America/Mexico_City';
