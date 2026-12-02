/** Pruebas de la pantalla `frm_30_registrarCierre` (versión 1.7) con datos simulados (sin Bonita ni HubSpot). */
import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import Frm30RegistrarCierre from './Frm30RegistrarCierre.svelte';
import { ENTRADAS } from './generado/contrato';
import { PROPIEDADES_DEL_NEGOCIO } from './textos';
import { ERROR_DE_GRUPO, erroresDePantalla, esEnlaceValido } from './validacion';
import { CASO_EJEMPLO, CONTEXTO_EJEMPLO } from '$lib/preventa/ejemplo';
import { infraccionesAxe } from '$pruebas/axe';
import { SinTarea, TareaCompletada, ticketCerrado, type ContextoPreventa, type Precarga } from '$lib/preventa/contexto';

/** El caso tal como llega a la tarea 3: con la propuesta ya entregada. */
const CASO_ENTREGADO = {
  ...CASO_EJEMPLO,
  estado: 'entregadaAVentas',
  valoracionOperaciones: 'https://docs.example/valoracion',
  urlPptaPreventa: 'https://slides.example/propuesta-final',
  linkRepoPreventa: 'https://drive.example/carpeta',
  fechaPropuesta: '2026-11-25T15:00:00Z',
};

function conTicket(stage: string | null, deal: Record<string, string | null> = {}): ContextoPreventa {
  return {
    ...CONTEXTO_EJEMPLO,
    ticket: {
      ...CONTEXTO_EJEMPLO.ticket,
      properties: { ...CONTEXTO_EJEMPLO.ticket.properties, ...(stage ? { hs_pipeline_stage: stage } : {}) },
      estado: stage === '4' ? { id: '4', etiqueta: 'Closed' } : stage ? { id: stage, etiqueta: 'Entregado a ventas' } : null,
    },
    deal: { ...CONTEXTO_EJEMPLO.deal!, properties: { ...CONTEXTO_EJEMPLO.deal!.properties, ...deal } },
  };
}

const cargarCon = (hubspot: ContextoPreventa) => async (): Promise<Precarga> => ({ caso: CASO_ENTREGADO, hubspot });
const cargar = cargarCon(conTicket('1425810258'));
const BOTON = { name: 'Enviar cierre' };

async function pintar(enviar = vi.fn(async (_c: unknown) => undefined), carga = cargar) {
  const r = render(Frm30RegistrarCierre, { props: { enviar, cargar: carga } });
  await screen.findByRole('heading', { level: 1, name: /Automatizar la radicación/ });
  return { ...r, enviar };
}
const video = () => screen.getByLabelText('Link de video');
const documentacion = () => screen.getByLabelText('Link de documentación');

describe('pantalla frm_30_registrarCierre', () => {
  it('cabecera del diseño: migas, fase «Cierre», estado real «Entregado a ventas» y la tarjeta del formulario', async () => {
    const { container } = await pintar();
    expect(screen.getByRole('navigation', { name: 'Ruta' })).toHaveTextContent('Preventa / Registrar el cierre');
    expect(screen.getByTestId('fase')).toHaveTextContent('Cierre');
    expect(screen.getByTestId('estado-ticket')).toHaveTextContent('Entregado a ventas');
    expect(screen.getByTestId('estado-ticket')).toHaveAttribute('data-tono', 'curso');
    expect(screen.getByRole('heading', { level: 2, name: 'Registro del cierre' })).toBeInTheDocument();
    expect(container.querySelector('[data-panel="negocio"]')).not.toBeNull();
    // Sin aviso de ticket cerrado: el ticket está en «Entregado a ventas».
    expect(screen.queryByTestId('ticket-cerrado')).toBeNull();
  });

  it('muestra la propuesta entregada con sus enlaces (solo lectura, abren aparte)', async () => {
    await pintar();
    const tarjeta = screen.getByRole('region', { name: 'Propuesta entregada' });
    expect(tarjeta).toHaveTextContent('Valoración de operaciones');
    const enlace = screen.getByRole('link', { name: /slides\.example\/propuesta-fina/ });
    expect(enlace).toHaveAttribute('href', 'https://slides.example/propuesta-final');
    expect(enlace).toHaveAttribute('target', '_blank');
    expect(enlace).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('precarga los enlaces desde el Negocio (mapeo provisional) y el contador cuenta los válidos', async () => {
    const carga = cargarCon(
      conTicket('1425810258', { [PROPIEDADES_DEL_NEGOCIO.linkVideo]: 'https://video.example/v1', [PROPIEDADES_DEL_NEGOCIO.linkDocumentacion]: null }),
    );
    await pintar(undefined, carga);
    expect(video()).toHaveValue('https://video.example/v1');
    expect(documentacion()).toHaveValue('');
    expect(screen.getByText('1 de 2 enlaces')).toBeInTheDocument();
    await fireEvent.input(documentacion(), { target: { value: 'no es enlace' } });
    expect(screen.getByText('1 de 2 enlaces')).toBeInTheDocument();
    await fireEvent.input(documentacion(), { target: { value: 'https://docs.example/manual' } });
    expect(screen.getByText('2 de 2 enlaces')).toBeInTheDocument();
  });

  it('no se envía con los dos enlaces vacíos (espeja alMenosUnEnlace)', async () => {
    const { enviar } = await pintar();
    await fireEvent.click(screen.getByRole('button', BOTON));
    expect(enviar).not.toHaveBeenCalled();
    expect(screen.getByTestId('error-enlaces')).toHaveTextContent('Registra al menos un enlace');
    expect(video()).toHaveAttribute('aria-invalid', 'true');
    expect(video().getAttribute('aria-describedby')).toContain('error-enlaces');
    expect(video()).toHaveFocus();
  });

  it('rechaza un enlace que no es URL o que tiene espacios (espeja linkVideo_valido / linkDocumentacion_valido)', async () => {
    const { enviar } = await pintar();
    await fireEvent.input(video(), { target: { value: 'video del cierre' } });
    await fireEvent.click(screen.getByRole('button', BOTON));
    expect(enviar).not.toHaveBeenCalled();
    expect(screen.getByText(/enlace válido que empiece por http/)).toBeInTheDocument();
    await fireEvent.input(video(), { target: { value: 'https://video.example/v1' } });
    await fireEvent.input(documentacion(), { target: { value: 'https://docs.example/con espacio' } });
    await fireEvent.click(screen.getByRole('button', BOTON));
    expect(enviar).not.toHaveBeenCalled();
    expect(documentacion()).toHaveAttribute('aria-invalid', 'true');
  });

  it('solo con el video: envía los dos inputs (el vacío a null) y queda solo la vista «Enviado · Cierre registrado»', async () => {
    const { enviar, container } = await pintar();
    await fireEvent.input(video(), { target: { value: '  https://video.example/cierre  ' } });
    await fireEvent.click(screen.getByRole('button', BOTON));
    await waitFor(() => expect(enviar).toHaveBeenCalledOnce());
    const cuerpo = enviar.mock.calls[0][0] as Record<string, unknown>;
    expect(Object.keys(cuerpo).sort()).toEqual([...ENTRADAS].sort());
    expect(cuerpo).toEqual({ linkVideo: 'https://video.example/cierre', linkDocumentacion: null });
    const acuse = await screen.findByTestId('acuse-flotante');
    expect(acuse).toHaveAttribute('role', 'status');
    expect(acuse).toHaveTextContent('Cierre registrado');
    expect(screen.getByRole('heading', { name: 'Enviado · Cierre registrado' })).toBeInTheDocument();
    expect(screen.getByTestId('aviso-enviado')).toHaveTextContent('«Cerrado»');
    // Enviado: sin cabecera del caso, sin información del caso y sin formulario; la vista toma el foco.
    expect(screen.queryByTestId('fase')).toBeNull();
    expect(screen.queryByTestId('estado-ticket')).toBeNull();
    expect(container.querySelector('[data-panel="ticket"]')).toBeNull();
    expect(screen.queryByRole('button', BOTON)).toBeNull();
    expect(screen.queryByLabelText('Link de video')).toBeNull();
    await waitFor(() => expect(screen.getByTestId('aviso-enviado')).toHaveFocus());
    expect(screen.getByRole('link', { name: 'Ir a mi lista de tareas' })).toHaveAttribute('href', '/bonita/apps/hubspotBonita/portalTareas/');
  });

  it('solo con la documentación: el video va a null', async () => {
    const { enviar } = await pintar();
    await fireEvent.input(documentacion(), { target: { value: 'https://docs.example/manual' } });
    await fireEvent.click(screen.getByRole('button', BOTON));
    await waitFor(() => expect(enviar).toHaveBeenCalledOnce());
    expect(enviar.mock.calls[0][0]).toEqual({ linkVideo: null, linkDocumentacion: 'https://docs.example/manual' });
  });

  it('ticket ya cerrado en HubSpot: lo avisa y deja enviar igual', async () => {
    const { enviar } = await pintar(undefined, cargarCon(conTicket('4')));
    expect(screen.getByTestId('ticket-cerrado')).toHaveTextContent(
      'El ticket ya está cerrado en HubSpot; puedes registrar los enlaces igual.',
    );
    expect(screen.getByTestId('estado-ticket')).toHaveTextContent('Cerrado');
    expect(video()).toBeEnabled();
    await fireEvent.input(video(), { target: { value: 'https://video.example/v2' } });
    await fireEvent.click(screen.getByRole('button', BOTON));
    await waitFor(() => expect(enviar).toHaveBeenCalledOnce());
    expect(await screen.findByRole('heading', { name: 'Enviado · Cierre registrado' })).toBeInTheDocument();
  });

  it('un rechazo del motor se muestra y deja reintentar', async () => {
    const enviar = vi.fn(async (_c: unknown) => {
      throw new Error('Registre al menos un enlace: el de video o el de documentación');
    });
    await pintar(enviar);
    await fireEvent.input(video(), { target: { value: 'https://video.example/v1' } });
    await fireEvent.click(screen.getByRole('button', BOTON));
    expect(await screen.findByRole('alert')).toHaveTextContent('Registre al menos un enlace');
    expect(screen.getByRole('button', BOTON)).toBeEnabled();
  });

  it('axe: sin infracciones al abrir, con errores visibles y con el ticket ya cerrado', async () => {
    const { container, unmount } = await pintar();
    expect(await infraccionesAxe(container)).toEqual([]);
    await fireEvent.click(screen.getByRole('button', BOTON));
    expect(await infraccionesAxe(container)).toEqual([]);
    unmount();
    const otro = await pintar(undefined, cargarCon(conTicket('4')));
    expect(await infraccionesAxe(otro.container)).toEqual([]);
  }, 20_000);
});

describe('Frm30RegistrarCierre: sin tarea que trabajar', () => {
  it('abierta por la dirección general (sin id): guía a la lista de tareas', async () => {
    const { container } = render(Frm30RegistrarCierre, { props: { enviar: vi.fn(), cargar: () => Promise.reject(new SinTarea()) } });
    expect(
      await screen.findByRole('heading', { name: 'Abre la tarea desde el correo o desde tu lista de tareas' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Enviar/ })).toBeNull();
    expect(await infraccionesAxe(container)).toEqual([]);
  });

  it('tarea ya enviada: dice «Esta tarea ya se completó» y no ofrece el formulario', async () => {
    render(Frm30RegistrarCierre, { props: { enviar: vi.fn(), cargar: () => Promise.reject(new TareaCompletada()) } });
    expect(await screen.findByRole('heading', { name: 'Esta tarea ya se completó' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Enviar/ })).toBeNull();
  });
});

describe('frm30: reglas de validación (espejo del contrato ctr_30_registrarCierre)', () => {
  it('esEnlaceValido: http(s), con dominio y sin espacios', () => {
    expect(esEnlaceValido('https://video.example/v')).toBe(true);
    expect(esEnlaceValido('  http://docs.example/a  ')).toBe(true);
    expect(esEnlaceValido('HTTPS://DOCS.EXAMPLE/A')).toBe(true);
    expect(esEnlaceValido('ftp://docs.example/a')).toBe(false);
    expect(esEnlaceValido('docs.example/a')).toBe(false);
    expect(esEnlaceValido('https://docs.example/a b')).toBe(false);
    expect(esEnlaceValido('')).toBe(false);
    expect(esEnlaceValido(null)).toBe(false);
  });

  it('erroresDePantalla: grupo con los dos vacíos; por campo con un enlace inválido; nada con uno válido', () => {
    expect(Object.keys(erroresDePantalla({ linkVideo: null, linkDocumentacion: '  ' }))).toEqual([ERROR_DE_GRUPO]);
    expect(Object.keys(erroresDePantalla({ linkVideo: 'x', linkDocumentacion: null }))).toEqual(['linkVideo']);
    expect(erroresDePantalla({ linkVideo: null, linkDocumentacion: 'https://docs.example/m' })).toEqual({});
    expect(erroresDePantalla({ linkVideo: 'https://v.example/1', linkDocumentacion: 'https://docs.example/m' })).toEqual({});
  });

  it('ticketCerrado: por el estado real o, sin él, por hs_pipeline_stage', () => {
    expect(ticketCerrado(conTicket('4'))).toBe(true);
    expect(ticketCerrado(conTicket('1425810258'))).toBe(false);
    const sinEstado = { ...CONTEXTO_EJEMPLO, ticket: { ...CONTEXTO_EJEMPLO.ticket, estado: null, properties: { ...CONTEXTO_EJEMPLO.ticket.properties, hs_pipeline_stage: '4' } } };
    expect(ticketCerrado(sinEstado)).toBe(true);
    expect(ticketCerrado(null)).toBe(false);
  });
});
