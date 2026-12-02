/**
 * Pestaña del navegador con la marca Trycore (decisión de la usuaria, 2026-12-02): título «Trycore» en vez del
 * «hubspot-bonita» que pone el layout de Bonita (es el nombre del proyecto, que el generador usa también como token de
 * la aplicación y de sus URLs, así que no se cambia ahí). Las pantallas viven en iframes del layout, del mismo origen:
 * se escribe el título de la ventana de arriba y se vigila por si el layout lo vuelve a poner. El icono lo da el tema
 * (`theme/icons/default/favicon.ico`) y, en el login, `login-preventa/favicon.ico`.
 */
export const TITULO_PESTANA = 'Trycore';

export function marcarPestana(ventana: Window = window): void {
  let arriba: Document;
  try {
    arriba = (ventana.top ?? ventana).document;
  } catch {
    arriba = ventana.document; // otro origen: solo la propia
  }
  const poner = () => {
    if (arriba.title !== TITULO_PESTANA) arriba.title = TITULO_PESTANA;
  };
  poner();
  const titulo = arriba.querySelector('title');
  if (titulo && typeof MutationObserver !== 'undefined') {
    new MutationObserver(poner).observe(titulo, { childList: true, characterData: true, subtree: true });
  }
}
