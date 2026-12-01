/** Pruebas de la vista del caso `frm_overview` con datos simulados. */
import { render, screen, waitFor } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import FrmOverview from './FrmOverview.svelte';
import { CASO_EJEMPLO, CONTEXTO_EJEMPLO } from '$lib/preventa/ejemplo';
import { infraccionesAxe } from '$pruebas/axe';

const cargar = async () => ({ caso: CASO_EJEMPLO, hubspot: CONTEXTO_EJEMPLO });
const conCaso = (c: Record<string, unknown>) => async () => ({ caso: { ...CASO_EJEMPLO, ...c }, hubspot: CONTEXTO_EJEMPLO });

/** Caso de la 1.7 ya cerrado: con los artefactos, la entrega y los enlaces del cierre. */
const CERRADA = {
  estado: 'cerrada',
  fechaPropuesta: '2026-11-25T15:00:00Z',
  fechaEntrega: '2026-11-25T15:01:00Z',
  fechaCierre: '2026-12-01T16:00:00Z',
  linkVideo: 'https://video.example/cierre',
  linkDocumentacion: 'https://docs.example/manual',
};

describe('vista del caso frm_overview', () => {
  it('pinta la línea de tiempo con el estado de cada hito', async () => {
    const { container } = render(FrmOverview, { props: { cargar } });
    await screen.findByText('Ticket creado en HubSpot');
    expect(screen.getByText('Viable: pasa a diseño')).toBeInTheDocument();
    expect(container.querySelector('[data-estado="actual"]')).toHaveTextContent('Diseño de la propuesta');
    // 1.7: tras el diseño, la entrega a ventas y el registro del cierre (pendientes).
    expect(screen.getByText('Entrega a ventas')).toBeInTheDocument();
    expect(screen.getByText('Registro del cierre')).toBeInTheDocument();
  });

  it('un caso no viable no muestra el diseño ni el cierre', async () => {
    render(FrmOverview, { props: { cargar: conCaso({ resultadoValidacion: 'no_viable' }) } });
    expect(await screen.findByText('No viable: cerrado por viabilidad')).toBeInTheDocument();
    expect(screen.queryByText('Diseño de la propuesta')).toBeNull();
    expect(screen.queryByText('Registro del cierre')).toBeNull();
  });

  it('caso cerrado (1.7): hito de cierre completado con su fecha y los enlaces de video y documentación', async () => {
    const abierto = vi.fn(async () => true);
    const { container } = render(FrmOverview, { props: { cargar: conCaso(CERRADA), abierto } });
    await screen.findByText('Registro del cierre');
    const hitos = [...container.querySelectorAll('.linea > li')];
    expect(hitos.map((h) => h.getAttribute('data-estado'))).toEqual(['hecho', 'hecho', 'hecho', 'hecho', 'hecho', 'hecho']);
    expect(hitos[5]).toHaveTextContent('Ticket cerrado en HubSpot');
    expect(hitos[5].querySelector('time')).toHaveAttribute('datetime', '2026-12-01T16:00:00Z');
    const enlaces = screen.getByTestId('enlaces-cierre');
    expect(screen.getByRole('link', { name: 'https://video.example/cierre' })).toHaveAttribute('target', '_blank');
    expect(enlaces).toHaveTextContent('Video:');
    expect(enlaces).toHaveTextContent('Documentación:');
    expect(screen.getByRole('link', { name: 'https://docs.example/manual' })).toHaveAttribute('rel', 'noopener noreferrer');
    // Solo se pregunta al motor con el caso en «Entregado a ventas».
    expect(abierto).not.toHaveBeenCalled();
  });

  it('solo con un enlace: muestra solo ese', async () => {
    render(FrmOverview, { props: { cargar: conCaso({ ...CERRADA, linkVideo: null }) } });
    await screen.findByText('Registro del cierre');
    expect(screen.getByTestId('enlaces-cierre')).not.toHaveTextContent('Video:');
    expect(screen.getByTestId('enlaces-cierre')).toHaveTextContent('Documentación:');
  });

  it('«Entregado a ventas» con el caso abierto (1.7): el cierre es la etapa en curso', async () => {
    const abierto = vi.fn(async () => true);
    const { container } = render(FrmOverview, {
      props: { cargar: conCaso({ estado: 'entregadaAVentas', fechaPropuesta: '2026-11-25T15:00:00Z', fechaEntrega: '2026-11-25T15:01:00Z' }), abierto },
    });
    await waitFor(() => expect(abierto).toHaveBeenCalledOnce());
    await screen.findByText('Registro del cierre');
    expect(container.querySelector('[data-estado="actual"]')).toHaveTextContent('En curso: falta registrar los enlaces');
  });

  it('«Entregado a ventas» con el caso ya terminado (1.6): termina ahí, sin cierre pendiente', async () => {
    const abierto = vi.fn(async () => false);
    const { container } = render(FrmOverview, {
      props: { cargar: conCaso({ estado: 'entregadaAVentas', fechaPropuesta: '2026-11-25T15:00:00Z', fechaEntrega: '2026-11-25T15:01:00Z' }), abierto },
    });
    expect(await screen.findByText(/el caso terminó aquí \(versión anterior a la 1\.7/)).toBeInTheDocument();
    expect(screen.queryByText('Registro del cierre')).toBeNull();
    expect(container.querySelector('[data-estado="actual"]')).toBeNull();
  });

  it('axe: sin infracciones de accesibilidad (también con los enlaces del cierre)', async () => {
    const { container, unmount } = render(FrmOverview, { props: { cargar } });
    await screen.findByText('Ticket creado en HubSpot');
    expect(await infraccionesAxe(container)).toEqual([]);
    unmount();
    const otra = render(FrmOverview, { props: { cargar: conCaso(CERRADA) } });
    await screen.findByText('Registro del cierre');
    expect(await infraccionesAxe(otra.container)).toEqual([]);
  });
});
