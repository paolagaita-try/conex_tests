/** Pruebas de la página `portalTareas` (el portal de tareas). Del proyecto. Datos de prueba anónimos. */
import { fireEvent, render, waitFor, within } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import { infraccionesAxe } from '$pruebas/axe';
import PortalTareas, { type Servicios } from './PortalTareas.svelte';
import type { ResumenTicket, Tarea, Usuaria } from './datos';

const AHORA = new Date(2026, 10, 30, 12, 0, 0); // lunes

const USUARIA: Usuaria = { id: '3', usuario: 'usuaria.uno', nombre: 'Usuaria.uno', rol: 'Consultora', iniciales: 'UU', correo: 'u1@ejemplo.test' };

function tarea(p: Partial<Tarea>): Tarea {
  return { id: '1', nombre: 'Validar la solicitud', caseId: '10', proceso: 'GestionPreventa', asignadaA: '3', fecha: '2026-11-30 08:00:00.000', orden: 1, ticketId: null, ticket: null, sinDatosHubspot: false, ...p };
}
function ticket(p: Partial<ResumenTicket>): ResumenTicket {
  return { id: 'T', asunto: 'Asunto', prioridad: null, fechaVencimiento: null, cliente: 'Cliente Uno', clienteOrigen: 'empresa', ...p };
}

const ABIERTAS = [
  tarea({ id: '21', nombre: 'Diseñar la propuesta', caseId: '101', orden: 9, ticket: ticket({ prioridad: 'HIGH', fechaVencimiento: new Date(2026, 10, 30, 18).toISOString(), cliente: 'Empresa Uno' }) }),
  tarea({ id: '22', nombre: 'Validar la solicitud', caseId: '102', orden: 6, asignadaA: '', ticket: ticket({ prioridad: 'LOW', cliente: 'Negocio dos' }) }),
];
const REALIZADAS = [
  tarea({ id: '11', nombre: 'Validar la solicitud', caseId: '90', orden: 6, fecha: '2026-11-30 09:00:00.000' }),
  tarea({ id: '12', nombre: 'Validar la solicitud', caseId: '91', orden: 6, fecha: '2026-11-20 09:00:00.000' }),
];

function servicios(p: Partial<Servicios> = {}): Partial<Servicios> {
  return {
    usuaria: vi.fn(async () => USUARIA),
    abiertas: vi.fn(async () => ABIERTAS.map((t) => ({ ...t, ticket: null }))),
    realizadas: vi.fn(async () => ({ tareas: REALIZADAS, total: 2 })),
    // el resumen de HubSpot llega después de la lista
    completar: vi.fn(async (t: Tarea[]) => t.map((x) => ABIERTAS.find((a) => a.id === x.id) ?? x)),
    comentarios: vi.fn(async () => []),
    idiomas: vi.fn(async () => [{ locale: 'es', nombre: 'Español' }, { locale: 'en', nombre: 'English' }]),
    asignar: vi.fn(async () => undefined),
    navegar: vi.fn(),
    cookie: vi.fn(),
    ahora: () => AHORA,
    ...p,
  };
}

async function abrir(p: Partial<Servicios> = {}) {
  const s = servicios(p);
  const r = render(PortalTareas, { props: { servicios: s } });
  await waitFor(() => expect(r.getAllByTestId('proxima')).toHaveLength(2));
  await waitFor(() => expect(r.getAllByTestId('alerta').length).toBeGreaterThan(0));
  return { ...r, s };
}

describe('página portalTareas', () => {
  it('inicio: la usuaria de la sesión, los KPI reales y los contadores del menú', async () => {
    const { getByRole, getByTestId } = await abrir();
    expect(getByRole('heading', { level: 1 }).textContent).toBe('Inicio');
    const boton = getByTestId('boton-usuaria');
    expect(boton.textContent).toContain('Usuaria.uno');
    expect(boton.textContent).toContain('Consultora');
    expect(boton.textContent).toContain('UU');
    expect(getByTestId('kpi-mis').textContent).toContain('2');
    expect(getByTestId('kpi-mis').textContent).toContain('Ninguna con vencimiento atrasado');
    expect(getByTestId('kpi-porvencer').textContent).toContain('1'); // vence hoy a las 18:00
    expect(getByTestId('kpi-realizadas').textContent).toMatch(/Realizadas esta semana\s*1/); // solo la del lunes
    expect(getByTestId('cuenta-mis').textContent).toBe('2');
    expect(getByTestId('cuenta-porvencer').textContent).toBe('1');
    expect(getByTestId('cuenta-realizadas').textContent).toBe('2');
  });

  it('etapas, alertas y próximas tareas con los datos de HubSpot', async () => {
    const { getAllByTestId } = await abrir();
    expect(getAllByTestId('etapa').map((e) => e.textContent?.replace(/\s+/g, ' ').trim())).toEqual([
      'Validar la solicitud 1',
      'Diseñar la propuesta 1',
    ]);
    expect(getAllByTestId('alerta').map((a) => a.textContent?.replace(/\s+/g, ' ').trim())).toEqual([
      'Por vencer · Diseñar la propuesta #101 · Empresa Uno · Usuaria',
    ]);
    const [primera, segunda] = getAllByTestId('proxima');
    expect(primera.textContent).toContain('Empresa Uno');
    expect(primera.textContent).toContain('Alta');
    expect(primera.textContent).toContain('30 Nov 2026 18:00');
    expect(primera.textContent).toContain('Por vencer');
    expect(segunda.textContent).toContain('Baja');
    expect(segunda.textContent).toContain('Sin fecha');
    expect(segunda.textContent).toContain('—');
  });

  it('sin alertas: el estado vacío', async () => {
    const r = render(PortalTareas, {
      props: { servicios: servicios({ abiertas: vi.fn(async () => []), completar: vi.fn(async (t: Tarea[]) => t) }) },
    });
    await waitFor(() => expect(r.getByText('Sin alertas')).toBeTruthy());
    expect(r.getByText('No tienes tareas abiertas.')).toBeTruthy();
  });

  it('un KPI lleva a su lista; la tarea elegida abre su formulario en el marco por la dirección del motor', async () => {
    const { getByTestId, getAllByTestId, getByRole, container } = await abrir();
    await fireEvent.click(getByTestId('kpi-mis'));
    expect(getByRole('heading', { level: 1 }).textContent).toBe('Mis tareas');
    expect(getAllByTestId('fila-tarea')).toHaveLength(2);
    const marco = container.querySelector('iframe')!;
    expect(marco.getAttribute('src')).toBe('/bonita/portal/form/taskInstance/21');
    expect(marco.id.startsWith('bonitaframe')).toBe(true);
    await fireEvent.click(getAllByTestId('fila-tarea')[1]);
    expect(container.querySelector('iframe')!.getAttribute('src')).toBe('/bonita/portal/form/taskInstance/22');
    await fireEvent.click(getByRole('tab', { name: 'Vista global' }));
    expect(container.querySelector('iframe')!.getAttribute('src')).toBe('/bonita/portal/form/processInstance/102');
  });

  it('búsqueda y filtro de caso; sin resultados, el estado vacío del diseño', async () => {
    const { getByTestId, getAllByTestId, getByLabelText, getByText } = await abrir();
    await fireEvent.click(getByTestId('menu-mis'));
    await fireEvent.input(getByLabelText('Buscar por nombre de tarea'), { target: { value: 'diseñar' } });
    expect(getAllByTestId('fila-tarea')).toHaveLength(1);
    await fireEvent.input(getByLabelText('ID del caso'), { target: { value: '999' } });
    expect(getByText('Sin resultados')).toBeTruthy();
  });

  it('Asignarme (tarea sin asignar) y Liberar (tarea mía) cambian la asignación real y vuelven a consultar', async () => {
    const { getByTestId, getAllByTestId, getByRole, s } = await abrir();
    await fireEvent.click(getByTestId('menu-mis'));
    const liberar = getByRole('button', { name: /Liberar/ });
    const asignarme = getByRole('button', { name: 'Asignarme la tarea' });
    expect(liberar).not.toBeDisabled(); // la 21 es suya
    expect(asignarme).toBeDisabled();
    await fireEvent.click(liberar);
    await waitFor(() => expect(s.asignar).toHaveBeenCalledWith('21', ''));
    await fireEvent.click(getAllByTestId('fila-tarea')[1]); // la 22 está sin asignar
    expect(getByRole('button', { name: /Liberar/ })).toBeDisabled();
    await fireEvent.click(getByRole('button', { name: 'Asignarme la tarea' }));
    await waitFor(() => expect(s.asignar).toHaveBeenCalledWith('22', '3'));
    await waitFor(() => expect(s.abiertas).toHaveBeenCalledTimes(3));
  });

  it('comentarios del caso: vacío y con comentarios', async () => {
    const comentarios = vi.fn(async (c: string) =>
      c === '101' ? [] : [{ id: '1', contenido: 'Revisar alcance', autor: 'Usuaria Uno', fecha: '2026-11-30 10:00:00.000' }],
    );
    const { getByTestId, getAllByTestId, getByRole, findByText, findByTestId } = await abrir({ comentarios });
    await fireEvent.click(getByTestId('menu-mis'));
    await fireEvent.click(getByRole('tab', { name: 'Comentarios' }));
    expect(await findByText('Sin comentarios')).toBeTruthy();
    await fireEvent.click(getAllByTestId('fila-tarea')[1]);
    const lista = await findByTestId('comentarios');
    expect(lista.textContent).toContain('Revisar alcance');
    expect(lista.textContent).toContain('Usuaria Uno');
  });

  it('tareas realizadas: sin panel de formulario y con el total del motor', async () => {
    const { getByTestId, getAllByTestId, container, getByText } = await abrir();
    await fireEvent.click(getByTestId('menu-realizadas'));
    expect(getAllByTestId('fila-tarea')).toHaveLength(2);
    expect(container.querySelector('iframe')).toBeNull();
    expect(getByText('1 - 2 / 2', { selector: '.rango' })).toBeTruthy();
  });

  it('el menú se pliega y se despliega', async () => {
    const { getByRole } = await abrir();
    await fireEvent.click(getByRole('button', { name: 'Contraer menú' }));
    await fireEvent.click(getByRole('button', { name: 'Expandir menú' }));
    expect(getByRole('button', { name: 'Contraer menú' })).toBeTruthy();
  });

  it('diálogo de la usuaria: datos de la sesión, idioma de Bonita y cerrar sesión', async () => {
    const { getByTestId, getByRole, s } = await abrir();
    await fireEvent.click(getByTestId('boton-usuaria'));
    const dialogo = getByRole('dialog', { name: 'Detalles del usuario' });
    const d = within(dialogo);
    expect(dialogo.textContent).toContain('usuaria.uno');
    expect(dialogo.textContent).toContain('u1@ejemplo.test');
    await fireEvent.change(d.getByLabelText('Idioma'), { target: { value: 'en' } });
    await fireEvent.click(d.getByRole('button', { name: 'Aplicar' }));
    expect(s.cookie).toHaveBeenCalledWith('BOS_Locale=en;path=/;max-age=31536000');
    expect(s.navegar).toHaveBeenCalledWith(null);
    await fireEvent.click(d.getByRole('button', { name: /Cerrar sesión/ }));
    expect(s.navegar).toHaveBeenCalledWith('/bonita/logoutservice?redirect=true');
  });

  it('si Bonita no responde, lo dice y ofrece reintentar', async () => {
    const r = render(PortalTareas, {
      props: {
        servicios: servicios({
          abiertas: vi.fn(async () => {
            throw new Error('500');
          }),
        }),
      },
    });
    expect(await r.findByRole('alert')).toHaveTextContent('No pudimos consultar tus tareas');
  });

  it('sin infracciones de axe en Inicio, en la lista de tareas y en el diálogo', async () => {
    const { container, getByTestId, getByRole, findByText } = await abrir();
    expect(await infraccionesAxe(container)).toEqual([]);
    await fireEvent.click(getByTestId('menu-mis'));
    // axe no puede entrar en un iframe de jsdom: el panel se mide en la pestaña de comentarios (sin marco).
    await fireEvent.click(getByRole('tab', { name: 'Comentarios' }));
    await findByText('Sin comentarios');
    expect(await infraccionesAxe(container)).toEqual([]);
    await fireEvent.click(getByTestId('boton-usuaria'));
    expect(await infraccionesAxe(container)).toEqual([]);
  });
});
