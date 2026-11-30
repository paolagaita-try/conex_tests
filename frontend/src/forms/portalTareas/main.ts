import { mount } from 'svelte';
// Las fuentes del diseño (Poppins y Karla, empaquetadas con la página).
import './fuentes.css';
import PortalTareas from './PortalTareas.svelte';

// El portal tiene su propio diseño (menú lateral vino, cabecera blanca): no carga los tokens ni la marca de los
// formularios. Tampoco `enMarco`: es la página de inicio de la aplicación, no una pantalla embebida en una bandeja.
const destino = document.getElementById('app');
if (!destino) throw new Error('No existe el contenedor #app');

export default mount(PortalTareas, { target: destino });
