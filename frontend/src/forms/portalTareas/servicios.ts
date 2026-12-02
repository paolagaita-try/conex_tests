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
  /** La foto de perfil: el icono del usuario en Bonita (`''` si no hay); guardarla la sube a Bonita. */
  leerFoto: typeof leerFoto;
  guardarFoto: typeof guardarFoto;
  recortarFoto: typeof recortarFoto;
  /** Tras cambiar la foto, el layout de la aplicación (ventana de arriba) vuelve a pedir su avatar. */
  refrescarLayout: (idUsuaria: string) => Promise<void>;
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

/**
 * El layout de Bonita pinta el avatar con el icono del usuario (`<img alt="Icono de usuario" src="../API/avatars/<id>">`)
 * y no se entera de que cambió: se le vuelve a pedir el icono a Bonita y se cambia la dirección de esa imagen. Sin
 * layout (página abierta sola) o sin acceso a él no pasa nada: se verá al recargar.
 */
export async function refrescarAvatarDelLayout(arriba: Window, idUsuaria: string): Promise<void> {
  try {
    if (arriba === window) return;
    const imgs = [...arriba.document.querySelectorAll<HTMLImageElement>('img')].filter((img) =>
      /API\/avatars\/|icon_user\.png/.test(img.getAttribute('src') ?? ''),
    );
    if (imgs.length === 0) return;
    const r = await fetch(`/bonita/API/identity/user/${encodeURIComponent(idUsuaria)}`, {
      credentials: 'include',
      cache: 'no-store',
    });
    const icono = r.ok ? ((await r.json()) as { icon?: string }).icon : undefined;
    if (!icono) return;
    const src = /^\.\.\/API\/avatars\//.test(icono) ? `/bonita/${icono.slice(3)}?v=${Date.now()}` : `/bonita/portal/${icono}`;
    imgs.forEach((img) => img.setAttribute('src', src));
  } catch {
    // Otra ventana u origen: se verá al recargar.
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
  refrescarLayout: (id) => refrescarAvatarDelLayout(ventanaDeArriba(), id),
  navegar: (url) => ventanaDeArriba().location.assign(url),
  ahora: () => new Date(),
};
