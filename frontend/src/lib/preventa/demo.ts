/** Solo en desarrollo (`vite`): `?demo=1` pinta la pantalla con datos simulados, para capturas y revisión. */
import { CASO_EJEMPLO, CONTEXTO_EJEMPLO } from './ejemplo';
import { SinTarea, TareaCompletada, type Precarga } from './contexto';

export function propsDeDemo(): Record<string, unknown> {
  if (!import.meta.env.DEV || !new URLSearchParams(location.search).has('demo')) return {};
  const etapa = new URLSearchParams(location.search).get('estado');
  // `&entrada=completada` o `&entrada=sinTarea`: la tarjeta de cierre, para revisarla contra el diseño.
  const entrada = new URLSearchParams(location.search).get('entrada');
  return {
    cargar: async (): Promise<Precarga> => {
      if (entrada === 'completada') throw new TareaCompletada();
      if (entrada === 'sinTarea') throw new SinTarea();
      return { caso: CASO_EJEMPLO, hubspot: CONTEXTO_EJEMPLO };
    },
    marcar: async () => ({ stage: '2', cambiado: true }),
    enviar: async () => {
      await new Promise((r) => setTimeout(r, 400));
      if (etapa === 'error') throw new Error('Simulación: el motor rechazó el contrato.');
    },
  };
}
