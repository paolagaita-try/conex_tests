/** Lo puro del portal y las consultas que hace (con `fetch` doble). Datos de prueba anónimos. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  alertas,
  cargarAbiertas,
  cargarComentarios,
  cargarRealizadas,
  completarConHubspot,
  cookieDeIdioma,
  etapas,
  fechaCorta,
  fechaLarga,
  idiomaActual,
  iniciales,
  inicioDeSemana,
  leerFecha,
  leerResumenes,
  prioridadDe,
  proximas,
  tareaDe,
  usuariaDe,
  vencimientoDe,
  type ResumenTicket,
  type Tarea,
} from './datos';

function tarea(p: Partial<Tarea> = {}): Tarea {
  return {
    id: '1',
    nombre: 'Validar la solicitud',
    caseId: '10',
    proceso: 'GestionPreventa',
    asignadaA: '3',
    fecha: '2026-11-30 10:00:00.000',
    orden: 1,
    ticketId: null,
    ticket: null,
    sinDatosHubspot: false,
    ...p,
  };
}

function resumen(p: Partial<ResumenTicket> = {}): ResumenTicket {
  return { id: 't', asunto: 'Asunto', prioridad: null, fechaVencimiento: null, cliente: 'Cliente', clienteOrigen: 'empresa', ...p };
}

const AHORA = new Date(2026, 10, 30, 12, 0, 0); // lunes 30-nov-2026 12:00 local

describe('usuaria', () => {
  it('nombre = nombre de pila de Bonita, rol = cargo, iniciales de las dos partes del nombre', () => {
    const u = usuariaDe(
      { user_id: '3', user_name: 'usuaria.uno' },
      { firstname: 'Usuaria.uno', lastname: 'Consultora', job_title: 'Consultora', professional_data: { email: 'u1@ejemplo.test' } },
    );
    expect(u).toEqual({ id: '3', usuario: 'usuaria.uno', nombre: 'Usuaria.uno', rol: 'Consultora', iniciales: 'UU', correo: 'u1@ejemplo.test' });
  });

  it('sin usuario legible: el de la sesión con mayúscula, sin rol ni correo', () => {
    expect(usuariaDe({ user_id: '7', user_name: 'otra.persona' }, null)).toEqual({
      id: '7', usuario: 'otra.persona', nombre: 'Otra.persona', rol: '', iniciales: 'OP', correo: '',
    });
  });

  it('el correo personal si no hay profesional', () => {
    expect(usuariaDe({ user_id: '1', user_name: 'a' }, { professional_data: { email: '' }, personnal_data: { email: 'p@ejemplo.test' } }).correo).toBe('p@ejemplo.test');
  });

  it.each([
    ['Ana María Pérez', 'AP'],
    ['ana', 'A'],
    ['luis_gomez', 'LG'],
    ['', '?'],
  ])('iniciales de «%s» = %s', (n, i) => {
    expect(iniciales(n)).toBe(i);
  });
});

describe('vencimiento', () => {
  it.each([
    [null, 'sinFecha'],
    [new Date(2026, 10, 30, 11, 59), 'vencida'],
    [new Date(2026, 10, 30, 12, 0), 'vencida'],
    [new Date(2026, 11, 1, 11, 59), 'porVencer'],
    [new Date(2026, 11, 1, 12, 0), 'enPlazo'],
  ] as const)('%s -> %s', (d, e) => {
    expect(vencimientoDe(d, AHORA)).toBe(e);
  });

  it('lee ISO, milisegundos y fecha sin hora (fin del día local); vacío o ilegible = null', () => {
    expect(leerFecha('2026-12-01T17:00:00Z')?.toISOString()).toBe('2026-12-01T17:00:00.000Z');
    expect(leerFecha('1796050507338')?.getTime()).toBe(1796050507338);
    expect(leerFecha('2026-12-01')).toEqual(new Date(2026, 11, 1, 23, 59, 59));
    expect(leerFecha('')).toBeNull();
    expect(leerFecha(null)).toBeNull();
    expect(leerFecha('mañana')).toBeNull();
  });

  it('formatos del diseño: «30 Nov 2026 18:00» y «30 Nov»; sin fecha, «—»', () => {
    const d = new Date(2026, 10, 30, 18, 0);
    expect(fechaLarga(d)).toBe('30 Nov 2026 18:00');
    expect(fechaCorta(d)).toBe('30 Nov');
    expect(fechaLarga(null)).toBe('—');
  });

  it('la semana empieza el lunes a las 00:00', () => {
    expect(inicioDeSemana(new Date(2026, 11, 3, 9))).toEqual(new Date(2026, 10, 30));
    expect(inicioDeSemana(new Date(2026, 11, 6, 23))).toEqual(new Date(2026, 10, 30));
    expect(inicioDeSemana(AHORA)).toEqual(new Date(2026, 10, 30));
  });
});

describe('prioridad', () => {
  it('HIGH/MEDIUM/LOW/URGENT en español; vacía = null', () => {
    expect(prioridadDe('HIGH')).toMatchObject({ texto: 'Alta', alta: true });
    expect(prioridadDe('MEDIUM')).toMatchObject({ texto: 'Media', alta: false });
    expect(prioridadDe('LOW')).toMatchObject({ texto: 'Baja', alta: false });
    expect(prioridadDe('URGENT')).toMatchObject({ texto: 'Urgente', alta: true });
    expect(prioridadDe(null)).toBeNull();
    expect(prioridadDe('OTRA')).toMatchObject({ texto: 'OTRA' });
  });
});

describe('inicio', () => {
  it('etapas: las que ha tenido la usuaria (también con 0) en el orden del proceso, contando solo las abiertas', () => {
    const abiertas = [tarea({ id: 'a', nombre: 'Diseñar la propuesta', orden: 9 })];
    const hechas = [tarea({ id: 'h1', nombre: 'Validar la solicitud', orden: 6 }), tarea({ id: 'h2', nombre: 'Diseñar la propuesta', orden: 9 })];
    expect(etapas(abiertas, hechas)).toEqual([
      { nombre: 'Validar la solicitud', cuenta: 0 },
      { nombre: 'Diseñar la propuesta', cuenta: 1 },
    ]);
  });

  it('alertas: vencidas, por vencer y prioridad alta (una por tarea, la más grave primero)', () => {
    const t = [
      tarea({ id: 'alta', ticket: resumen({ prioridad: 'HIGH' }) }),
      tarea({ id: 'vencida', ticket: resumen({ prioridad: 'HIGH', fechaVencimiento: '2026-11-29T10:00:00Z' }) }),
      tarea({ id: 'pronto', ticket: resumen({ fechaVencimiento: new Date(2026, 10, 30, 20).toISOString() }) }),
      tarea({ id: 'normal', ticket: resumen({ prioridad: 'LOW' }) }),
      tarea({ id: 'sin', ticket: null }),
    ];
    expect(alertas(t, AHORA).map((a) => [a.tarea.id, a.motivo])).toEqual([
      ['vencida', 'Vencida'],
      ['pronto', 'Por vencer'],
      ['alta', 'Prioridad alta'],
    ]);
  });

  it('próximas: por fecha límite, las que no tienen al final', () => {
    const t = [
      tarea({ id: 'sin', orden: 1 }),
      tarea({ id: 'tarde', orden: 2, ticket: resumen({ fechaVencimiento: '2026-12-09T10:00:00Z' }) }),
      tarea({ id: 'pronto', orden: 3, ticket: resumen({ fechaVencimiento: '2026-12-02T10:00:00Z' }) }),
    ];
    expect(proximas(t).map((x) => x.id)).toEqual(['pronto', 'tarde', 'sin']);
  });
});

describe('completarConHubspot', () => {
  it('ticket del caso y su resumen; un caso ilegible o sin ticket no tumba la lista', async () => {
    const leer = vi.fn(async (c: string) => {
      if (c === '30') throw new Error('403');
      return c === '20' ? { ticketId: '' } : { ticketId: 'T1' };
    });
    const resumenes = vi.fn(async () => ({ T1: resumen({ id: 'T1', cliente: 'Empresa' }) }));
    const r = await completarConHubspot(
      [tarea({ id: 'a', caseId: '10' }), tarea({ id: 'b', caseId: '10' }), tarea({ id: 'c', caseId: '20' }), tarea({ id: 'd', caseId: '30' })],
      leer,
      resumenes,
    );
    expect(leer).toHaveBeenCalledTimes(3);
    expect(resumenes).toHaveBeenCalledWith(['T1']);
    expect(r.map((t) => [t.id, t.ticketId, t.ticket?.cliente ?? null, t.sinDatosHubspot])).toEqual([
      ['a', 'T1', 'Empresa', false],
      ['b', 'T1', 'Empresa', false],
      ['c', null, null, false],
      ['d', null, null, true],
    ]);
  });

  it('si falla HubSpot, las tareas con ticket quedan «sin datos», no inventadas', async () => {
    const r = await completarConHubspot([tarea()], async () => ({ ticketId: 'T1' }), async () => {
      throw new Error('502');
    });
    expect(r[0]).toMatchObject({ ticketId: 'T1', ticket: null, sinDatosHubspot: true });
  });
});

describe('consultas a Bonita', () => {
  afterEach(() => vi.unstubAllGlobals());

  function fetchDoble(cuerpo: unknown, rango = '0-1/1') {
    const f = vi.fn(async (_url: RequestInfo | URL) => new Response(JSON.stringify(cuerpo), { status: 200, headers: { 'Content-Range': rango } }));
    vi.stubGlobal('fetch', f);
    return f;
  }

  it('abiertas: humanTask listas para la usuaria, con el proceso desplegado', async () => {
    const f = fetchDoble([{ id: '6', name: 'x', displayName: 'Validar la solicitud', caseId: '1', rootCaseId: '1', assigned_id: '3', reached_state_date: 'r', processId: { displayName: 'GestionPreventa' } }]);
    const t = await cargarAbiertas('3');
    const url = decodeURIComponent(String(f.mock.calls[0][0]));
    expect(url).toContain('/bonita/API/bpm/humanTask?');
    expect(url).toContain('f=state=ready');
    expect(url).toContain('f=user_id=3');
    expect(url).toContain('d=processId');
    expect(t[0]).toMatchObject({ id: '6', nombre: 'Validar la solicitud', caseId: '1', proceso: 'GestionPreventa', asignadaA: '3' });
  });

  it('realizadas: archivedHumanTask asignadas a ella, las últimas primero, con el total del motor', async () => {
    const f = fetchDoble([{ id: '11', sourceObjectId: '6', name: 'x', caseId: '1', archivedDate: '2026-11-30 10:00:52.249' }], '0-1/7');
    const r = await cargarRealizadas('3');
    const url = decodeURIComponent(String(f.mock.calls[0][0]));
    expect(url).toContain('/bpm/archivedHumanTask?');
    expect(url).toContain('f=assigned_id=3');
    expect(url).toContain('o=archivedDate DESC');
    expect(r.total).toBe(7);
    expect(r.tareas[0]).toMatchObject({ id: '11', orden: 6, fecha: '2026-11-30 10:00:52.249' });
  });

  it('resumen de HubSpot por lotes de 50 a la extensión propia', async () => {
    const f = fetchDoble({ tickets: {} });
    await leerResumenes(Array.from({ length: 51 }, (_, i) => String(i)));
    expect(f).toHaveBeenCalledTimes(2);
    expect(decodeURIComponent(String(f.mock.calls[0][0]))).toMatch(/^\/bonita\/API\/extension\/preventa\/resumen\?ticketIds=0,1,/);
  });

  it('comentarios del caso, con su autor; el del sistema sale como «Sistema» si no trae nombre', async () => {
    const f = fetchDoble([
      { id: '1', content: 'Hola', postDate: '2026-11-30 10:00:00.000', userId: { userName: 'usuaria.uno', firstname: 'Usuaria', lastname: 'Uno' } },
      { id: '2', content: 'Asignada', postDate: '2026-11-30 09:00:00.000', userId: { userName: '' } },
    ]);
    const c = await cargarComentarios('1');
    expect(decodeURIComponent(String(f.mock.calls[0][0]))).toContain('/bpm/comment?');
    expect(c.map((x) => x.autor)).toEqual(['Usuaria Uno', 'Sistema']);
  });

  it('tareaDe usa el caso raíz', () => {
    expect(tareaDe({ id: '1', name: 'n', caseId: '5', rootCaseId: '4' }).caseId).toBe('4');
  });
});

describe('idioma', () => {
  it('lee la cookie BOS_Locale del layout; sin ella, español', () => {
    expect(idiomaActual('a=1; BOS_Locale=pt_BR; b=2')).toBe('pt_BR');
    expect(idiomaActual('a=1')).toBe('es');
  });
  it('escribe la cookie como el layout de Bonita: todo el sitio, un año', () => {
    expect(cookieDeIdioma('en')).toBe('BOS_Locale=en;path=/;max-age=31536000');
  });
});
