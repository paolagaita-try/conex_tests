import { mount } from 'svelte';
import { marcarPestana } from '$lib/preventa/pestana';
// Los tokens de identidad visual: el tema de la Living Application los sobreescribe en runtime.
import '$lib/estilos/tokens.css';
// La marca del proyecto (nombre, logo, colores) es un parámetro del módulo: se aplica sobre los tokens.
import '$lib/estilos/marcaEnVivo';
// Embebida en una bandeja, la pantalla no repite su cabecera.
import '$lib/estilos/enMarco';
// Tema corporativo Trycore (sobre los tokens).
import '$lib/preventa/tema.css';
// Diseño definitivo de Preventa (1.6.1): tokens del Trycore Design System, Poppins y Karla.
import '$lib/preventa/disenio.css';
import { propsDeDemo } from '$lib/preventa/demo';
import Frm20DisenarPropuesta from './Frm20DisenarPropuesta.svelte';

marcarPestana();

const destino = document.getElementById('app');
if (!destino) throw new Error('No existe el contenedor #app');

export default mount(Frm20DisenarPropuesta, { target: destino, props: propsDeDemo() });
