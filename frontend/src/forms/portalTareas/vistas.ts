/** Las vistas del portal (menú lateral) y las pestañas del panel de una tarea, con sus textos del diseño. */

export type Seccion = 'inicio' | 'mis' | 'porvencer' | 'realizadas';
export type Pestana = 'form' | 'comments' | 'global';

export const TITULOS: Readonly<Record<Seccion, string>> = {
  inicio: 'Inicio',
  mis: 'Mis tareas',
  porvencer: 'Por vencer',
  realizadas: 'Tareas realizadas',
};

export const PESTANAS: readonly (readonly [Pestana, string])[] = [
  ['form', 'Formulario'],
  ['comments', 'Comentarios'],
  ['global', 'Vista global'],
];

/** Con el menú abierto en una pantalla estrecha, el menú tapa el contenido: al elegir, se pliega. */
export const ANCHO_MOVIL = 640;
