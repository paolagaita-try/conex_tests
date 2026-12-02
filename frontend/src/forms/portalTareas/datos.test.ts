/** Lo puro del portal y las consultas que hace (con `fetch` doble). Datos de prueba anónimos. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { olvidarToken } from '$lib/bonita/cliente';
import {
  alertas,
  cargarAbiertas,
  casoTerminado,
  cargarComentarios,
  cargarRealizadas,
  clienteDe,
  completarConHubspot,
  consultoraDe,
  etapas,
  fechaDeComentario,
  fechaDelDiseno,
  fotoDeIcono,
  fotoValida,
  guardarFoto,
  iniciales,
  inicioDeSemana,
  leerFecha,
  leerFoto,
  leerResumenes,
  porVencimiento,
  prioridadDe,
  publicarComentario,
  realizadasEstaSemana,
  recorrido,
  referenciaDe,
  resultadoDe,
  tareaDe,
  tiempoRestante,
  usuariaDe,
  vencimientoDe,
  versionSinCierre,
  type DatosDelCaso,
  type ResumenTicket,
  type Tarea,
} from './datos';

function tarea(p: Partial<Tarea> = {}): Tarea {
  return {
    id: '1',
    idOrigen: '1',
    nombre: 'Validar la solicitud',
    caseId: '10',
    proceso: 'GestionPreventa',
    versionProceso: '1.7',
    realizada: false,
    estadoMotor: 'ready',
    fecha: '2026-11-30 10:00:00.000',
    orden: 1,
    ticketId: null,
    ticket: null,
    caso: null,
    sinDatosHubspot: false,
    ...p,
  };
}

function resumen(p: Partial<ResumenTicket> = {}): ResumenTicket {
  return { id: 't', asunto: 'Asunto', prioridad: null, fechaVencimiento: null, cliente: 'Cliente', clienteOrigen: 'empresa', ...p };
}

function caso(p: Partial<DatosDelCaso> = {}): DatosDelCaso {
  return {
    estado: null,
    resultadoValidacion: null,
    consultor: null,
    fechaRecepcion: null,
    fechaValidacion: null,
    fechaPropuesta: null,
    fechaEntrega: null,
    fechaCierre: null,
    ...p,
  };
}

const AHORA = new Date(2026, 10, 30, 12, 0, 0); // lunes 30-nov-2026 12:00 local
const horas = (h: number) => new Date(AHORA.getTime() + h * 3600 * 1000);

describe('usuaria', () => {
  it('nombre = nombre de pila de Bonita, rol = cargo, iniciales de las dos partes del nombre', () => {
    const u = usuariaDe(
      { user_id: '3', user_name: 'usuaria.uno' },
      { firstname: 'Usuaria.uno', lastname: 'Consultora', job_title: 'Consultora', professional_data: { email: 'u1@ejemplo.test' } },
    );
    expect(u).toEqual({ id: '3', usuario: 'usuaria.uno', nombre: 'Usuaria.uno', rol: 'Consultora', iniciales: 'UU', correo: 'u1@ejemplo.test', foto: '' });
  });

  it('sin usuario legible: el de la sesión con mayúscula, sin rol ni correo', () => {
    expect(usuariaDe({ user_id: '7', user_name: 'otra.persona' }, null)).toEqual({
      id: '7', usuario: 'otra.persona', nombre: 'Otra.persona', rol: '', iniciales: 'OP', correo: '', foto: '',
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

describe('vencimiento y fechas', () => {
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

  it('formatos del diseño: «1 dic 2026, 5:00 p. m.» y, en comentarios, «18 nov · 10:42 a. m.»; sin fecha, «—»', () => {
    expect(fechaDelDiseno(new Date(2026, 11, 1, 17, 0))).toBe('1 dic 2026, 5:00 p. m.');
    expect(fechaDelDiseno(new Date(2026, 10, 27, 0, 5))).toBe('27 nov 2026, 12:05 a. m.');
    expect(fechaDelDiseno(new Date(2026, 10, 27, 12, 30))).toBe('27 nov 2026, 12:30 p. m.');
    expect(fechaDeComentario(new Date(2026, 10, 18, 10, 42))).toBe('18 nov · 10:42 a. m.');
    expect(fechaDelDiseno(null)).toBe('—');
  });

  it('la semana empieza el lunes a las 00:00', () => {
    expect(inicioDeSemana(new Date(2026, 11, 3, 9))).toEqual(new Date(2026, 10, 30));
    expect(inicioDeSemana(new Date(2026, 11, 6, 23))).toEqual(new Date(2026, 10, 30));
    expect(inicioDeSemana(AHORA)).toEqual(new Date(2026, 10, 30));
  });
});

describe('tiempo restante (pastilla de Por vencer)', () => {
  it.each([
    [null, 'Sin fecha', '#F3F3F5', '#6B6E7A'],
    [horas(-5), 'Vencido hace 5 h', '#FDE8E8', '#B91C1C'],
    [horas(-72), 'Vencido hace 3 días', '#FDE8E8', '#B91C1C'],
    [horas(-0.2), 'Vencido hace menos de 1 h', '#FDE8E8', '#B91C1C'],
    [horas(0.3), 'Vence en menos de 1 h', '#FDF3E3', '#92400E'],
    [horas(23), 'Vence en 23 h', '#FDF3E3', '#92400E'],
    [horas(30), 'Vence en 30 h', '#E6F5EC', '#166534'],
    [horas(96), 'En 4 días', '#E6F5EC', '#166534'],
  ] as const)('%s -> %s', (d, texto, fondo, color) => {
    expect(tiempoRestante(d, AHORA)).toEqual({ texto, fondo, color });
  });
});

describe('prioridad', () => {
  it('HIGH/MEDIUM/LOW/URGENT en español con los colores del diseño; vacía = null', () => {
    expect(prioridadDe('HIGH')).toEqual({ texto: 'Alta', fondo: '#E3FAF8', color: '#000C4C', alta: true });
    expect(prioridadDe('MEDIUM')).toEqual({ texto: 'Media', fondo: '#FDF3E3', color: '#92400E', alta: false });
    expect(prioridadDe('LOW')).toEqual({ texto: 'Baja', fondo: '#E6F5EC', color: '#166534', alta: false });
    expect(prioridadDe('URGENT')).toMatchObject({ texto: 'Urgente', alta: true });
    expect(prioridadDe(null)).toBeNull();
    expect(prioridadDe('OTRA')).toMatchObject({ texto: 'OTRA', alta: false });
  });
});

describe('inicio', () => {
  it('etapas: las tres tareas humanas del proceso siempre (también a 0) y después cualquier otra abierta', () => {
    expect(etapas([])).toEqual([
      { nombre: 'Validar la solicitud', cuenta: 0 },
      { nombre: 'Diseñar la propuesta', cuenta: 0 },
      { nombre: 'Registrar el cierre', cuenta: 0 },
    ]);
    const abiertas = [
      tarea({ id: 'a', nombre: 'Diseñar la propuesta', orden: 9 }),
      tarea({ id: 'b', nombre: 'Diseñar la propuesta', orden: 12 }),
      tarea({ id: 'c', nombre: 'Revisar contrato', orden: 3 }),
      tarea({ id: 'd', nombre: 'Registrar el cierre', orden: 14 }),
    ];
    expect(etapas(abiertas)).toEqual([
      { nombre: 'Validar la solicitud', cuenta: 0 },
      { nombre: 'Diseñar la propuesta', cuenta: 2 },
      { nombre: 'Registrar el cierre', cuenta: 1 },
      { nombre: 'Revisar contrato', cuenta: 1 },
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

  it('por vencimiento: de la más próxima a la más lejana; sin fecha al final, en orden de creación', () => {
    const t = [
      tarea({ id: 'sin2', orden: 5 }),
      tarea({ id: 'sin1', orden: 1 }),
      tarea({ id: 'tarde', orden: 2, ticket: resumen({ fechaVencimiento: '2026-12-09T10:00:00Z' }) }),
      tarea({ id: 'vencida', orden: 4, ticket: resumen({ fechaVencimiento: '2026-11-20T10:00:00Z' }) }),
      tarea({ id: 'pronto', orden: 3, ticket: resumen({ fechaVencimiento: '2026-12-02T10:00:00Z' }) }),
    ];
    expect(porVencimiento(t).map((x) => x.id)).toEqual(['vencida', 'pronto', 'tarde', 'sin1', 'sin2']);
  });

  it('realizadas esta semana: completadas desde el lunes (no las anuladas)', () => {
    const r = [
      tarea({ realizada: true, estadoMotor: 'completed', fecha: '2026-11-30 09:00:00.000' }),
      tarea({ realizada: true, estadoMotor: 'completed', fecha: '2026-11-28 09:00:00.000' }),
      tarea({ realizada: true, estadoMotor: 'aborted', fecha: '2026-11-30 10:00:00.000' }),
    ];
    expect(realizadasEstaSemana(r, AHORA)).toBe(1);
  });

  it('referencia, cliente y consultora: lo que hay, y si no, lo que pasó', () => {
    expect(referenciaDe(tarea({ ticketId: '512', caseId: '9' }))).toBe('#512');
    expect(referenciaDe(tarea({ ticketId: null, caseId: '9' }))).toBe('Caso #9');
    expect(clienteDe(tarea({ ticket: resumen({ cliente: 'Empresa' }) }))).toBe('Empresa');
    expect(clienteDe(tarea({ sinDatosHubspot: true }))).toBe('Cliente no disponible');
    expect(clienteDe(tarea({ ticketId: '1' }))).toBe('Sin cliente en HubSpot');
    expect(clienteDe(tarea(), true)).toBe('Cargando…');
    const u = usuariaDe({ user_id: '3', user_name: 'usuaria.uno' }, null);
    expect(consultoraDe(tarea({ caso: caso({ consultor: 'Ana Pérez' }) }), u)).toBe('Ana');
    expect(consultoraDe(tarea(), u)).toBe('Usuaria');
  });
});

describe('resultado de una tarea realizada (deducido, nunca inventado)', () => {
  const hecha = (p: Partial<Tarea>) => tarea({ realizada: true, estadoMotor: 'completed', ...p });

  it('validación: el resultado que guarda el caso si es la última validación', () => {
    expect(resultadoDe(hecha({ caso: caso({ resultadoValidacion: 'viable' }) }), [])).toMatchObject({ texto: 'Viable', color: '#166534' });
    expect(resultadoDe(hecha({ caso: caso({ resultadoValidacion: 'no_viable' }) }), [])).toMatchObject({ texto: 'No viable', color: '#B91C1C' });
    expect(resultadoDe(hecha({ caso: caso({ resultadoValidacion: 'bloqueado' }) }), [])).toMatchObject({ texto: 'Bloqueado', color: '#92400E' });
  });

  it('validación seguida de otra validación del mismo caso = «Bloqueado» (la única vuelta de gwXor_1)', () => {
    const primera = hecha({ id: 'h1', idOrigen: '6', fecha: '2026-11-20 09:00:00.000', caso: caso({ resultadoValidacion: 'viable' }) });
    const segunda = hecha({ id: 'h2', idOrigen: '9', fecha: '2026-11-25 09:00:00.000', caso: caso({ resultadoValidacion: 'viable' }) });
    expect(resultadoDe(primera, [primera, segunda])?.texto).toBe('Bloqueado');
    expect(resultadoDe(segunda, [primera, segunda])?.texto).toBe('Viable');
    // la nueva validación todavía abierta también lo dice
    const abierta = tarea({ id: '15', idOrigen: '15', caso: caso({ resultadoValidacion: 'bloqueado' }) });
    expect(resultadoDe(segunda, [segunda, abierta])?.texto).toBe('Bloqueado');
    // otro caso no cuenta
    expect(resultadoDe(segunda, [segunda, tarea({ caseId: '99', idOrigen: '20' })])?.texto).toBe('Viable');
  });

  it('diseño: «Propuesta lista» solo si el caso llegó a propuesta diseñada o entregada', () => {
    const d = (estado: string | null) => hecha({ nombre: 'Diseñar la propuesta', caso: caso({ estado }) });
    expect(resultadoDe(d('entregadaAVentas'), [])).toMatchObject({ texto: 'Propuesta lista', color: '#166534' });
    expect(resultadoDe(d('propuestaDisenada'), [])?.texto).toBe('Propuesta lista');
    expect(resultadoDe(d('cerrada'), [])?.texto).toBe('Propuesta lista');
    expect(resultadoDe(d('validada'), [])).toBeNull();
  });

  it('registrar el cierre (1.7): «Cerrado» solo con el caso cerrado', () => {
    const c = (estado: string | null) => hecha({ nombre: 'Registrar el cierre', caso: caso({ estado }) });
    expect(resultadoDe(c('cerrada'), [])).toMatchObject({ texto: 'Cerrado', color: '#166534' });
    expect(resultadoDe(c('cerrada'), [])?.descripcion).toContain('«Cerrado»');
    // Enviada, pero el cierre del ticket todavía no terminó (o falló): sin resultado inventado.
    expect(resultadoDe(c('entregadaAVentas'), [])).toBeNull();
    expect(resultadoDe(c(null), [])).toBeNull();
  });

  it('sin datos del caso, abierta, anulada o de otra tarea: sin resultado («—»)', () => {
    expect(resultadoDe(hecha({}), [])).toBeNull();
    expect(resultadoDe(tarea({ caso: caso({ resultadoValidacion: 'viable' }) }), [])).toBeNull();
    expect(resultadoDe(hecha({ estadoMotor: 'aborted', caso: caso({ resultadoValidacion: 'viable' }) }), [])).toBeNull();
    expect(resultadoDe(hecha({ nombre: 'Otra', caso: caso({ resultadoValidacion: 'viable' }) }), [])).toBeNull();
  });
});

describe('recorrido del caso (pasos reales de GestionPreventa)', () => {
  const resumir = (t: Tarea) => recorrido(t)?.map((p) => `${p.nombre}: ${p.estado} · ${p.detalle}`);

  it('caso asignado, validación pendiente (1.7: hasta «Registrar el cierre» y «Cerrado»)', () => {
    expect(resumir(tarea({ caso: caso({ estado: 'asignada', fechaRecepcion: '2026-11-18T15:40:00Z' }) }))).toEqual([
      `Solicitud recibida: hecho · Completado · ${fechaDelDiseno(new Date('2026-11-18T15:40:00Z'))}`,
      'Validar la solicitud: actual · Etapa actual · Pendiente',
      'Diseñar la propuesta: pendiente · Pendiente',
      'Registrar el cierre: pendiente · Pendiente',
      'Cerrado: pendiente · Pendiente',
    ]);
  });

  it('de vuelta tras «bloqueado»', () => {
    expect(recorrido(tarea({ caso: caso({ estado: 'bloqueada' }) }))?.[1]).toEqual({
      nombre: 'Validar la solicitud',
      estado: 'actual',
      detalle: 'Etapa actual · Pendiente · volvió tras «Bloqueado»',
    });
  });

  it('validada: la validación completada con su resultado, el diseño en curso', () => {
    const p = recorrido(tarea({ nombre: 'Diseñar la propuesta', caso: caso({ estado: 'validada', resultadoValidacion: 'viable' }) }))!;
    expect(p.map((x) => x.estado)).toEqual(['hecho', 'hecho', 'actual', 'pendiente', 'pendiente']);
    expect(p[1].detalle).toBe('Completado · Viable');
  });

  it('entregado a ventas (1.7): el diseño completado y «Registrar el cierre» como etapa actual', () => {
    const p = recorrido(tarea({ realizada: true, nombre: 'Diseñar la propuesta', caso: caso({ estado: 'entregadaAVentas', resultadoValidacion: 'viable' }) }))!;
    expect(p.map((x) => x.nombre)).toEqual(['Solicitud recibida', 'Validar la solicitud', 'Diseñar la propuesta', 'Registrar el cierre', 'Cerrado']);
    expect(p.map((x) => x.estado)).toEqual(['hecho', 'hecho', 'hecho', 'actual', 'pendiente']);
    expect(p[3].detalle).toBe('Etapa actual · Pendiente');
  });

  it('cerrada (1.7): todo completado, con la fecha del cierre', () => {
    const cierre = '2026-12-01T16:00:00Z';
    const p = recorrido(tarea({ realizada: true, nombre: 'Registrar el cierre', caso: caso({ estado: 'cerrada', resultadoValidacion: 'viable', fechaCierre: cierre }) }))!;
    expect(p.map((x) => x.estado)).toEqual(['hecho', 'hecho', 'hecho', 'hecho', 'hecho']);
    expect(p[3].detalle).toBe(`Completado · ${fechaDelDiseno(new Date(cierre))}`);
    expect(p[4].nombre).toBe('Cerrado');
  });

  it('caso de la 1.6 entregado a ventas: termina ahí, sin tarea de cierre (todo completado)', () => {
    const p = recorrido(tarea({ realizada: true, versionProceso: '1.6', nombre: 'Diseñar la propuesta', caso: caso({ estado: 'entregadaAVentas', resultadoValidacion: 'viable' }) }))!;
    expect(p.map((x) => x.nombre)).toEqual(['Solicitud recibida', 'Validar la solicitud', 'Diseñar la propuesta', 'Entregado a ventas']);
    expect(p.map((x) => x.estado)).toEqual(['hecho', 'hecho', 'hecho', 'hecho']);
    // Uno de la 1.6 en diseño: el último paso sigue siendo «Entregado a ventas».
    const enDiseno = recorrido(tarea({ versionProceso: '1.6', nombre: 'Diseñar la propuesta', caso: caso({ estado: 'validada' }) }))!;
    expect(enDiseno.map((x) => x.nombre).at(-1)).toBe('Entregado a ventas');
  });

  it('no viable: termina en «Cerrado por viabilidad» (sin diseño ni entrega)', () => {
    const p = recorrido(tarea({ realizada: true, caso: caso({ estado: 'noViable', resultadoValidacion: 'no_viable' }) }))!;
    expect(p.map((x) => x.nombre)).toEqual(['Solicitud recibida', 'Validar la solicitud', 'Cerrado por viabilidad']);
    expect(p.map((x) => x.estado)).toEqual(['hecho', 'hecho', 'hecho']);
    expect(p[1].detalle).toBe('Completado · No viable');
  });

  it('sin el objeto del caso: se deduce de la tarea y lo que no se sabe se dice', () => {
    expect(recorrido(tarea({ nombre: 'Diseñar la propuesta' }))?.map((x) => x.estado)).toEqual(['hecho', 'hecho', 'actual', 'pendiente', 'pendiente']);
    expect(recorrido(tarea({ nombre: 'Registrar el cierre' }))?.map((x) => x.estado)).toEqual(['hecho', 'hecho', 'hecho', 'actual', 'pendiente']);
    const hecha = recorrido(tarea({ realizada: true }))!;
    expect(hecha.map((x) => x.estado)).toEqual(['hecho', 'hecho', 'pendiente', 'pendiente', 'pendiente']);
    expect(hecha[2].detalle).toBe('Sin datos del caso');
    expect(recorrido(tarea({ nombre: 'Otra tarea' }))).toBeNull();
  });
});

describe('caso terminado (comentarios cerrados) y versión del proceso', () => {
  it('versionSinCierre: solo las versiones anteriores a la 1.7', () => {
    expect(versionSinCierre('1.6')).toBe(true);
    expect(versionSinCierre('1.5')).toBe(true);
    expect(versionSinCierre('1.7')).toBe(false);
    expect(versionSinCierre('1.10')).toBe(false);
    expect(versionSinCierre('2.0')).toBe(false);
    expect(versionSinCierre('')).toBe(false);
    expect(versionSinCierre(null)).toBe(false);
    expect(versionSinCierre('beta')).toBe(false);
  });

  it('cerrada y no viable terminan siempre; «Entregado a ventas» solo en un caso de la 1.6', () => {
    expect(casoTerminado(caso({ estado: 'cerrada' }), '1.7')).toBe(true);
    expect(casoTerminado(caso({ estado: 'noViable' }), '1.7')).toBe(true);
    expect(casoTerminado(caso({ estado: 'noViable' }), '1.6')).toBe(true);
    // 1.7: con la propuesta entregada falta «Registrar el cierre»: el caso sigue y admite comentarios.
    expect(casoTerminado(caso({ estado: 'entregadaAVentas' }), '1.7')).toBe(false);
    expect(casoTerminado(caso({ estado: 'entregadaAVentas' }))).toBe(false);
    // 1.6: «Entregado a ventas» era el final.
    expect(casoTerminado(caso({ estado: 'entregadaAVentas' }), '1.6')).toBe(true);
    expect(casoTerminado(caso({ estado: 'validada' }), '1.6')).toBe(false);
    expect(casoTerminado(null, '1.6')).toBe(false);
  });

  it('tareaDe lee la versión del proceso de `processId` desplegado', () => {
    expect(tareaDe({ id: '1', name: 'n', caseId: '5', processId: { name: 'GestionPreventa', version: '1.6' } }).versionProceso).toBe('1.6');
    expect(tareaDe({ id: '1', name: 'n', caseId: '5', processId: '77' }).versionProceso).toBe('');
  });
});

describe('completarConHubspot', () => {
  it('ticket, objeto del caso y resumen; un caso ilegible o sin ticket no tumba la lista', async () => {
    const leer = vi.fn(async (c: string) => {
      if (c === '30') throw new Error('403');
      return c === '20' ? { ticketId: '', estado: 'asignada' } : { ticketId: 'T1', estado: 'validada', resultadoValidacion: 'viable', consultor: 'Ana' };
    });
    const resumenes = vi.fn(async () => ({ T1: resumen({ id: 'T1', cliente: 'Empresa' }) }));
    const r = await completarConHubspot(
      [tarea({ id: 'a', caseId: '10' }), tarea({ id: 'b', caseId: '10' }), tarea({ id: 'c', caseId: '20' }), tarea({ id: 'd', caseId: '30' })],
      leer,
      resumenes,
    );
    expect(leer).toHaveBeenCalledTimes(3);
    expect(resumenes).toHaveBeenCalledWith(['T1']);
    expect(r.map((t) => [t.id, t.ticketId, t.ticket?.cliente ?? null, t.caso?.estado ?? null, t.sinDatosHubspot])).toEqual([
      ['a', 'T1', 'Empresa', 'validada', false],
      ['b', 'T1', 'Empresa', 'validada', false],
      ['c', null, null, 'asignada', false],
      ['d', null, null, null, true],
    ]);
    expect(r[0].caso).toMatchObject({ resultadoValidacion: 'viable', consultor: 'Ana' });
  });

  it('si falla HubSpot, las tareas con ticket quedan «sin datos», no inventadas (el caso sí se conserva)', async () => {
    const r = await completarConHubspot([tarea()], async () => ({ ticketId: 'T1', estado: 'asignada' }), async () => {
      throw new Error('502');
    });
    expect(r[0]).toMatchObject({ ticketId: 'T1', ticket: null, sinDatosHubspot: true, caso: { estado: 'asignada' } });
  });
});

describe('consultas a Bonita', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    // el doble de la cookie se quita: vuelve el accesor de `Document.prototype`
    delete (document as unknown as Record<string, unknown>).cookie;
    olvidarToken();
  });

  function fetchDoble(cuerpo: unknown, rango = '0-1/1') {
    const f = vi.fn(
      async (_url: RequestInfo | URL, _init?: RequestInit) =>
        new Response(JSON.stringify(cuerpo), { status: 200, headers: { 'Content-Range': rango } }),
    );
    vi.stubGlobal('fetch', f);
    return f;
  }

  it('abiertas: humanTask listas para la usuaria, con el proceso desplegado', async () => {
    const f = fetchDoble([{ id: '6', name: 'x', displayName: 'Validar la solicitud', caseId: '1', rootCaseId: '1', state: 'ready', reached_state_date: 'r', processId: { displayName: 'GestionPreventa' } }]);
    const t = await cargarAbiertas('3');
    const url = decodeURIComponent(String(f.mock.calls[0][0]));
    expect(url).toContain('/bonita/API/bpm/humanTask?');
    expect(url).toContain('f=state=ready');
    expect(url).toContain('f=user_id=3');
    expect(url).toContain('d=processId');
    expect(t[0]).toMatchObject({ id: '6', idOrigen: '6', nombre: 'Validar la solicitud', caseId: '1', proceso: 'GestionPreventa', realizada: false, estadoMotor: 'ready' });
  });

  it('realizadas: archivedHumanTask asignadas a ella, las últimas primero, una por tarea, con el total del motor', async () => {
    const f = fetchDoble(
      [
        { id: '11', sourceObjectId: '6', name: 'x', caseId: '1', state: 'completed', archivedDate: '2026-11-30 10:00:52.249' },
        { id: '10', sourceObjectId: '6', name: 'x', caseId: '1', state: 'ready', archivedDate: '2026-11-30 09:00:00.000' },
      ],
      '0-2/7',
    );
    const r = await cargarRealizadas('3');
    const url = decodeURIComponent(String(f.mock.calls[0][0]));
    expect(url).toContain('/bpm/archivedHumanTask?');
    expect(url).toContain('f=assigned_id=3');
    expect(url).toContain('o=archivedDate DESC');
    expect(r.total).toBe(7);
    expect(r.tareas).toHaveLength(1);
    expect(r.tareas[0]).toMatchObject({ id: '11', idOrigen: '6', orden: 6, realizada: true, estadoMotor: 'completed', fecha: '2026-11-30 10:00:52.249' });
  });

  it('resumen de HubSpot por lotes de 50 a la extensión propia', async () => {
    const f = fetchDoble({ tickets: {} });
    await leerResumenes(Array.from({ length: 51 }, (_, i) => String(i)));
    expect(f).toHaveBeenCalledTimes(2);
    expect(decodeURIComponent(String(f.mock.calls[0][0]))).toMatch(/^\/bonita\/API\/extension\/preventa\/resumen\?ticketIds=0,1,/);
  });

  it('comentarios del caso, del más antiguo al más reciente, con autor e iniciales; el del sistema, «Sistema»', async () => {
    const f = fetchDoble([
      { id: '2', content: 'Asignada', postDate: '2026-11-30 09:00:00.000', userId: { userName: '' } },
      { id: '1', content: 'Hola', postDate: '2026-11-30 10:00:00.000', userId: { userName: 'usuaria.uno', firstname: 'Usuaria', lastname: 'Uno' } },
    ]);
    const c = await cargarComentarios('1');
    const url = decodeURIComponent(String(f.mock.calls[0][0]));
    expect(url).toContain('/bpm/comment?');
    expect(url).toContain('f=processInstanceId=1');
    expect(url).toContain('o=postDate ASC');
    expect(c.map((x) => [x.autor, x.iniciales])).toEqual([
      ['Sistema', 'S'],
      ['Usuaria Uno', 'UU'],
    ]);
  });

  it('comentarios de una tarea realizada: también los archivados (caso terminado), sin repetir y en orden', async () => {
    const f = vi.fn(async (url: RequestInfo | URL) => {
      const u = decodeURIComponent(String(url));
      const cuerpo = u.includes('/bpm/archivedComment?')
        ? [{ id: '1', content: 'Antes', postDate: '2026-11-20 09:00:00.000' }, { id: '3', content: 'Después', postDate: '2026-11-22 09:00:00.000' }]
        : [{ id: '3', content: 'Después', postDate: '2026-11-22 09:00:00.000' }];
      return new Response(JSON.stringify(cuerpo), { status: 200 });
    });
    vi.stubGlobal('fetch', f);
    const c = await cargarComentarios('5', true);
    expect(f).toHaveBeenCalledTimes(2);
    expect(c.map((x) => x.contenido)).toEqual(['Antes', 'Después']);
  });

  it('comentarios archivados: si una de las dos lecturas falla, vale la otra; si fallan las dos, es un error', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: RequestInfo | URL) =>
        String(url).includes('archivedComment') ? new Response('{}', { status: 403 }) : new Response('[]', { status: 200 }),
      ),
    );
    await expect(cargarComentarios('5', true)).resolves.toEqual([]);
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 500 })));
    await expect(cargarComentarios('5', true)).rejects.toThrow();
  });

  it('publicar un comentario: POST bpm/comment con el caso, el texto y el token CSRF de la sesión', async () => {
    Object.defineProperty(document, 'cookie', { get: () => 'X-Bonita-API-Token=token-de-prueba', set: () => undefined, configurable: true });
    const f = fetchDoble({ id: '9' });
    await publicarComentario('101', 'Revisar alcance');
    expect(f).toHaveBeenCalledTimes(1);
    const [url, init] = f.mock.calls[0];
    expect(String(url)).toBe('/bonita/API/bpm/comment');
    expect(init?.method).toBe('POST');
    expect((init?.headers as Record<string, string>)['X-Bonita-API-Token']).toBe('token-de-prueba');
    expect(JSON.parse(String(init?.body))).toEqual({ processInstanceId: '101', content: 'Revisar alcance' });
  });

  it('tareaDe usa el caso raíz', () => {
    expect(tareaDe({ id: '1', name: 'n', caseId: '5', rootCaseId: '4' }).caseId).toBe('4');
  });
});

describe('foto de perfil (icono del usuario en Bonita)', () => {
  const FOTO = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';

  it('el icono de Bonita da la dirección de la foto, con versión; el icono por defecto, ninguna', () => {
    expect(fotoDeIcono('../API/avatars/12', 5)).toBe('/bonita/API/avatars/12?v=5');
    expect(fotoDeIcono('../API/avatars/12')).toBe('/bonita/API/avatars/12');
    expect(fotoDeIcono('icons/default/icon_user.png', 5)).toBe('');
    expect(fotoDeIcono('../API/avatars/1"); x', 5)).toBe('');
    expect(fotoDeIcono(undefined)).toBe('');
  });

  it('la usuaria lleva la foto de su icono', () => {
    const u = usuariaDe({ user_id: '1', user_name: 'a' }, { icon: '../API/avatars/4' });
    expect(u.foto).toMatch(/^\/bonita\/API\/avatars\/4\?v=\d+$/);
    expect(leerFoto(u)).toBe(u.foto);
  });

  it('guardar la sube a Bonita por la extensión propia (vacía la quita)', async () => {
    const f = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{"guardada":true}', { status: 200 }));
    await guardarFoto(FOTO);
    const llamada = f.mock.calls.find(([url]) => String(url).includes('/extension/preventa/fotoDePerfil'));
    expect(llamada?.[1]?.method).toBe('POST');
    expect(JSON.parse(String(llamada?.[1]?.body))).toEqual({ imagen: FOTO });
    f.mockRestore();
  });

  it('solo se acepta una imagen en data: o el avatar de Bonita (va dentro de un url() de CSS)', () => {
    expect(fotoValida(FOTO)).toBe(FOTO);
    expect(fotoValida('/bonita/API/avatars/3?v=17')).toBe('/bonita/API/avatars/3?v=17');
    expect(fotoValida('https://otro.sitio/x.png')).toBe('');
    expect(fotoValida('/bonita/API/avatars/3") ; background:red')).toBe('');
    expect(fotoValida('data:image/png;base64,AAA") ; background:red')).toBe('');
    expect(fotoValida(null)).toBe('');
  });
});
