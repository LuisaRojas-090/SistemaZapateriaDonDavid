/* Script clásico y BLOQUEANTE para el <head> (antes de las hojas de estilo): aplica el tamaño de texto
   guardado antes de pintar, sin parpadeo. La CSP no permite scripts en línea, por eso es un archivo.
   Misma lógica que aplicarTamanoGuardado() de accesibilidad.js. Lo incluye componentes/recursos-cabeza.ejs. */
(function () {
  try {
    var v = parseInt(window.localStorage.getItem('dd.tamanoTexto'), 10);
    if (v >= 90 && v <= 130 && v % 10 === 0 && v !== 100) document.documentElement.style.fontSize = v + '%';
  } catch (e) { /* almacenamiento no disponible: 100 % */ }
})();
