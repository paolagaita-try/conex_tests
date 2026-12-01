/** Pruebas de la pantalla `frm_20_disenarPropuesta` con datos simulados (sin Bonita ni HubSpot). */
import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import Frm20DisenarPropuesta from './Frm20DisenarPropuesta.svelte';
import { ENTRADAS } from './generado/contrato';
import { CASO_EJEMPLO, CONTEXTO_EJEMPLO } from '$lib/preventa/ejemplo';
import { infraccionesAxe } from '$pruebas/axe';
import { SinTarea, TareaCompletada } from '$lib/preventa/contexto';

const cargar = async () => ({ caso: CASO_EJEMPLO, hubspot: CONTEXTO_EJEMPLO });
const subir = vi.fn(async (f: File) => ({ filename: f.name, tempPath: `tmp_${f.name}`, contentType: 'application/pdf' }));
const BOTON = { name: 'Enviar propuesta' };

async function pintar(enviar = vi.fn(async (_c: unknown) => undefined)) {
  const r = render(Frm20DisenarPropuesta, { props: { enviar, cargar, subir } });
  await screen.findByRole('heading', { level: 1, name: /Automatizar la radicación/ });
  return { ...r, enviar };
}
async function llenar(url = 'https://slides.example/p1', valoracion = 'https://docs.example/valoracion') {
  await fireEvent.input(screen.getByLabelText(/Valoración de operaciones/), { target: { value: valoracion } });
  await fireEvent.input(screen.getByLabelText(/URL propuesta/), { target: { value: url } });
  await fireEvent.input(screen.getByLabelText(/Link repositorio/), { target: { value: 'https://drive.example/carpeta' } });
}

describe('pantalla frm_20_disenarPropuesta', () => {
  it('muestra la validación previa y los paneles de contexto', async () => {
    const { container } = await pintar();
    expect(screen.getByText('Resultado de la validación')).toBeInTheDocument();
    expect(container.querySelector('[data-panel="negocio"]')).not.toBeNull();
  });

  it('rechaza URLs no válidas', async () => {
    const { enviar } = await pintar();
    await llenar('slides sin protocolo');
    await fireEvent.click(screen.getByRole('button', BOTON));
    expect(enviar).not.toHaveBeenCalled();
    expect(screen.getByText(/URL válida que empiece por http/)).toBeInTheDocument();
  });

  it('la valoración de operaciones es un enlace: rechaza texto libre (espeja valoracionOperaciones_valida)', async () => {
    const { enviar } = await pintar();
    await llenar('https://slides.example/p1', '3 personas, 8 semanas');
    await fireEvent.click(screen.getByRole('button', BOTON));
    expect(enviar).not.toHaveBeenCalled();
    expect(screen.getByText(/valoración de operaciones debe ser un enlace/)).toBeInTheDocument();
    expect(screen.getByLabelText(/Valoración de operaciones/)).toHaveAttribute('type', 'url');
  });

  it('añade archivos (selector y arrastrar-y-soltar), los lista, quita y sube al enviar', async () => {
    const { enviar, container } = await pintar();
    await llenar();
    const a = new File(['a'], 'arquitectura.pdf', { type: 'application/pdf' });
    const b = new File(['bb'], 'estimacion.xlsx');
    await fireEvent.change(container.querySelector('#campo-adjuntos')!, { target: { files: [a] } });
    await fireEvent.drop(container.querySelector('.zona')!, { dataTransfer: { files: [b, a] } });
    expect(container.querySelectorAll('.adjuntos li')).toHaveLength(2);
    await fireEvent.click(screen.getByRole('button', { name: 'Quitar estimacion.xlsx' }));
    await fireEvent.click(screen.getByRole('button', BOTON));
    await waitFor(() => expect(enviar).toHaveBeenCalledOnce());
    const cuerpo = enviar.mock.calls[0][0] as Record<string, unknown>;
    expect(Object.keys(cuerpo).sort()).toEqual([...ENTRADAS].sort());
    expect(cuerpo.adjuntos).toEqual([
      { filename: 'arquitectura.pdf', tempPath: 'tmp_arquitectura.pdf', contentType: 'application/pdf' },
    ]);
    expect(cuerpo.urlPptaPreventa).toBe('https://slides.example/p1');
    expect(cuerpo.valoracionOperaciones).toBe('https://docs.example/valoracion');
    // El acuse es un aviso flotante visible, anunciado y con el foco (demo v1.5: «después de enviar no sale nada»).
    const acuse = await screen.findByTestId('acuse-flotante');
    expect(acuse).toHaveAttribute('role', 'status');
    expect(acuse).toHaveTextContent('Propuesta enviada al comercial');
    // Diseño 1.7: queda el aviso verde «Enviado · …», la pastilla «Enviado» y ESTADO en verde con el stage nuevo.
    expect(screen.getByRole('heading', { name: 'Enviado · Propuesta entregada' })).toBeInTheDocument();
    expect(screen.getByTestId('aviso-enviado')).toHaveTextContent('Entregado a ventas');
    // Versión 1.7: el aviso dice que ahora llega la tarea de cierre.
    expect(screen.getByTestId('aviso-enviado')).toHaveTextContent('Ahora te llega la tarea «Registrar el cierre»');
    // Enviada: sin la cabecera del caso (fase y tarjetas), solo la vista «enviado» centrada.
    expect(screen.queryByTestId('fase')).toBeNull();
    expect(screen.queryByTestId('estado-ticket')).toBeNull();
    // La vista «enviado» sustituye a la información del caso y al formulario, y toma el foco.
    expect(container.querySelector('[data-panel="ticket"]')).toBeNull();
    await waitFor(() => expect(screen.getByTestId('aviso-enviado')).toHaveFocus());
    expect(screen.getByRole('link', { name: 'Ir a mi lista de tareas' })).toHaveAttribute('href', '/bonita/apps/hubspotBonita/portalTareas/');
    // No se puede volver a enviar ni añadir archivos: el formulario ya no está.
    expect(screen.queryByRole('button', BOTON)).toBeNull();
    expect(screen.queryByLabelText(/Valoración de operaciones/)).toBeNull();
    expect(container.querySelector('.zona')).toBeNull();
    expect(enviar).toHaveBeenCalledOnce();
  });

  it('sin adjuntos envía una lista vacía y muestra errores del motor', async () => {
    const enviar = vi.fn(async (_c: unknown) => {
      throw new Error('Motor caído');
    });
    await pintar(enviar);
    await llenar();
    await fireEvent.click(screen.getByRole('button', BOTON));
    expect(await screen.findByRole('alert')).toHaveTextContent('Motor caído');
    expect(enviar.mock.calls[0][0]).toMatchObject({ adjuntos: [] });
  });

  it('axe: sin infracciones de accesibilidad', async () => {
    const { container } = await pintar();
    expect(await infraccionesAxe(container)).toEqual([]);
  });
});

describe('Frm20DisenarPropuesta: sin tarea que trabajar (demo v1.5)', () => {
  it('abierta por la dirección general (sin id): guía a la lista de tareas en vez de un error de HubSpot', async () => {
    const { container } = render(Frm20DisenarPropuesta, { props: { enviar: vi.fn(), cargar: () => Promise.reject(new SinTarea()) } });
    expect(
      await screen.findByRole('heading', { name: 'Abre la tarea desde el correo o desde tu lista de tareas' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ir a mi lista de tareas' })).toHaveAttribute('target', '_top');
    expect(screen.queryByText(/No se pudo cargar la información de HubSpot/)).toBeNull();
    expect(screen.queryByRole('button', { name: /^Enviar/ })).toBeNull();
    expect(await infraccionesAxe(container)).toEqual([]);
  });

  it('tarea ya enviada: dice «Esta tarea ya se completó» y no ofrece el formulario', async () => {
    render(Frm20DisenarPropuesta, { props: { enviar: vi.fn(), cargar: () => Promise.reject(new TareaCompletada()) } });
    expect(await screen.findByRole('heading', { name: 'Esta tarea ya se completó' })).toBeInTheDocument();
    expect(screen.queryByText(/Sin los datos del caso no se puede enviar/)).toBeNull();
    expect(screen.queryByRole('button', { name: /^Enviar/ })).toBeNull();
  });
});

describe('Frm20DisenarPropuesta: rediseño 1.5.1', () => {
  it('cabecera (diseño 1.7): migas, asunto del ticket, fase «Diseño» y las cuatro tarjetas de resumen', async () => {
    const { container } = await pintar();
    expect(screen.getByRole('navigation', { name: 'Ruta' })).toHaveTextContent('Preventa / Diseñar la propuesta');
    expect(screen.getByTestId('fase')).toHaveTextContent('Diseño');
    expect(screen.getByRole('heading', { level: 2, name: 'Diseño de la propuesta' })).toBeInTheDocument();
    const resumen = screen.getByRole('list', { name: 'Resumen del ticket' });
    expect(resumen).toHaveTextContent('#4821');
    expect(resumen).toHaveTextContent('Alta');
    // La consultora es la propietaria del ticket en HubSpot.
    expect(resumen).toHaveTextContent(/Consultora\s*Laura Preventa/);
    expect(resumen).toHaveTextContent('Validada');
    // Sin paso «Iniciar diseño»: el ticket ya llega en diseño, ESTADO va en curso y los campos se pueden usar.
    expect(screen.getByTestId('estado-ticket')).toHaveAttribute('data-tono', 'curso');
    expect(screen.queryByRole('button', { name: /Iniciar/ })).toBeNull();
    expect(screen.getByLabelText(/Valoración de operaciones/)).toBeEnabled();
    expect(container.querySelector('[data-prioridad="HIGH"]')).not.toBeNull();
  });

  it('resultado de la validación: sello «Viable» y concepto, nota y supuestos de la validación previa', async () => {
    await pintar();
    const tarjeta = screen.getByRole('region', { name: 'Resultado de la validación' });
    expect(tarjeta).toHaveTextContent('Viable');
    expect(tarjeta).toHaveTextContent('Aprobado (Viable)');
    expect(tarjeta).toHaveTextContent('Supuestos');
  });

  it('con «Aprobado con Condiciones» la fila se titula «Condiciones»', async () => {
    const conCondiciones = async () => ({
      caso: { ...CASO_EJEMPLO, conceptoViabilidad: 'Aprobado con Condiciones' },
      hubspot: CONTEXTO_EJEMPLO,
    });
    render(Frm20DisenarPropuesta, { props: { enviar: vi.fn(), cargar: conCondiciones, subir } });
    const tarjeta = await screen.findByRole('region', { name: 'Resultado de la validación' });
    expect(tarjeta).toHaveTextContent('Condiciones');
    expect(tarjeta).not.toHaveTextContent('Supuestos');
  });

  it('el contador «N de 3 enlaces» cuenta solo los enlaces válidos', async () => {
    await pintar();
    expect(screen.getByText('0 de 3 enlaces')).toBeInTheDocument();
    await fireEvent.input(screen.getByLabelText(/Valoración de operaciones/), { target: { value: 'https://docs.example/v' } });
    await fireEvent.input(screen.getByLabelText(/URL propuesta/), { target: { value: 'sin protocolo' } });
    expect(screen.getByText('1 de 3 enlaces')).toBeInTheDocument();
    await llenar();
    expect(screen.getByText('3 de 3 enlaces')).toBeInTheDocument();
  });

  it('información del caso: etiquetas en español, banda del Negocio con el monto y enlaces cortos que abren aparte', async () => {
    const conEnlace = async () => ({
      caso: CASO_EJEMPLO,
      hubspot: {
        ...CONTEXTO_EJEMPLO,
        deal: {
          ...CONTEXTO_EJEMPLO.deal!,
          properties: { ...CONTEXTO_EJEMPLO.deal!.properties, valoracion_operaciones: 'https://docs.example/spreadsheets/d/abcdefghijklmnop/edit' },
        },
      },
    });
    const { container } = render(Frm20DisenarPropuesta, { props: { enviar: vi.fn(), cargar: conEnlace, subir } });
    await screen.findByRole('heading', { level: 1, name: /Automatizar la radicación/ });
    const negocio = container.querySelector('[data-panel="negocio"]')!;
    expect(negocio.querySelector('.banda')).toHaveTextContent('Acme · Facturas digitales');
    expect(negocio.querySelector('.banda')).toHaveTextContent('85.000.000');
    expect(negocio).toHaveTextContent('Tipo de negocio');
    expect(negocio).toHaveTextContent('Negocio nuevo');
    const enlace = screen.getByRole('link', { name: /docs\.example\/spreadsheets/ });
    expect(enlace).toHaveAttribute('target', '_blank');
    expect(enlace).toHaveAttribute('rel', 'noopener noreferrer');
    expect(enlace.textContent).toContain('…'); // como el diseño: dominio + 18 caracteres de la ruta
  });

  it('adjuntos: «elija archivos» abre el selector', async () => {
    const { container } = await pintar();
    const selector = container.querySelector('#campo-adjuntos') as HTMLInputElement;
    const clic = vi.spyOn(selector, 'click');
    await fireEvent.click(screen.getByRole('button', { name: 'elija archivos' }));
    expect(clic).toHaveBeenCalledOnce();
  });

  it('axe: sin infracciones con errores visibles y con enlaces válidos', async () => {
    const { container } = await pintar();
    await fireEvent.click(screen.getByRole('button', BOTON));
    expect(await infraccionesAxe(container)).toEqual([]);
    await llenar();
    expect(await infraccionesAxe(container)).toEqual([]);
  }, 15_000);
});

describe('Frm20DisenarPropuesta: estado real del ticket y comercial creador (1.6)', () => {
  it('ESTADO muestra el estado real del ticket; sin él, «Validada»', async () => {
    const conEstado = async () => ({
      caso: CASO_EJEMPLO,
      hubspot: {
        ...CONTEXTO_EJEMPLO,
        ticket: {
          ...CONTEXTO_EJEMPLO.ticket,
          properties: { ...CONTEXTO_EJEMPLO.ticket.properties, comercial_creador: '89450376' },
          estado: { id: '3', etiqueta: 'Asignado/En diseño' },
          comercialCreadorNombre: 'Andrea Comercial',
        },
      },
    });
    const { unmount } = render(Frm20DisenarPropuesta, { props: { enviar: vi.fn(), cargar: conEstado, subir } });
    expect(await screen.findByTestId('estado-ticket')).toHaveTextContent('Asignado/En diseño');
    expect(screen.getByText('Andrea Comercial')).toBeInTheDocument();
    unmount();

    await pintar();
    expect(screen.getByTestId('estado-ticket')).toHaveTextContent('Validada');
  });
});

describe('Frm20DisenarPropuesta: ajustes de la prueba en vivo de la 1.6', () => {
  it('la cabecera del diseño se ve también dentro de la aplicación (no es `header.cabecera`, que el arnés oculta en un marco)', async () => {
    document.documentElement.dataset.enMarco = '';
    // La regla del arnés (tokens.css) que la ocultaba, aplicada aquí tal cual.
    const regla = document.createElement('style');
    regla.textContent = '[data-en-marco] header.cabecera { display: none; }';
    document.head.append(regla);
    try {
      await pintar();
      const cabecera = screen.getByTestId('encabezado-diseno');
      expect(cabecera.matches('header.cabecera')).toBe(false);
      expect(getComputedStyle(cabecera).display).not.toBe('none');
      expect(cabecera).toHaveTextContent('Diseñar la propuesta');
      expect(cabecera).toHaveTextContent(/Automatizar la radicación/);
      expect(screen.getByTestId('fase')).toHaveTextContent('Diseño');
      expect(screen.getByRole('navigation', { name: 'Ruta' })).toBeVisible();
    } finally {
      regla.remove();
      delete document.documentElement.dataset.enMarco;
    }
  });

  it('Etapa del ticket sale con su nombre y la prioridad traducida', async () => {
    const conCodigos = async () => ({
      caso: CASO_EJEMPLO,
      hubspot: {
        ...CONTEXTO_EJEMPLO,
        ticket: {
          ...CONTEXTO_EJEMPLO.ticket,
          properties: { ...CONTEXTO_EJEMPLO.ticket.properties, hs_pipeline_stage: '3', hs_ticket_priority: 'HIGH' },
          estado: null,
        },
      },
    });
    const { container } = render(Frm20DisenarPropuesta, { props: { enviar: vi.fn(), cargar: conCodigos, subir } });
    await screen.findByRole('heading', { level: 1, name: /Automatizar la radicación/ });
    const ticket = container.querySelector('[data-panel="ticket"]')!;
    expect(ticket).toHaveTextContent(/Etapa del ticket\s*Asignado \/ En diseño/);
    expect(ticket).toHaveTextContent(/Prioridad del ticket\s*Alta/);
  });
});
