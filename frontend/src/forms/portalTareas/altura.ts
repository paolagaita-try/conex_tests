/**
 * El marco del formulario crece hasta el alto de su contenido, para que la página tenga UNA sola barra de
 * desplazamiento (no la del portal más la del formulario). El formulario se sirve del mismo origen
 * (`/bonita/portal/form/…`), así que el portal puede medir su documento; si no puede (otro origen, sin
 * `ResizeObserver`), el marco se queda con el alto de la hoja de estilos y el formulario se desplaza dentro.
 *
 * Solo crece: un contenido con `min-height: 100vh` mide siempre al menos el marco, y encogerlo haría saltar la página.
 * Si el contenido crece cada vez que crece el marco (algo atado al alto de la ventana más un margen), se deja de
 * ajustar tras unas pocas vueltas en lugar de crecer sin fin.
 */

const MAXIMO_DE_VUELTAS = 12;
const VENTANA_MS = 3000;
const ALTO_MAXIMO = 20000;

export function altoDelContenido(marco: HTMLIFrameElement): { destroy(): void } {
  let observador: ResizeObserver | null = null;
  let vueltas = 0;
  let desde = 0;

  function medir(): void {
    let alto = 0;
    try {
      const doc = marco.contentDocument;
      if (!doc?.documentElement) return;
      alto = Math.max(doc.documentElement.scrollHeight, doc.body?.scrollHeight ?? 0);
    } catch {
      return; // otro origen: no se puede medir
    }
    const actual = marco.getBoundingClientRect().height;
    if (!alto || alto <= actual + 1 || alto > ALTO_MAXIMO) return;
    if (Date.now() - desde > VENTANA_MS) {
      vueltas = 0;
      desde = Date.now();
    }
    if (++vueltas > MAXIMO_DE_VUELTAS) {
      observador?.disconnect();
      return;
    }
    marco.style.height = `${Math.ceil(alto)}px`;
  }

  function alCargar(): void {
    observador?.disconnect();
    observador = null;
    marco.style.height = '';
    vueltas = 0;
    desde = Date.now();
    try {
      const doc = marco.contentDocument;
      if (doc?.documentElement && typeof ResizeObserver !== 'undefined') {
        observador = new ResizeObserver(medir);
        observador.observe(doc.documentElement);
        if (doc.body) observador.observe(doc.body);
      }
    } catch {
      // otro origen: el marco conserva su alto de hoja de estilos
    }
    medir();
  }

  marco.addEventListener('load', alCargar);
  return {
    destroy() {
      marco.removeEventListener('load', alCargar);
      observador?.disconnect();
    },
  };
}
