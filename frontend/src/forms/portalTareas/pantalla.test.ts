/** Pruebas de la página `portalTareas` (el portal de tareas, diseño «Ofelia Inicio»). Del proyecto. Datos anónimos. */
import { fireEvent, render, waitFor, within } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import { infraccionesAxe } from '$pruebas/axe';
import PortalTareas from './PortalTareas.svelte';
import type { Servicios } from './servicios';
import { construirHistorial } from './historial';
import type { Comentario, DatosDelCaso, ResumenTicket, Tarea, Usuaria } from './datos';

const AHORA = new Date(2026, 10, 30, 12, 0, 0); // lunes

const USUARIA: Usuaria = { id: '3', usuario: 'usuaria.uno', nombre: 'Usuaria.uno', rol: 'Consultora', iniciales: 'UU', correo: 'u1@ejemplo.test', foto: '' };
const FOTO = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';

function tarea(p: Partial<Tarea>): Tarea {
  return {
    id: '1', idOrigen: p.id ?? '1', nombre: 'Validar la solicitud', caseId: '10', proceso: 'GestionPreventa', versionProceso: '1.7', realizada: false,
    estadoMotor: 'ready', fecha: '2026-11-30 08:00:00.000', orden: 1, ticketId: null, ticket: null, caso: null, sinDatosHubspot: false, ...p,
  };
}
function ticket(p: Partial<ResumenTicket>): ResumenTicket {
  return { id: 'T', asunto: 'Asunto', prioridad: null, fechaVencimiento: null, cliente: 'Cliente Uno', clienteOrigen: 'empresa', ...p };
}
function caso(p: Partial<DatosDelCaso>): DatosDelCaso {
  return { estado: null, resultadoValidacion: null, consultor: null, fechaRecepcion: null, fechaValidacion: null, fechaPropuesta: null, fechaEntrega: null, fechaCierre: null, ...p };
}

const ABIERTAS = [
  tarea({
    id: '21', nombre: 'Diseñar la propuesta', caseId: '101', orden: 9, ticketId: 'T21',
    ticket: ticket({ prioridad: 'HIGH', fechaVencimiento: new Date(2026, 10, 30, 18).toISOString(), cliente: 'Empresa Uno' }),
    caso: caso({ estado: 'validada', resultadoValidacion: 'viable' }),
  }),
  tarea({ id: '22', nombre: 'Validar la solicitud', caseId: '102', orden: 6, ticketId: 'T22', ticket: ticket({ prioridad: 'LOW', cliente: 'Negocio dos' }), caso: caso({ estado: 'asignada' }) }),
];
const REALIZADAS = [
  tarea({
    id: '11', idOrigen: '5', nombre: 'Validar la solicitud', caseId: '90', orden: 5, realizada: true, estadoMotor: 'completed',
    fecha: '2026-11-30 09:00:00.000', ticketId: 'T90', ticket: ticket({ prioridad: 'MEDIUM', cliente: 'Piloto' }),
    caso: caso({ estado: 'validada', resultadoValidacion: 'viable' }),
  }),
  tarea({ id: '12', idOrigen: '4', nombre: 'Validar la solicitud', caseId: '91', orden: 4, realizada: true, estadoMotor: 'completed', fecha: '2026-11-20 09:00:00.000' }),
];
const COMENTARIO: Comentario = { id: '1', contenido: 'Revisar alcance', autor: 'Usuaria Uno', iniciales: 'UU', fecha: '2026-11-30 10:42:00.000' };

function servicios(p: Partial<Servicios> = {}): Partial<Servicios> {
  return {
    usuaria: vi.fn(async () => USUARIA),
    // el resumen de HubSpot y el caso llegan después de la lista
    abiertas: vi.fn(async () => ABIERTAS.map((t) => ({ ...t, ticket: null, caso: null }))),
    realizadas: vi.fn(async () => ({ tareas: REALIZADAS.map((t) => ({ ...t, ticket: null, caso: null })), total: 2 })),
    completar: vi.fn(async (t: Tarea[]) => t.map((x) => [...ABIERTAS, ...REALIZADAS].find((a) => a.id === x.id && a.realizada === x.realizada) ?? x)),
    comentarios: vi.fn(async (c: string) => (c === '101' ? [] : [COMENTARIO])),
    comentar: vi.fn(async () => undefined),
    historial: vi.fn(async () => ({ eventos: [], enCurso: false, avisos: [] })),
    leerFoto: vi.fn(() => ''),
    guardarFoto: vi.fn(async () => undefined),
    refrescarLayout: vi.fn(async () => undefined),
    recortarFoto: vi.fn(async () => FOTO),
    navegar: vi.fn(),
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

const texto = (e: Element) => e.textContent?.replace(/\s+/g, ' ').trim() ?? '';

describe('página portalTareas', () => {
  it('inicio: la persona de la sesión, los indicadores reales y el contador del menú; sin «Aplicaciones»', async () => {
    const { getByRole, getByTestId, container, queryByRole } = await abrir();
    expect(getByRole('heading', { level: 1 }).textContent).toBe('Inicio');
    expect(container.querySelector('.miga')!.textContent).toBe('Bonita User Application / Inicio');
    expect(container.querySelector('.persona')!.textContent).toContain('Usuaria.uno');
    expect(container.querySelector('.persona')!.textContent).toContain('Consultora');
    expect(getByTestId('boton-usuaria').textContent).toContain('UU');
    expect(texto(getByTestId('kpi-mis'))).toBe('Mis tareas abiertas 2 Ninguna con vencimiento atrasado');
    expect(texto(getByTestId('kpi-porvencer'))).toBe('Por vencer hoy 1 Tareas con vencimiento < 24 h'); // vence hoy a las 18:00
    expect(texto(getByTestId('kpi-realizadas'))).toBe('Realizadas esta semana 1 Tareas completadas'); // solo la del lunes
    expect(texto(getByTestId('cuenta-mis'))).toBe('2 abiertas');
    expect(queryByRole('button', { name: /Aplicaciones/ })).toBeNull();
  });

  it('etapas del proceso, alertas y próximas tareas por vencimiento con los datos de HubSpot', async () => {
    const { getAllByTestId, getByTestId } = await abrir();
    expect(getAllByTestId('etapa').map(texto)).toEqual(['Validar la solicitud 1', 'Diseñar la propuesta 1', 'Registrar el cierre 0']);
    expect(getAllByTestId('alerta').map(texto)).toEqual(['Por vencer · Diseñar la propuesta #T21 · Empresa Uno · Usuaria']);
    expect(texto(getByTestId('cuenta-alertas'))).toBe('1 alerta');
    const celdas = (fila: Element) => [...fila.querySelectorAll('td')].map(texto);
    const [primera, segunda] = getAllByTestId('proxima');
    expect(celdas(primera)).toEqual(['Diseñar la propuesta #T21', 'Empresa Uno · Usuaria', 'Alta', '30 nov 2026, 6:00 p. m.', 'Vence en 6 h']);
    expect(celdas(segunda)).toEqual(['Validar la solicitud #T22', 'Negocio dos · Usuaria', 'Baja', '—', 'Sin fecha']);
    expect(primera.querySelector('.relativo')).toHaveStyle({ color: '#C0262D' });
  });

  it('sin tareas: los vacíos del diseño', async () => {
    const r = render(PortalTareas, {
      props: { servicios: servicios({ abiertas: vi.fn(async () => []), realizadas: vi.fn(async () => ({ tareas: [], total: 0 })) }) },
    });
    await waitFor(() => expect(r.getByText('Sin alertas activas.')).toBeTruthy());
    expect(r.getByText('No tienes tareas abiertas.')).toBeTruthy();
    await fireEvent.click(r.getByTestId('menu-porvencer'));
    expect(r.getByText('No hay tickets por vencer.')).toBeTruthy();
    await fireEvent.click(r.getByTestId('menu-realizadas'));
    expect(r.getByText('Aún no hay tareas cerradas.')).toBeTruthy();
    await fireEvent.click(r.getByTestId('menu-mis'));
    expect(r.getByText('No hay tareas con estos filtros.')).toBeTruthy();
    expect(r.getByText('Selecciona una tarea')).toBeTruthy();
  });

  it('una fila de «Próximas tareas» abre esa tarea en Mis tareas, con su formulario en el marco', async () => {
    const { getAllByTestId, getByRole, container } = await abrir();
    await fireEvent.click(getAllByTestId('proxima')[1]);
    expect(getByRole('heading', { level: 1 }).textContent).toBe('Mis tareas');
    const marco = container.querySelector('iframe')!;
    expect(marco.getAttribute('src')).toBe('/bonita/portal/form/taskInstance/22');
    expect(marco.id.startsWith('bonitaframe')).toBe(true);
  });

  it('por vencer: todas las abiertas por fecha de vencimiento, con el tiempo restante y «Sin fecha definida»', async () => {
    const { getByTestId, getAllByTestId, getByRole, container } = await abrir();
    await fireEvent.click(getByTestId('menu-porvencer'));
    expect(getByRole('heading', { level: 1 }).textContent).toBe('Por vencer');
    expect(getByRole('heading', { name: 'Tickets por vencer' })).toBeTruthy();
    expect(texto(getByTestId('cuenta-lista'))).toBe('2 tickets');
    const [a, b] = getAllByTestId('ticket');
    expect(texto(a)).toBe('Empresa Uno #T21 · Diseñar la propuesta Abrir Prioridad Alta Vencimiento 30 nov 2026, 6:00 p. m. Tiempo restante Vence en 6 h');
    expect(texto(b)).toBe('Negocio dos #T22 · Validar la solicitud Abrir Prioridad Baja Vencimiento Sin fecha definida Tiempo restante Sin fecha');
    expect(getAllByTestId('tiempo-restante')[0]).toHaveStyle({ color: '#92400E' });
    await fireEvent.click(within(b).getByRole('button', { name: /Abrir/ }));
    expect(getByRole('heading', { level: 1 }).textContent).toBe('Mis tareas');
    expect(container.querySelector('iframe')!.getAttribute('src')).toBe('/bonita/portal/form/taskInstance/22');
  });

  it('tareas realizadas: cerradas con fecha de cierre y resultado real; «Ver» muestra «Enviado» y la vista del caso', async () => {
    const { getByTestId, getAllByTestId, getByRole, container } = await abrir();
    await fireEvent.click(getByTestId('menu-realizadas'));
    expect(getByRole('heading', { name: 'Tickets cerrados' })).toBeTruthy();
    expect(texto(getByTestId('cuenta-lista'))).toBe('2 cerradas');
    const [a, b] = getAllByTestId('ticket');
    expect(texto(a)).toBe('Piloto #T90 · Validar la solicitud Ver Prioridad Media Fecha de cierre 30 nov 2026, 9:00 a. m. Resultado Viable Estado Cerrada');
    expect(getAllByTestId('resultado')[0]).toHaveStyle({ color: '#166534' });
    expect(texto(b)).toContain('Resultado —'); // el caso no se pudo leer: no se inventa
    await fireEvent.click(within(a).getByRole('button', { name: /Ver/ }));
    expect(getByRole('heading', { level: 1 }).textContent).toBe('Mis tareas');
    expect(texto(getByTestId('banda-enviado'))).toBe('Enviado · Viable La solicitud pasa a Diseño de la propuesta.');
    expect(container.querySelector('iframe')!.getAttribute('src')).toBe('/bonita/portal/form/processInstance/90');
    // la realizada se ve en la lista junto a las abiertas
    expect(getAllByTestId('fila-tarea')).toHaveLength(3);
  });

  it('historial del caso: al ver una tarea realizada se muestra la línea de tiempo con datos del caso, enlaces en pestaña nueva y sin infracciones de axe', async () => {
    const h = construirHistorial({
      caso: {
        estado: 'cerrada', consultor: 'usuaria.uno', fechaRecepcion: '2026-11-20T08:00:00', resultadoValidacion: 'viable',
        conceptoViabilidad: 'Viable', fechaValidacion: '2026-11-21T09:00:00', urlPptaPreventa: 'https://propuesta.example/p',
        fechaPropuesta: '2026-11-22T10:00:00', linkVideo: 'https://video.example/v', fechaCierre: '2026-11-23T11:00:00',
      },
      version: '1.7',
      tareas: [
        { nombre: 'Validar la solicitud', fecha: '2026-11-20 12:00:00.000', quien: 'Usuaria Uno', completada: true },
        { nombre: 'Validar la solicitud', fecha: '2026-11-21 09:00:00.000', quien: 'Usuaria Uno', completada: true },
        { nombre: 'Diseñar la propuesta', fecha: '2026-11-22 10:00:00.000', quien: 'Usuaria Uno', completada: true },
        { nombre: 'Registrar el cierre', fecha: '2026-11-23 10:59:00.000', quien: 'Usuaria Uno', completada: true },
      ],
      comentarios: [COMENTARIO],
      adjuntos: [{ nombre: 'propuesta.pdf', url: '/bonita/portal/documentDownload?fileName=propuesta.pdf&contentStorageId=1' }],
    });
    const historial = vi.fn(async () => h);
    const { getByTestId, getAllByTestId, findByTestId } = await abrir({ historial });
    await fireEvent.click(getByTestId('menu-realizadas'));
    await fireEvent.click(within(getAllByTestId('ticket')[0]).getByRole('button', { name: /Ver/ }));
    const lista = await findByTestId('historial');
    expect(historial).toHaveBeenCalledWith('90', '1.7', false);
    const eventos = within(lista).getAllByTestId('evento');
    expect(eventos.map((e) => e.querySelector('.paso-nombre')!.firstChild!.textContent)).toEqual([
      'Solicitud recibida', 'Validación 1 de 2', 'Validación 2 de 2', 'Diseño de la propuesta', 'Registro del cierre', 'Cerrado', 'Comentario de Usuaria Uno',
    ]);
    expect(texto(eventos[1])).toContain('Bloqueado');
    expect(texto(eventos[3])).toContain('Valoración de operaciones —');
    expect(texto(eventos[3])).toContain('Nota: —');
    const enlaces = [...lista.querySelectorAll('a')];
    expect(enlaces.map((a) => a.textContent)).toEqual(['https://propuesta.example/p', 'propuesta.pdf', 'https://video.example/v']);
    for (const a of enlaces) {
      expect(a.getAttribute('target')).toBe('_blank');
      expect(a.getAttribute('rel')).toBe('noopener noreferrer');
    }
    // axe sobre el historial: el marco del overview de Bonita no se puede analizar en jsdom
    expect(await infraccionesAxe(getByTestId('historial-caso'))).toEqual([]);
  });

  it('historial del caso: si no se puede leer, lo dice y ofrece reintentar', async () => {
    const historial = vi.fn().mockRejectedValueOnce(new Error('500')).mockResolvedValue({ eventos: [], enCurso: true, avisos: [] });
    const { getByTestId, getAllByTestId, findByRole, findByTestId } = await abrir({ historial });
    await fireEvent.click(getByTestId('menu-realizadas'));
    await fireEvent.click(within(getAllByTestId('ticket')[0]).getByRole('button', { name: /Ver/ }));
    const alerta = await findByRole('alert');
    expect(texto(alerta)).toBe('No se pudo leer el historial del caso. Reintentar');
    await fireEvent.click(within(alerta).getByRole('button', { name: 'Reintentar' }));
    expect(texto(await findByTestId('historial-en-curso'))).toBe('El caso sigue en curso.');
  });

  it('cierre (1.7): «Registrar el cierre» realizada dice «Enviado · Cerrado» y el caso cerrado ya no admite comentarios', async () => {
    const cerrada = tarea({
      id: '31', idOrigen: '31', nombre: 'Registrar el cierre', caseId: '95', orden: 31, realizada: true, estadoMotor: 'completed',
      fecha: '2026-11-30 11:00:00.000', ticketId: 'T95', ticket: ticket({ prioridad: 'MEDIUM', cliente: 'Cliente Cierre' }),
      caso: caso({ estado: 'cerrada', resultadoValidacion: 'viable', fechaCierre: '2026-11-30T16:00:00Z' }),
    });
    const { getByTestId, getAllByTestId, getByRole, findByText } = await abrir({
      realizadas: vi.fn(async () => ({ tareas: [{ ...cerrada, caso: null, ticket: null }], total: 1 })),
      completar: vi.fn(async (ts: Tarea[]) => ts.map((x) => (x.realizada ? cerrada : [...ABIERTAS].find((a) => a.id === x.id) ?? x))),
    });
    await fireEvent.click(getByTestId('menu-realizadas'));
    const [a] = getAllByTestId('ticket');
    expect(texto(a)).toContain('Resultado Cerrado');
    await fireEvent.click(within(a).getByRole('button', { name: /Ver/ }));
    expect(texto(getByTestId('banda-enviado'))).toBe(
      'Enviado · Cerrado Los enlaces quedaron en el Negocio y el ticket pasó a «Cerrado». El caso terminó.',
    );
    await fireEvent.click(getByRole('tab', { name: 'Comentarios' }));
    expect(await findByText('El caso ya terminó: no admite comentarios nuevos.')).toBeTruthy();
    await fireEvent.click(getByRole('tab', { name: 'Vista global' }));
    const pasos = [...getByTestId('recorrido').querySelectorAll('li')];
    expect(pasos.map((p) => p.className.replace('paso ', '').trim())).toEqual(['hecho', 'hecho', 'hecho', 'hecho', 'hecho']);
  });

  it('«Entregado a ventas»: terminado en un caso de la 1.6, pero en la 1.7 todavía admite comentarios (falta el cierre)', async () => {
    const disenada = (version: string) =>
      tarea({
        id: '41', idOrigen: '41', nombre: 'Diseñar la propuesta', caseId: '96', orden: 41, realizada: true, estadoMotor: 'completed',
        versionProceso: version, fecha: '2026-11-30 10:30:00.000', ticketId: 'T96', ticket: ticket({ cliente: 'Cliente Entrega' }),
        caso: caso({ estado: 'entregadaAVentas', resultadoValidacion: 'viable' }),
      });
    for (const [version, terminado] of [['1.6', true], ['1.7', false]] as const) {
      const hecha = disenada(version);
      const r = await abrir({
        realizadas: vi.fn(async () => ({ tareas: [{ ...hecha, caso: null, ticket: null }], total: 1 })),
        completar: vi.fn(async (ts: Tarea[]) => ts.map((x) => (x.realizada ? hecha : [...ABIERTAS].find((a) => a.id === x.id) ?? x))),
      });
      await fireEvent.click(r.getByTestId('menu-realizadas'));
      await fireEvent.click(within(r.getAllByTestId('ticket')[0]).getByRole('button', { name: /Ver/ }));
      await fireEvent.click(r.getByRole('tab', { name: 'Comentarios' }));
      await r.findByText('Revisar alcance');
      expect(r.queryByText('El caso ya terminó: no admite comentarios nuevos.') !== null, version).toBe(terminado);
      expect(r.queryByRole('button', { name: 'Comentar' }) === null, version).toBe(terminado);
      await fireEvent.click(r.getByRole('tab', { name: 'Vista global' }));
      const ultimo = [...r.getByTestId('recorrido').querySelectorAll('.paso-nombre')].at(-1)!.firstChild!.textContent;
      expect(ultimo, version).toBe(terminado ? 'Entregado a ventas' : 'Cerrado');
      r.unmount();
    }
  });

  it('mis tareas: abre la primera, cambia de tarea, ordena por nombre, filtra y se cierra', async () => {
    const { getByTestId, getAllByTestId, getByLabelText, getByRole, getByText, container } = await abrir();
    await fireEvent.click(getByTestId('menu-mis'));
    const filas = () => getAllByTestId('fila-tarea').map((f) => f.querySelector('.nombre')!.textContent);
    expect(filas()).toEqual(['Diseñar la propuesta', 'Validar la solicitud']);
    expect(texto(getByTestId('rango'))).toBe('1 - 2 / 2');
    expect(container.querySelector('iframe')!.getAttribute('src')).toBe('/bonita/portal/form/taskInstance/21');
    expect(getAllByTestId('fila-tarea')[0]).toHaveAttribute('aria-pressed', 'true');
    await fireEvent.click(getAllByTestId('fila-tarea')[1]);
    expect(container.querySelector('iframe')!.getAttribute('src')).toBe('/bonita/portal/form/taskInstance/22');
    await fireEvent.click(getByTestId('ordenar'));
    expect(getByTestId('ordenar').textContent).toBe('Tarea ↓');
    expect(filas()).toEqual(['Validar la solicitud', 'Diseñar la propuesta']);
    await fireEvent.input(getByLabelText('Buscar por nombre de tarea'), { target: { value: 'diseñar' } });
    expect(filas()).toEqual(['Diseñar la propuesta']);
    await fireEvent.input(getByLabelText('Buscar por nombre de tarea'), { target: { value: 'nada' } });
    expect(getByText('No hay tareas con estos filtros.')).toBeTruthy();
    await fireEvent.change(getByLabelText('Proceso'), { target: { value: 'GestionPreventa' } });
    await fireEvent.click(getByRole('button', { name: 'Cerrar formulario' }));
    expect(getByText('Selecciona una tarea')).toBeTruthy();
    expect(getByText('El formulario se abre aquí.')).toBeTruthy();
    expect(container.querySelector('iframe')).toBeNull();
  });

  it('sin Asignarme, Liberar, abrir en pestaña nueva ni filtro por ID de caso', async () => {
    const { getByTestId, queryByRole, queryByLabelText } = await abrir();
    await fireEvent.click(getByTestId('menu-mis'));
    expect(queryByRole('button', { name: /Asignarme/ })).toBeNull();
    expect(queryByRole('button', { name: /Liberar/ })).toBeNull();
    expect(queryByRole('link', { name: /pestaña nueva/ })).toBeNull();
    expect(queryByLabelText('ID del caso')).toBeNull();
  });

  it('comentarios: vacío, con comentarios y publicar de verdad (botón y Enter), con aviso', async () => {
    const { getByTestId, getAllByTestId, getByRole, findByText, findByTestId, s } = await abrir();
    await fireEvent.click(getByTestId('menu-mis'));
    await fireEvent.click(getByRole('tab', { name: 'Comentarios' }));
    expect(await findByText('Aún no hay comentarios en este caso.')).toBeTruthy();
    expect(s.comentarios).toHaveBeenCalledWith('101', false);

    const campo = getByRole('textbox', { name: 'Escribe un comentario' });
    expect(campo).toHaveAttribute('maxlength', '512');
    await fireEvent.input(campo, { target: { value: '  Llamar al cliente  ' } });
    await fireEvent.click(getByRole('button', { name: 'Comentar' }));
    await waitFor(() => expect(s.comentar).toHaveBeenCalledWith('101', 'Llamar al cliente'));
    expect(texto(await findByTestId('aviso'))).toBe('Comentario publicado');
    await waitFor(() => expect(s.comentarios).toHaveBeenCalledTimes(2)); // se vuelven a leer
    expect((campo as HTMLInputElement).value).toBe('');

    await fireEvent.input(campo, { target: { value: 'Con Enter' } });
    await fireEvent.submit(campo.closest('form')!);
    await waitFor(() => expect(s.comentar).toHaveBeenCalledWith('101', 'Con Enter'));

    await fireEvent.click(getAllByTestId('fila-tarea')[1]);
    await fireEvent.click(getByRole('tab', { name: 'Comentarios' }));
    const lista = await findByTestId('comentarios');
    expect(texto(lista)).toBe('UU Usuaria Uno 30 nov · 10:42 a. m. Revisar alcance');
  });

  it('comentar: si Bonita lo rechaza, lo dice y conserva el texto', async () => {
    const { getByTestId, getByRole, findByTestId, findByText } = await abrir({
      comentar: vi.fn(async () => {
        throw new Error('403');
      }),
    });
    await fireEvent.click(getByTestId('menu-mis'));
    await fireEvent.click(getByRole('tab', { name: 'Comentarios' }));
    await findByText('Aún no hay comentarios en este caso.');
    const campo = getByRole('textbox', { name: 'Escribe un comentario' });
    await fireEvent.input(campo, { target: { value: 'Hola' } });
    await fireEvent.click(getByRole('button', { name: 'Comentar' }));
    expect(texto(await findByTestId('aviso'))).toBe('No se pudo publicar el comentario');
    expect((campo as HTMLInputElement).value).toBe('Hola');
  });

  it('vista global: el recorrido real del caso por GestionPreventa (sin «Aprobar propuesta»)', async () => {
    const { getByTestId, getByRole, queryByText } = await abrir();
    await fireEvent.click(getByTestId('menu-mis'));
    await fireEvent.click(getByRole('tab', { name: 'Vista global' }));
    expect(getByRole('heading', { name: 'Recorrido del caso · GestionPreventa' })).toBeTruthy();
    const pasos = [...getByTestId('recorrido').querySelectorAll('li')];
    expect(pasos.map((p) => p.querySelector('.paso-nombre')!.firstChild!.textContent)).toEqual([
      'Solicitud recibida',
      'Validar la solicitud',
      'Diseñar la propuesta',
      'Registrar el cierre',
      'Cerrado',
    ]);
    expect(pasos.map((p) => p.className.replace('paso ', '').trim())).toEqual(['hecho', 'hecho', 'actual', 'pendiente', 'pendiente']);
    expect(texto(pasos[1])).toContain('Completado · Viable');
    expect(pasos[2]).toHaveAttribute('aria-current', 'step');
    expect(queryByText(/Aprobar propuesta/)).toBeNull();
  });

  it('las pestañas se recorren con las flechas', async () => {
    const { getByTestId, getByRole } = await abrir();
    await fireEvent.click(getByTestId('menu-mis'));
    const formulario = getByRole('tab', { name: 'Formulario' });
    formulario.focus();
    await fireEvent.keyDown(formulario, { key: 'ArrowRight' });
    expect(getByRole('tab', { name: 'Comentarios' })).toHaveAttribute('aria-selected', 'true');
    expect(document.activeElement).toBe(getByRole('tab', { name: 'Comentarios' }));
    await fireEvent.keyDown(document.activeElement!, { key: 'ArrowLeft' });
    expect(getByRole('tab', { name: 'Formulario' })).toHaveAttribute('aria-selected', 'true');
  });

  it('el formulario del marco avisa que se envió: la lista se vuelve a consultar', async () => {
    const { getByTestId, s } = await abrir();
    await fireEvent.click(getByTestId('menu-mis'));
    window.dispatchEvent(
      new MessageEvent('message', {
        data: JSON.stringify({ action: 'Submit task', message: 'success', taskId: '21' }),
        origin: window.location.origin,
      }),
    );
    await waitFor(() => expect(s.abiertas).toHaveBeenCalledTimes(2));
  });

  it('actualizar vuelve a consultar y avisa «Lista actualizada»', async () => {
    const { getByTestId, getByRole, findByTestId, s } = await abrir();
    await fireEvent.click(getByTestId('menu-mis'));
    await fireEvent.click(getByRole('button', { name: 'Actualizar' }));
    expect(texto(await findByTestId('aviso'))).toBe('Lista actualizada');
    expect(s.abiertas).toHaveBeenCalledTimes(2);
  });

  it('el menú se pliega (símbolo, separadores y punto en Mis tareas) y se despliega', async () => {
    const { getByRole, getByTestId, container, queryByText } = await abrir();
    expect(container.querySelector('.marca img')!.getAttribute('alt')).toBe('Trycore');
    expect(queryByText('Operación')).toBeTruthy();
    await fireEvent.click(getByRole('button', { name: 'Contraer menú' }));
    expect(container.querySelector('.lateral')).toHaveClass('plegado');
    expect(queryByText('Operación')).toBeNull();
    expect(container.querySelectorAll('.separador')).toHaveLength(2);
    expect(getByTestId('punto-mis')).toBeTruthy();
    expect(getByRole('button', { name: 'Mis tareas (2 abiertas)' })).toBeTruthy();
    await fireEvent.click(getByRole('button', { name: 'Expandir menú' }));
    expect(getByRole('button', { name: 'Contraer menú' })).toBeTruthy();
    expect(container.querySelector('.lateral')).not.toHaveClass('plegado');
  });

  it('plegado: el pie muestra solo «Cerrar sesión», que cierra la sesión', async () => {
    const { getByRole, getByTestId, s } = await abrir();
    await fireEvent.click(getByRole('button', { name: 'Contraer menú' }));
    expect(document.querySelector('[data-testid="boton-usuaria-lateral"]')).toBeNull(); // sin avatar (usuaria, 2026-12-01)
    await fireEvent.click(getByTestId('menu-salir'));
    expect(s.navegar).toHaveBeenCalledWith('/bonita/logoutservice?redirect=true');
  });

  it('diálogo de perfil: datos reales de Bonita, sin selector de idioma, foco atrapado y Escape', async () => {
    const { getByTestId, getByRole, queryByRole, queryByLabelText, s } = await abrir();
    const avatar = getByTestId('boton-usuaria');
    await fireEvent.click(avatar);
    const dialogo = getByRole('dialog', { name: 'Usuaria.uno' });
    const d = within(dialogo);
    expect(texto(dialogo)).toContain('Nombre de usuario usuaria.uno');
    expect(texto(dialogo)).toContain('Correo electrónico u1@ejemplo.test');
    expect(d.getByText('Consultora')).toBeTruthy();
    expect(queryByLabelText('Idioma')).toBeNull();
    // foco atrapado: de «Cerrar» (el último) vuelve a «Subir foto» (el primero), y al revés
    const ultimo = d.getAllByRole('button', { name: 'Cerrar' }).at(-1)!; // la X de arriba también se llama «Cerrar»
    const primero = d.getByRole('button', { name: 'Subir foto' });
    ultimo.focus();
    await fireEvent.keyDown(window, { key: 'Tab' });
    expect(document.activeElement).toBe(primero);
    await fireEvent.keyDown(window, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(ultimo);
    await fireEvent.click(d.getByRole('button', { name: /Cerrar sesión/ }));
    expect(s.navegar).toHaveBeenCalledWith('/bonita/logoutservice?redirect=true');
    await fireEvent.keyDown(window, { key: 'Escape' });
    expect(queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(avatar);
  });

  it('foto de perfil: subir (recortada), mostrarla en el avatar, guardarla y quitarla', async () => {
    const { getByTestId, getByRole, findByTestId, s } = await abrir();
    await fireEvent.click(getByTestId('boton-usuaria'));
    const d = within(getByRole('dialog'));
    const archivo = new File(['x'], 'foto.png', { type: 'image/png' });
    await fireEvent.change(getByTestId('archivo-foto'), { target: { files: [archivo] } });
    await waitFor(() => expect(s.recortarFoto).toHaveBeenCalledWith(archivo));
    await waitFor(() => expect(getByTestId('boton-usuaria').style.backgroundImage).toContain('data:image/jpeg'));
    expect(getByTestId('boton-usuaria').textContent).toBe('');
    expect(s.guardarFoto).toHaveBeenCalledWith(FOTO);
    expect(s.refrescarLayout).toHaveBeenCalledWith('3');
    expect(texto(await findByTestId('aviso'))).toBe('Foto actualizada');
    expect(d.getByRole('button', { name: 'Cambiar foto' })).toBeTruthy();
    expect(getByTestId('foto-grande').style.backgroundImage).toContain('data:image/jpeg');
    await fireEvent.click(d.getByRole('button', { name: 'Quitar' }));
    expect(s.guardarFoto).toHaveBeenLastCalledWith('');
    await waitFor(() => expect(getByTestId('boton-usuaria').textContent).toBe('UU'));
  });

  it('la foto guardada en Bonita (icono del usuario) aparece al abrir', async () => {
    const { getByTestId } = await abrir({ leerFoto: vi.fn(() => '/bonita/API/avatars/9?v=1') });
    expect(getByTestId('boton-usuaria').style.backgroundImage).toContain('/bonita/API/avatars/9?v=1');
  });

  it('si Bonita no guarda la foto, lo dice y se queda la anterior', async () => {
    const { getByTestId, findByTestId, s } = await abrir({ guardarFoto: vi.fn(async () => Promise.reject(new Error('403'))) });
    await fireEvent.click(getByTestId('boton-usuaria'));
    await fireEvent.change(getByTestId('archivo-foto'), { target: { files: [new File(['x'], 'f.png', { type: 'image/png' })] } });
    expect(texto(await findByTestId('aviso'))).toBe('No se pudo guardar la foto en Bonita');
    expect(getByTestId('boton-usuaria').textContent).toBe('UU');
    expect(s.refrescarLayout).not.toHaveBeenCalled();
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
    expect(r.getByRole('button', { name: 'Reintentar' })).toBeTruthy();
  });

  it('sin infracciones de axe en Inicio, Por vencer, Tareas realizadas, Mis tareas y el diálogo', async () => {
    const { container, getByTestId, getByRole, findByText } = await abrir();
    expect(await infraccionesAxe(container)).toEqual([]);
    await fireEvent.click(getByTestId('menu-porvencer'));
    expect(await infraccionesAxe(container)).toEqual([]);
    await fireEvent.click(getByTestId('menu-realizadas'));
    expect(await infraccionesAxe(container)).toEqual([]);
    await fireEvent.click(getByTestId('menu-mis'));
    // axe no puede entrar en un iframe de jsdom: el panel se mide en las pestañas sin marco.
    await fireEvent.click(getByRole('tab', { name: 'Comentarios' }));
    await findByText('Aún no hay comentarios en este caso.');
    expect(await infraccionesAxe(container)).toEqual([]);
    await fireEvent.click(getByRole('tab', { name: 'Vista global' }));
    expect(await infraccionesAxe(container)).toEqual([]);
    await fireEvent.click(getByRole('button', { name: 'Contraer menú' }));
    expect(await infraccionesAxe(container)).toEqual([]);
    await fireEvent.click(getByTestId('boton-usuaria'));
    expect(await infraccionesAxe(container)).toEqual([]);
  }, 30_000);
});
