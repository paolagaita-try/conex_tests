/** Pruebas de la pantalla `frm_10_validarSolicitud` con datos simulados (sin Bonita ni HubSpot). */
import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import Frm10ValidarSolicitud from './Frm10ValidarSolicitud.svelte';
import { ENTRADAS, type CuerpoDelContrato } from './generado/contrato';
import { CONCEPTOS_VIABLE, erroresDePantalla } from './validacion';
import { CASO_EJEMPLO, CONTEXTO_EJEMPLO } from '$lib/preventa/ejemplo';
import { infraccionesAxe } from '$pruebas/axe';
import { SinTarea, TareaCompletada } from '$lib/preventa/contexto';

const cargar = vi.fn(async () => ({ caso: CASO_EJEMPLO, hubspot: CONTEXTO_EJEMPLO }));
const BOTON = { name: 'Enviar validación' };

async function pintar(enviar = vi.fn(async (_c: unknown) => undefined)) {
  const r = render(Frm10ValidarSolicitud, { props: { enviar, cargar } });
  await screen.findByRole('heading', { level: 1, name: /Automatizar la radicación/ });
  return { ...r, enviar };
}

describe('pantalla frm_10_validarSolicitud', () => {
  it('pinta el encabezado y los paneles de solo lectura con la precarga', async () => {
    const { container } = await pintar();
    // Diseño 1.7: migas «Preventa / <tarea>», pastilla de la fase y las cuatro tarjetitas.
    expect(screen.getByRole('navigation', { name: 'Ruta' })).toHaveTextContent('Preventa / Validar la solicitud');
    expect(screen.getByTestId('fase')).toHaveTextContent('Validación');
    const resumen = screen.getByRole('list', { name: 'Resumen del ticket' });
    expect(resumen).toHaveTextContent(/Ticket\s*#4821/);
    expect(resumen).toHaveTextContent(/Prioridad\s*Alta/);
    // La consultora es la propietaria del ticket en HubSpot.
    expect(resumen).toHaveTextContent(/Consultora\s*Laura Preventa/);
    expect(screen.getByRole('heading', { level: 2, name: 'Validación de la solicitud' })).toBeInTheDocument();
    for (const p of ['ticket', 'negocio', 'empresa', 'contactos', 'comercial']) {
      expect(container.querySelector(`[data-panel="${p}"]`), p).not.toBeNull();
    }
    expect(screen.getByText('mariana.rios@acme.example')).toBeInTheDocument();
  });

  it('explica qué pasa con cada resultado', async () => {
    await pintar();
    expect(screen.getByText(/pasa a Diseño de la propuesta/)).toBeInTheDocument();
    expect(screen.getByText(/En espera información del lead/)).toBeInTheDocument();
    expect(screen.getByText(/cerrado por viabilidad/)).toBeInTheDocument();
  });

  it('no envía sin resultado ni nota, y marca los errores', async () => {
    const { enviar } = await pintar();
    await fireEvent.click(screen.getByRole('button', BOTON));
    expect(enviar).not.toHaveBeenCalled();
    expect(screen.getByText('Elija el resultado de la validación.')).toBeInTheDocument();
    expect(screen.getByText('La nota de validación es obligatoria.')).toBeInTheDocument();
  });

  it('con «viable» exige el concepto; con «bloqueado» no hay selector y se envía sin concepto', async () => {
    const { enviar } = await pintar();
    await fireEvent.click(screen.getByRole('radio', { name: /^Viable/ }));
    await fireEvent.input(screen.getByRole('textbox', { name: /Nota de validación/ }), { target: { value: 'ok' } });
    await fireEvent.click(screen.getByRole('button', BOTON));
    expect(enviar).not.toHaveBeenCalled();
    expect(screen.getByText(/Si la solicitud es viable, el concepto debe ser/)).toBeInTheDocument();
    await fireEvent.click(screen.getByRole('radio', { name: /^Bloqueado/ }));
    expect(screen.queryByRole('combobox', { name: /Concepto de viabilidad/ })).toBeNull();
    expect(await screen.findByTestId('concepto-fijado')).toHaveTextContent('Requiere más información');
    await fireEvent.click(screen.getByRole('button', BOTON));
    await waitFor(() => expect(enviar).toHaveBeenCalledOnce());
    expect(enviar.mock.calls[0][0]).toEqual({
      resultado: 'bloqueado',
      conceptoViabilidad: null,
      notaValidacion: 'ok',
      supuestos: null,
    });
  });

  it('con «viable» el selector ofrece solo «Aprobado (Viable)» y «Aprobado con Condiciones»', async () => {
    await pintar();
    expect(screen.queryByRole('combobox', { name: /Concepto de viabilidad/ })).toBeNull();
    await fireEvent.click(screen.getByRole('radio', { name: /^Viable/ }));
    const selector = (await screen.findByRole('combobox', { name: /Concepto de viabilidad/ })) as HTMLSelectElement;
    const opciones = [...selector.options].map((o) => o.value).filter((v) => v !== '');
    expect(opciones).toEqual(['Aprobado (Viable)', 'Aprobado con Condiciones']);
    expect([...CONCEPTOS_VIABLE]).toEqual(opciones);
  });

  it('envía viable con «Aprobado (Viable)» y todas las entradas del contrato', async () => {
    const { enviar } = await pintar();
    await fireEvent.click(screen.getByRole('radio', { name: /^Viable/ }));
    await fireEvent.change(await screen.findByRole('combobox', { name: /Concepto de viabilidad/ }), {
      target: { value: 'Aprobado (Viable)' },
    });
    await fireEvent.input(screen.getByRole('textbox', { name: /Nota de validación/ }), { target: { value: 'Requerimiento claro' } });
    await fireEvent.click(screen.getByRole('button', BOTON));
    await waitFor(() => expect(enviar).toHaveBeenCalledOnce());
    const cuerpo = enviar.mock.calls[0][0] as Record<string, unknown>;
    expect(Object.keys(cuerpo).sort()).toEqual([...ENTRADAS].sort());
    expect(cuerpo).toEqual({
      resultado: 'viable',
      conceptoViabilidad: 'Aprobado (Viable)',
      notaValidacion: 'Requerimiento claro',
      supuestos: null,
    });
    // El acuse es un aviso flotante visible, anunciado y con el foco (demo v1.5: «después de enviar no sale nada»).
    const acuse = await screen.findByTestId('acuse-flotante');
    expect(acuse).toHaveAttribute('role', 'status');
    expect(acuse).toHaveTextContent('Solicitud validada · pasa a Diseño de la propuesta');
    // La vista «enviado» sustituye a la información y al formulario, con lo que pasa ahora y el foco.
    expect(screen.getByRole('heading', { name: 'Enviado · Viable' })).toBeInTheDocument();
    expect(screen.getByTestId('aviso-enviado')).toHaveTextContent('La solicitud pasa a Diseño de la propuesta.');
    // Enviada: sin la cabecera del caso (fase y tarjetas), solo la vista «enviado» centrada.
    expect(screen.queryByTestId('fase')).toBeNull();
    expect(screen.queryByTestId('estado-ticket')).toBeNull();
    await waitFor(() => expect(screen.getByTestId('aviso-enviado')).toHaveFocus());
    expect(screen.getByRole('link', { name: 'Ir a mi lista de tareas' })).toHaveAttribute('href', '/bonita/apps/hubspotBonita/portalTareas/');
    // No se puede volver a enviar: el formulario ya no está.
    expect(screen.queryByRole('button', BOTON)).toBeNull();
    expect(screen.queryAllByRole('radio')).toHaveLength(0);
    expect(screen.queryByRole('textbox', { name: /Nota de validación/ })).toBeNull();
    expect(enviar).toHaveBeenCalledOnce();
  });

  it('«Aprobado con Condiciones» sin condiciones no se envía; con condiciones sí', async () => {
    const { enviar } = await pintar();
    await fireEvent.click(screen.getByRole('radio', { name: /^Viable/ }));
    await fireEvent.change(await screen.findByRole('combobox', { name: /Concepto de viabilidad/ }), {
      target: { value: 'Aprobado con Condiciones' },
    });
    await fireEvent.input(screen.getByRole('textbox', { name: /Nota de validación/ }), { target: { value: 'Revisado con el comercial' } });
    const condiciones = await screen.findByRole('textbox', { name: /^Condiciones/ });
    expect(condiciones).toHaveAttribute('aria-required', 'true');
    await fireEvent.click(screen.getByRole('button', BOTON));
    expect(enviar).not.toHaveBeenCalled();
    expect(screen.getByText(/escriba las condiciones/)).toBeInTheDocument();
    await fireEvent.input(condiciones, { target: { value: 'Entrega del volumen real' } });
    await fireEvent.click(screen.getByRole('button', BOTON));
    await waitFor(() => expect(enviar).toHaveBeenCalledOnce());
    expect(enviar.mock.calls[0][0]).toEqual({
      resultado: 'viable',
      conceptoViabilidad: 'Aprobado con Condiciones',
      notaValidacion: 'Revisado con el comercial',
      supuestos: 'Entrega del volumen real',
    });
  });

  it('«no viable» no muestra selector: el proceso fija «No Viable (Rechazado)» y se envía no_viable sin concepto', async () => {
    const { enviar } = await pintar();
    await fireEvent.click(screen.getByRole('radio', { name: /^Viable/ }));
    await fireEvent.change(await screen.findByRole('combobox', { name: /Concepto de viabilidad/ }), {
      target: { value: 'Aprobado (Viable)' },
    });
    await fireEvent.click(screen.getByRole('radio', { name: /^No viable/ }));
    expect(screen.queryByRole('combobox', { name: /Concepto de viabilidad/ })).toBeNull();
    expect(await screen.findByTestId('concepto-fijado')).toHaveTextContent('No Viable (Rechazado)');
    await fireEvent.input(screen.getByRole('textbox', { name: /Nota de validación/ }), { target: { value: 'Fuera de oferta' } });
    await fireEvent.click(screen.getByRole('button', BOTON));
    await waitFor(() => expect(enviar).toHaveBeenCalledOnce());
    expect(enviar.mock.calls[0][0]).toEqual({
      resultado: 'no_viable',
      conceptoViabilidad: null,
      notaValidacion: 'Fuera de oferta',
      supuestos: null,
    });
  });

  it('muestra el error del motor', async () => {
    await pintar(
      vi.fn(async () => {
        throw new Error('Contrato rechazado');
      }),
    );
    await fireEvent.click(screen.getByRole('radio', { name: /^Bloqueado/ }));
    await fireEvent.input(screen.getByRole('textbox', { name: /Nota de validación/ }), { target: { value: 'x' } });
    await fireEvent.click(screen.getByRole('button', BOTON));
    expect(await screen.findByRole('alert')).toHaveTextContent('Contrato rechazado');
  });

  it('si la precarga falla lo dice y no deja enviar', async () => {
    render(Frm10ValidarSolicitud, {
      props: { enviar: vi.fn(), cargar: () => Promise.reject(new Error('HubSpot no responde')) },
    });
    expect(await screen.findByText(/HubSpot no responde/)).toBeInTheDocument();
    expect(screen.getByRole('button', BOTON)).toBeDisabled();
  });

  it('axe: sin infracciones de accesibilidad (al abrir, con «viable» + condiciones y con «bloqueado»)', async () => {
    const { container } = await pintar();
    expect(await infraccionesAxe(container)).toEqual([]);
    await fireEvent.click(screen.getByRole('radio', { name: /^Viable/ }));
    await fireEvent.change(await screen.findByRole('combobox', { name: /Concepto de viabilidad/ }), {
      target: { value: 'Aprobado con Condiciones' },
    });
    await fireEvent.click(screen.getByRole('button', BOTON));
    expect(await infraccionesAxe(container)).toEqual([]);
    await fireEvent.click(screen.getByRole('radio', { name: /^Bloqueado/ }));
    expect(await infraccionesAxe(container)).toEqual([]);
  }, 15_000); // axe sobre el DOM completo tarda más con toda la suite en paralelo
});

describe('validación de frm_10_validarSolicitud (espeja las constraints del contrato)', () => {
  const base: CuerpoDelContrato = { resultado: 'viable', conceptoViabilidad: 'Aprobado (Viable)', notaValidacion: 'n', supuestos: null };
  it('«viable» acepta solo «Aprobado (Viable)» y «Aprobado con Condiciones» (conceptoViabilidad_viable)', () => {
    expect(erroresDePantalla(base)).toEqual({});
    expect(erroresDePantalla({ ...base, conceptoViabilidad: 'Aprobado con Condiciones', supuestos: 'c' })).toEqual({});
    for (const c of ['Requiere más información', 'No Viable (Rechazado)', '', null, 'aprobado (viable)', 'Viable con DocFly']) {
      expect(erroresDePantalla({ ...base, conceptoViabilidad: c }).conceptoViabilidad).toMatch(/Si la solicitud es viable/);
    }
  });
  it('«Aprobado con Condiciones» exige las condiciones (supuestos_siCondiciones)', () => {
    for (const s of [null, '', '   ']) {
      expect(erroresDePantalla({ ...base, conceptoViabilidad: 'Aprobado con Condiciones', supuestos: s }).supuestos).toMatch(/condiciones/);
    }
  });
  it('«bloqueado» admite vacío o «Requiere más información» (conceptoViabilidad_bloqueado)', () => {
    const b = { ...base, resultado: 'bloqueado' };
    expect(erroresDePantalla({ ...b, conceptoViabilidad: null })).toEqual({});
    expect(erroresDePantalla({ ...b, conceptoViabilidad: 'Requiere más información' })).toEqual({});
    expect(erroresDePantalla({ ...b, conceptoViabilidad: 'Aprobado (Viable)' }).conceptoViabilidad).toMatch(/Requiere más información/);
  });
  it('«no viable» admite vacío o «No Viable (Rechazado)» (conceptoViabilidad_noViable)', () => {
    const n = { ...base, resultado: 'no_viable' };
    expect(erroresDePantalla({ ...n, conceptoViabilidad: null })).toEqual({});
    expect(erroresDePantalla({ ...n, conceptoViabilidad: 'No Viable (Rechazado)' })).toEqual({});
    expect(erroresDePantalla({ ...n, conceptoViabilidad: 'Requiere más información' }).conceptoViabilidad).toMatch(/No Viable \(Rechazado\)/);
  });
  it('rechaza el antiguo valor «no viable» con espacio (el contrato espera no_viable)', () => {
    expect(erroresDePantalla({ ...base, resultado: 'no viable', conceptoViabilidad: null }).resultado).toBeDefined();
  });
});

describe('Frm10ValidarSolicitud: sin tarea que trabajar (demo v1.5)', () => {
  it('abierta por la dirección general (sin id): guía a la lista de tareas en vez de un error de HubSpot', async () => {
    const { container } = render(Frm10ValidarSolicitud, { props: { enviar: vi.fn(), cargar: () => Promise.reject(new SinTarea()) } });
    expect(
      await screen.findByRole('heading', { name: 'Abre la tarea desde el correo o desde tu lista de tareas' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ir a mi lista de tareas' })).toHaveAttribute('target', '_top');
    expect(screen.queryByText(/No se pudo cargar la información de HubSpot/)).toBeNull();
    expect(screen.queryByRole('button', { name: /^Enviar/ })).toBeNull();
    expect(await infraccionesAxe(container)).toEqual([]);
  });

  it('tarea ya enviada: dice «Esta tarea ya se completó» y no ofrece el formulario', async () => {
    render(Frm10ValidarSolicitud, { props: { enviar: vi.fn(), cargar: () => Promise.reject(new TareaCompletada()) } });
    expect(await screen.findByRole('heading', { name: 'Esta tarea ya se completó' })).toBeInTheDocument();
    expect(screen.queryByText(/Sin los datos del caso no se puede enviar/)).toBeNull();
    expect(screen.queryByRole('button', { name: /^Enviar/ })).toBeNull();
  });
});

describe('Frm10ValidarSolicitud: estado real del ticket e «Iniciar validación» (1.7)', () => {
  const conEstado = (estado: { id: string; etiqueta: string } | null, comercialCreadorNombre: string | null = null) =>
    vi.fn(async () => ({
      caso: CASO_EJEMPLO,
      hubspot: {
        ...CONTEXTO_EJEMPLO,
        ticket: {
          ...CONTEXTO_EJEMPLO.ticket,
          properties: { ...CONTEXTO_EJEMPLO.ticket.properties, comercial_creador: '89450376' },
          estado,
          comercialCreadorNombre,
        },
      },
    }));
  const RECIBIDA = { id: '1', etiqueta: 'Solicitud recibida' };
  const INICIAR = { name: 'Iniciar validación' };

  it('ESTADO muestra el estado real del ticket en HubSpot y «Comercial creador» su nombre', async () => {
    const marcar = vi.fn(async () => ({ stage: '2', cambiado: true }));
    render(Frm10ValidarSolicitud, { props: { enviar: vi.fn(), cargar: conEstado(RECIBIDA, 'Andrea Comercial'), marcar } });
    expect(await screen.findByTestId('estado-ticket')).toHaveTextContent('Solicitud recibida');
    expect(screen.getByText('Andrea Comercial')).toBeInTheDocument();
    expect(screen.queryByText('89450376')).toBeNull();
  });

  it('sin estado ni nombre en la respuesta, se queda el respaldo de siempre y el id del comercial', async () => {
    const marcar = vi.fn(async () => ({ stage: '2', cambiado: true }));
    render(Frm10ValidarSolicitud, { props: { enviar: vi.fn(), cargar: conEstado(null, null), marcar } });
    expect(await screen.findByTestId('estado-ticket')).toHaveTextContent(String(CASO_EJEMPLO.estado));
    expect(screen.getByText('89450376')).toBeInTheDocument();
  });

  it('abrir la tarea NO cambia el estado: con «Solicitud recibida» no llama a enValidacion y los campos están desactivados', async () => {
    const marcar = vi.fn(async () => ({ stage: '2', cambiado: true }));
    render(Frm10ValidarSolicitud, { props: { enviar: vi.fn(), cargar: conEstado(RECIBIDA), marcar } });
    expect(await screen.findByRole('button', INICIAR)).toBeEnabled();
    expect(screen.getByText('Aún no has iniciado la validación')).toBeInTheDocument();
    for (const r of screen.getAllByRole('radio')) expect(r).toBeDisabled();
    expect(screen.getByRole('textbox', { name: /Nota de validación/ })).toBeDisabled();
    expect(screen.getByRole('button', BOTON)).toBeDisabled();
    await new Promise((r) => setTimeout(r, 20));
    expect(marcar).not.toHaveBeenCalled();
    expect(screen.getByTestId('estado-ticket')).toHaveTextContent('Solicitud recibida');
    // Diseño 1.7: punto azul marino «sin iniciar» y los campos atenuados (el grupo desactivado).
    expect(screen.getByTestId('estado-ticket')).toHaveAttribute('data-tono', 'pendiente');
    expect(screen.getByTestId('campo-resultado').closest('fieldset.ds-campos')).toBeDisabled();
  });

  it('«Iniciar validación» llama UNA vez a enValidacion, refresca el estado y habilita los campos', async () => {
    const marcar = vi.fn(async (_id: string) => ({ stage: '2', cambiado: true }));
    render(Frm10ValidarSolicitud, { props: { enviar: vi.fn(), cargar: conEstado(RECIBIDA), marcar } });
    await fireEvent.click(await screen.findByRole('button', INICIAR));
    await waitFor(() => expect(screen.getByTestId('estado-ticket')).toHaveTextContent('En validación'));
    expect(marcar).toHaveBeenCalledTimes(1);
    expect(marcar).toHaveBeenCalledWith('4821');
    expect(screen.queryByRole('button', INICIAR)).toBeNull();
    expect(screen.getByTestId('validacion-iniciada')).toHaveTextContent(/Validación iniciada hoy a las/);
    for (const r of screen.getAllByRole('radio')) expect(r).toBeEnabled();
    expect(screen.getByRole('textbox', { name: /Nota de validación/ })).toBeEnabled();
    expect(screen.getByRole('button', BOTON)).toBeEnabled();
    // En curso: punto ámbar.
    expect(screen.getByTestId('estado-ticket')).toHaveAttribute('data-tono', 'curso');
  });

  it('ya iniciada (ticket en «En validación») o de vuelta tras «bloqueado»: sin botón, campos habilitados, sin llamar', async () => {
    for (const estado of [
      { id: '2', etiqueta: 'En validación' },
      { id: '1425810257', etiqueta: 'En espera información del lead' },
    ]) {
      const marcar = vi.fn(async () => ({ stage: '2', cambiado: true }));
      const { unmount } = render(Frm10ValidarSolicitud, { props: { enviar: vi.fn(), cargar: conEstado(estado), marcar } });
      expect(await screen.findByTestId('estado-ticket')).toHaveTextContent(estado.etiqueta);
      expect(screen.queryByRole('button', INICIAR)).toBeNull();
      expect(screen.getByRole('textbox', { name: /Nota de validación/ })).toBeEnabled();
      expect(marcar).not.toHaveBeenCalled();
      unmount();
    }
  });

  it('si enValidacion falla, avisa, deja trabajar y lo reintenta justo antes de enviar', async () => {
    const marcar = vi
      .fn<(id: string) => Promise<{ stage: string; cambiado: boolean }>>()
      .mockRejectedValueOnce(new Error('La API de Bonita respondió 403'))
      .mockResolvedValue({ stage: '2', cambiado: true });
    const enviar = vi.fn(async (_c: unknown) => undefined);
    render(Frm10ValidarSolicitud, { props: { enviar, cargar: conEstado(RECIBIDA), marcar } });
    await fireEvent.click(await screen.findByRole('button', INICIAR));
    expect(await screen.findByTestId('validacion-iniciada')).toHaveTextContent(/No se pudo actualizar el estado en HubSpot/);
    expect(screen.getByTestId('estado-ticket')).toHaveTextContent('Solicitud recibida');
    await fireEvent.click(screen.getByRole('radio', { name: /^Bloqueado/ }));
    await fireEvent.input(screen.getByRole('textbox', { name: /Nota de validación/ }), { target: { value: 'x' } });
    await fireEvent.click(screen.getByRole('button', BOTON));
    await waitFor(() => expect(enviar).toHaveBeenCalledOnce());
    expect(marcar).toHaveBeenCalledTimes(2);
    expect(marcar.mock.invocationCallOrder[1]).toBeLessThan(enviar.mock.invocationCallOrder[0]);
  });

  it('sin tarea pendiente (ya completada) no llama a enValidacion', async () => {
    const marcar = vi.fn(async () => ({ stage: '2', cambiado: true }));
    render(Frm10ValidarSolicitud, { props: { enviar: vi.fn(), cargar: () => Promise.reject(new TareaCompletada()), marcar } });
    await screen.findByRole('heading', { name: 'Esta tarea ya se completó' });
    expect(marcar).not.toHaveBeenCalled();
  });

  it('axe: sin infracciones con el aviso «Iniciar validación» y tras iniciar', async () => {
    const marcar = vi.fn(async () => ({ stage: '2', cambiado: true }));
    const { container } = render(Frm10ValidarSolicitud, { props: { enviar: vi.fn(), cargar: conEstado(RECIBIDA), marcar } });
    await screen.findByRole('button', INICIAR);
    expect(await infraccionesAxe(container)).toEqual([]);
    await fireEvent.click(screen.getByRole('button', INICIAR));
    await screen.findByTestId('validacion-iniciada');
    expect(await infraccionesAxe(container)).toEqual([]);
  }, 15_000);
});

describe('marcarEnValidacion (1.6)', () => {
  it('es un POST con el ticket y el token CSRF, y se recupera de un token viejo (401 → token fresco)', async () => {
    const { marcarEnValidacion } = await import('$lib/preventa/contexto');
    const { olvidarToken } = await import('$lib/bonita/cliente');
    olvidarToken();
    Object.defineProperty(document, 'cookie', { get: () => 'X-Bonita-API-Token=viejo', set: () => undefined, configurable: true });
    const llamadas: { url: string; metodo?: string; token?: string; cuerpo?: string }[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        const token = (init?.headers as Record<string, string> | undefined)?.['X-Bonita-API-Token'];
        llamadas.push({ url, metodo: init?.method, token, cuerpo: init?.body as string | undefined });
        if (url.endsWith('/system/session/unusedId')) return new Response('{}', { status: 200, headers: { 'X-Bonita-API-Token': 'fresco' } });
        if (token !== 'fresco') return new Response('{}', { status: 401 });
        return new Response(JSON.stringify({ stage: '2', cambiado: true }), { status: 200 });
      }),
    );
    try {
      await expect(marcarEnValidacion('4821')).resolves.toEqual({ stage: '2', cambiado: true });
      const posts = llamadas.filter((l) => l.url.includes('/extension/preventa/enValidacion'));
      expect(posts.map((l) => [l.metodo, l.token])).toEqual([
        ['POST', 'viejo'],
        ['POST', 'fresco'],
      ]);
      expect(JSON.parse(posts[0].cuerpo!)).toEqual({ ticketId: '4821' });
    } finally {
      vi.unstubAllGlobals();
      delete (document as unknown as Record<string, unknown>).cookie;
      olvidarToken();
    }
  });
});

describe('Frm10ValidarSolicitud: ajustes de la prueba en vivo de la 1.6', () => {
  const marcar = vi.fn(async () => ({ stage: '2', cambiado: true }));
  const cargarRecibida = async () => ({
    caso: CASO_EJEMPLO,
    hubspot: { ...CONTEXTO_EJEMPLO, ticket: { ...CONTEXTO_EJEMPLO.ticket, estado: { id: '1', etiqueta: 'Solicitud recibida' } } },
  });

  async function enviarCon(resultado: 'Viable' | 'Bloqueado' | 'No viable') {
    const enviar = vi.fn(async (_c: unknown) => undefined);
    render(Frm10ValidarSolicitud, { props: { enviar, cargar: cargarRecibida, marcar } });
    await screen.findByRole('heading', { level: 1, name: /Automatizar la radicación/ });
    await fireEvent.click(await screen.findByRole('button', { name: 'Iniciar validación' }));
    await waitFor(() => expect(screen.getByTestId('estado-ticket')).toHaveTextContent('En validación'));
    await fireEvent.click(screen.getByRole('radio', { name: new RegExp(`^${resultado}`) }));
    if (resultado === 'Viable') {
      await fireEvent.change(await screen.findByRole('combobox', { name: /Concepto de viabilidad/ }), {
        target: { value: 'Aprobado (Viable)' },
      });
    }
    await fireEvent.input(screen.getByRole('textbox', { name: /Nota de validación/ }), { target: { value: 'ok' } });
    await fireEvent.click(screen.getByRole('button', BOTON));
    await waitFor(() => expect(enviar).toHaveBeenCalledOnce());
  }

  it.each([
    ['Viable', 'Diseño de la propuesta'],
    ['Bloqueado', 'En espera información del lead'],
    ['No viable', 'cerrado por viabilidad'],
  ] as const)('tras enviar «%s», la vista «enviado» dice lo que pasa ahora («%s») y ya no hay cabecera', async (resultado, esperado) => {
    await enviarCon(resultado);
    await waitFor(() => expect(screen.getByTestId('aviso-enviado')).toHaveTextContent(esperado));
    expect(screen.queryByTestId('estado-ticket')).toBeNull();
  });

  it('en Información del caso los valores codificados salen traducidos', async () => {
    const conCodigos = async () => ({
      caso: CASO_EJEMPLO,
      hubspot: {
        ...CONTEXTO_EJEMPLO,
        ticket: {
          ...CONTEXTO_EJEMPLO.ticket,
          properties: { ...CONTEXTO_EJEMPLO.ticket.properties, hs_pipeline_stage: '1', hs_ticket_priority: 'HIGH' },
          estado: { id: '1', etiqueta: 'Nueva solicitud' },
        },
        deal: { ...CONTEXTO_EJEMPLO.deal!, properties: { ...CONTEXTO_EJEMPLO.deal!.properties, dealtype: 'newbusiness', hs_priority: 'low' } },
      },
    });
    const { container } = render(Frm10ValidarSolicitud, {
      props: { enviar: vi.fn(), cargar: conCodigos, marcar: vi.fn(() => new Promise<never>(() => undefined)) },
    });
    await screen.findByRole('heading', { level: 1, name: /Automatizar la radicación/ });
    const ticket = container.querySelector('[data-panel="ticket"]')!;
    expect(ticket).toHaveTextContent(/Etapa del ticket\s*Nueva solicitud/);
    expect(ticket).toHaveTextContent(/Prioridad del ticket\s*Alta/);
    expect(ticket).not.toHaveTextContent('HIGH');
    const negocio = container.querySelector('[data-panel="negocio"]')!;
    expect(negocio).toHaveTextContent('Negocio nuevo');
    expect(negocio).toHaveTextContent(/Prioridad\s*Baja/);
    expect(negocio).not.toHaveTextContent('newbusiness');
  });
});

describe('Frm10ValidarSolicitud: la etapa del ticket sigue a la tarjeta ESTADO (prueba real 1.6.1)', () => {
  it('tras «Iniciar validación», «Información del caso › Ticket › Etapa del ticket» dice lo mismo que la tarjeta', async () => {
    const cargarConEtapa = vi.fn(async () => ({
      caso: CASO_EJEMPLO,
      hubspot: {
        ...CONTEXTO_EJEMPLO,
        ticket: {
          ...CONTEXTO_EJEMPLO.ticket,
          properties: { ...CONTEXTO_EJEMPLO.ticket.properties, hs_pipeline_stage: '1' },
          estado: { id: '1', etiqueta: 'Solicitud recibida' },
          legibles: { hs_pipeline_stage: 'Solicitud recibida' },
        },
      },
    }));
    const marcar = vi.fn(async () => ({ stage: '2', cambiado: true }));
    const { container } = render(Frm10ValidarSolicitud, { props: { enviar: vi.fn(), cargar: cargarConEtapa, marcar } });
    await fireEvent.click(await screen.findByRole('button', { name: 'Iniciar validación' }));
    await waitFor(() => expect(screen.getByTestId('estado-ticket')).toHaveTextContent('En validación'));
    expect(container.querySelector('[data-panel="ticket"]')).toHaveTextContent(/Etapa del ticket\s*En validación/);
  });
});

describe('Frm10ValidarSolicitud: diseño 1.7 tras enviar', () => {
  it('«Bloqueado»: aviso verde con su texto, ESTADO en verde con el stage nuevo y axe sin infracciones', async () => {
    const enviar = vi.fn(async (_c: unknown) => undefined);
    const { container } = render(Frm10ValidarSolicitud, { props: { enviar, cargar } });
    await screen.findByRole('heading', { level: 1, name: /Automatizar la radicación/ });
    await fireEvent.click(screen.getByRole('radio', { name: /^Bloqueado/ }));
    await fireEvent.input(screen.getByRole('textbox', { name: /Nota de validación/ }), { target: { value: 'Falta el volumen' } });
    await fireEvent.click(screen.getByRole('button', BOTON));
    await waitFor(() => expect(enviar).toHaveBeenCalledOnce());
    expect(await screen.findByRole('heading', { name: 'Enviado · Bloqueado' })).toBeInTheDocument();
    expect(screen.getByTestId('aviso-enviado')).toHaveTextContent('En espera información del lead');
    // Enviada: sin la cabecera del caso (fase y tarjetas), solo la vista «enviado» centrada.
    expect(screen.queryByTestId('fase')).toBeNull();
    expect(screen.queryByTestId('estado-ticket')).toBeNull();
    // La vista «enviado» sustituye al formulario: lo enviado ya no se puede tocar.
    expect(screen.queryByRole('radio', { name: /^Bloqueado/ })).toBeNull();
    expect(screen.queryByRole('textbox', { name: /Nota de validación/ })).toBeNull();
    expect(await infraccionesAxe(container)).toEqual([]);
  }, 15_000);
});
