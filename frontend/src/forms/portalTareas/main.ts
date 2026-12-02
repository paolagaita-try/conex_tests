import { mount } from 'svelte';
import { marcarPestana } from '$lib/preventa/pestana';
// Las fuentes del diseño (Poppins y Karla, empaquetadas con la página).
import './fuentes.css';
import PortalTareas from './PortalTareas.svelte';

// El portal tiene su propio diseño («Ofelia Inicio»: menú lateral blanco, `portal.css`): no carga los tokens ni la marca
// de los formularios. Tampoco `enMarco`: es la página de inicio de la aplicación, no una pantalla embebida en una bandeja.
// Sin la barra de Bonita: el portal trae su propia cabecera. La regla equivalente vive en el tema, pero el tema se
// cachea hasta 10 h en el navegador; por eso el propio portal, que comparte origen con el layout, oculta la barra
// del documento padre mientras está abierto y la devuelve al salir (los formularios abiertos solos la conservan).
const ID_ESTILO = 'portal-tareas-sin-barra';
function documentoDelLayout(): Document | null {
  try {
    const padre = window.parent;
    return padre && padre !== window ? padre.document : null;
  } catch {
    return null; // otro origen: no se toca
  }
}
const layout = documentoDelLayout();
if (layout && !layout.getElementById(ID_ESTILO)) {
  const estilo = layout.createElement('style');
  estilo.id = ID_ESTILO;
  estilo.textContent = '.layout-header,.navbar-inverse{display:none!important}';
  layout.head.appendChild(estilo);
}
window.addEventListener('pagehide', () => layout?.getElementById(ID_ESTILO)?.remove());

marcarPestana();

const destino = document.getElementById('app');
if (!destino) throw new Error('No existe el contenedor #app');

export default mount(PortalTareas, { target: destino });
