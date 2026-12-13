// Utilidades de los repositorios simulados (sin reglas de negocio).
export const mismo = (a, b) => a !== null && a !== undefined && b !== null && b !== undefined && String(a) === String(b);
export const enLista = (lista, valor) => !lista || lista.some((x) => mismo(x, valor));
export const tiempo = (iso) => (iso ? new Date(iso).getTime() : 0);
export const masRecientePrimero = (campoFecha, campoDesempate) => (a, b) =>
  tiempo(b[campoFecha]) - tiempo(a[campoFecha]) || String(b[campoDesempate]).localeCompare(String(a[campoDesempate]), 'en', { numeric: true });

export function reemplazar(lista, indice, nuevo) {
  lista[indice] = nuevo;
  return nuevo;
}

export function enRangoFechas(iso, desde, hasta) {
  const t = tiempo(iso);
  if (desde && t < tiempo(desde)) return false;
  if (hasta && t >= tiempo(hasta)) return false;
  return true;
}
