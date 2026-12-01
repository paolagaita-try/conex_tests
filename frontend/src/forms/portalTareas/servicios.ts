/**
 * Lo que el portal pide fuera (Bonita, la extensión de HubSpot, el navegador). Las pruebas lo sustituyen por dobles
 * (`servicios` de `PortalTareas`), así que la página nunca habla con la red ni con `localStorage` por su cuenta.
 */
import {
  cargarAbiertas,
  cargarComentarios,
  cargarRealizadas,
  cargarUsuaria,
  completarConHubspot,
  guardarFoto,
  leerFoto,
  publicarComentario,
  recortarFoto,
  type Tarea,
} from './datos';
import { cargarHistorial } from './historial';

export interface Servicios {
  usuaria: typeof cargarUsuaria;
  abiertas: typeof cargarAbiertas;
  realizadas: typeof cargarRealizadas;
  /** El caso (`Preventa`) y el resumen de HubSpot de cada tarea. */
  completar: (t: Tarea[]) => Promise<Tarea[]>;
  comentarios: typeof cargarComentarios;
  comentar: typeof publicarComentario;
  /** El historial del caso de una tarea realizada (`historial.ts`). */
  historial: (caseId: string, version: string, terminado: boolean) => ReturnType<typeof cargarHistorial>;
  /** La foto de perfil de este navegador (`''` si no hay). */
  leerFoto: typeof leerFoto;
  guardarFoto: typeof guardarFoto;
  recortarFoto: typeof recortarFoto;
  /** Navega la ventana de arriba (el layout de la aplicación): «Cerrar sesión». */
  navegar: (url: string) => void;
  ahora: () => Date;
}

function ventanaDeArriba(): Window {
  try {
    return window.top ?? window;
  } catch {
    return window;
  }
}

export const SERVICIOS_REALES: Servicios = {
  usuaria: cargarUsuaria,
  abiertas: cargarAbiertas,
  realizadas: cargarRealizadas,
  completar: (t) => completarConHubspot(t),
  comentarios: cargarComentarios,
  comentar: publicarComentario,
  historial: (caseId, version, terminado) => cargarHistorial(caseId, version, terminado),
  leerFoto,
  guardarFoto,
  recortarFoto,
  navegar: (url) => ventanaDeArriba().location.assign(url),
  ahora: () => new Date(),
};
