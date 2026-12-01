/** Solo en desarrollo (`vite`): `?demo=1` pinta la pantalla con datos simulados, para capturas y revisión. */
import { CASO_EJEMPLO, CONTEXTO_EJEMPLO } from './ejemplo';
import { ETAPAS_TICKET, SinTarea, TareaCompletada, type Precarga } from './contexto';

export function propsDeDemo(): Record<string, unknown> {
  if (!import.meta.env.DEV || !new URLSearchParams(location.search).has('demo')) return {};
  const etapa = new URLSearchParams(location.search).get('estado');
  // `&entrada=completada` o `&entrada=sinTarea`: la tarjeta de cierre, para revisarla contra el diseño.
  const entrada = new URLSearchParams(location.search).get('entrada');
  // `&stage=1`: el ticket en «Solicitud recibida», para ver el aviso «Iniciar validación» de frm10.
  const stage = new URLSearchParams(location.search).get('stage');
  const hubspot =
    stage && ETAPAS_TICKET[stage]
      ? {
          ...CONTEXTO_EJEMPLO,
          ticket: {
            ...CONTEXTO_EJEMPLO.ticket,
            properties: { ...CONTEXTO_EJEMPLO.ticket.properties, hs_pipeline_stage: stage },
            estado: { id: stage, etiqueta: ETAPAS_TICKET[stage] },
          },
        }
      : CONTEXTO_EJEMPLO;
  return {
    cargar: async (): Promise<Precarga> => {
      if (entrada === 'completada') throw new TareaCompletada();
      if (entrada === 'sinTarea') throw new SinTarea();
      return { caso: CASO_EJEMPLO, hubspot };
    },
    marcar: async () => ({ stage: '2', cambiado: true }),
    // frm20: los adjuntos no se suben de verdad en la demo.
    subir: async (f: File) => ({ filename: f.name, tempPath: `demo_${f.name}`, contentType: f.type || 'application/octet-stream' }),
    enviar: async () => {
      await new Promise((r) => setTimeout(r, 400));
      if (etapa === 'error') throw new Error('Simulación: el motor rechazó el contrato.');
    },
  };
}
