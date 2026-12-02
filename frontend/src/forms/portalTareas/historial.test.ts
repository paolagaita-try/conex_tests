/** Historial del caso: lo puro (orden, desenlaces, validaciones, enlaces, ausentes) y las lecturas (con `fetch` doble). Datos ficticios. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  adjuntosDe,
  cargarHistorial,
  construirHistorial,
  esEnlace,
  tareaDelCaso,
  type EntradaDelHistorial,
  type TareaDelCaso,
} from './historial';
import type { Comentario } from './datos';

const CASO_17 = {
  ticketId: 'T1',
  estado: 'cerrada',
  consultor: 'consultora.uno',
  fechaRecepcion: '2026-11-20T08:00:00',
  fechaAsignacion: '2026-11-20T08:01:00',
  resultadoValidacion: 'viable',
  conceptoViabilidad: 'Viable con el alcance acordado',
  supuestos: 'Sin integración con terceros',
  notaValidacion: 'Revisado con el equipo',
  fechaValidacion: '2026-11-21T09:00:00',
  valoracionOperaciones: 'https://valoracion.example/hoja',
  urlPptaPreventa: 'https://propuesta.example/ppt',
  linkRepoPreventa: 'https://repo.example/preventa',
  notaPropuesta: 'Propuesta en dos fases',
  fechaPropuesta: '2026-11-22T10:00:00',
  linkVideo: 'https://video.example/v1',
  linkDocumentacion: 'https://docs.example/d1',
  fechaCierre: '2026-11-23T11:00:00',
};

const tarea = (nombre: string, fecha: string, quien: string | null = 'Consultora Uno', completada = true): TareaDelCaso => ({
  nombre,
  fecha,
  quien,
  completada,
});
const TAREAS_17 = [
  tarea('Registrar el cierre', '2026-11-23 10:59:00.000'),
  tarea('Validar la solicitud', '2026-11-21 09:00:00.000'),
  tarea('Diseñar la propuesta', '2026-11-22 10:00:00.000'),
];
const comentario = (id: string, fecha: string, contenido = 'Hola'): Comentario => ({
  id,
  contenido,
  autor: 'Consultora Uno',
  iniciales: 'CU',
  fecha,
});

function entrada(p: Partial<EntradaDelHistorial> = {}): EntradaDelHistorial {
  return { caso: CASO_17, version: '1.7', tareas: TAREAS_17, comentarios: [], adjuntos: [], ...p };
}

describe('construirHistorial', () => {
  it('caso 1.7 cerrado: solicitud, validación, diseño, cierre y «Cerrado», en orden cronológico', () => {
    const h = construirHistorial(entrada({ comentarios: [comentario('7', '2026-11-21 15:00:00.000', 'Falta el anexo')] }));
    expect(h.eventos.map((e) => e.titulo)).toEqual([
      'Solicitud recibida',
      'Validación',
      'Comentario de Consultora Uno',
      'Diseño de la propuesta',
      'Registro del cierre',
      'Cerrado',
    ]);
    expect(h.enCurso).toBe(false);
    const [solicitud, validacion, , diseno, cierre] = h.eventos;
    expect(solicitud.campos[0]).toEqual({ etiqueta: 'Consultora asignada', valor: 'Consultora', enlace: false });
    expect(validacion.resultado?.texto).toBe('Viable');
    expect(validacion.quien).toBe('Consultora Uno');
    expect(validacion.campos.map((c) => c.valor)).toEqual(['Viable con el alcance acordado', 'Sin integración con terceros']);
    expect(validacion.texto).toBe('Revisado con el equipo');
    expect(diseno.campos.every((c) => c.enlace)).toBe(true);
    expect(diseno.texto).toBe('Propuesta en dos fases');
    expect(cierre.campos.map((c) => [c.etiqueta, c.enlace])).toEqual([
      ['Link de video', true],
      ['Link de documentación', true],
      ['Fecha de cierre', false],
    ]);
  });

  it('caso de la 1.6: sin registro del cierre, termina en «Entregado a ventas»', () => {
    const caso = { ...CASO_17, estado: 'entregadaAVentas', fechaEntrega: '2026-11-22T10:05:00', linkVideo: null, linkDocumentacion: null, fechaCierre: null };
    const h = construirHistorial(entrada({ caso, version: '1.6', tareas: TAREAS_17.filter((t) => t.nombre !== 'Registrar el cierre') }));
    expect(h.eventos.map((e) => e.tipo)).toEqual(['solicitud', 'validacion', 'diseno', 'desenlace']);
    expect(h.eventos.at(-1)!.titulo).toBe('Entregado a ventas');
    expect(h.eventos.at(-1)!.fecha).toEqual(new Date(2026, 10, 22, 10, 5));
    expect(h.enCurso).toBe(false);
  });

  it('1.7 en «Entregado a ventas»: aún en curso (le falta el cierre), sin desenlace', () => {
    const caso = { ...CASO_17, estado: 'entregadaAVentas', linkVideo: null, linkDocumentacion: null, fechaCierre: null };
    const h = construirHistorial(entrada({ caso, tareas: TAREAS_17.filter((t) => t.nombre !== 'Registrar el cierre') }));
    expect(h.eventos.map((e) => e.tipo)).toEqual(['solicitud', 'validacion', 'diseno']);
    expect(h.enCurso).toBe(true);
  });

  it('varias validaciones: todas, en orden; las anteriores fueron «Bloqueado» y sus textos no se conservan', () => {
    const tareas = [
      tarea('Validar la solicitud', '2026-11-20 12:00:00.000', 'Consultora Uno'),
      tarea('Validar la solicitud', '2026-11-21 09:00:00.000', 'Consultora Dos'),
      tarea('Validar la solicitud', '2026-11-20 10:00:00.000', null, false), // anulada: no cuenta
    ];
    const caso = { ...CASO_17, estado: 'validada' };
    const h = construirHistorial(entrada({ caso, tareas }));
    const v = h.eventos.filter((e) => e.tipo === 'validacion');
    expect(v.map((e) => [e.titulo, e.resultado?.texto, e.quien])).toEqual([
      ['Validación 1 de 2', 'Bloqueado', 'Consultora Uno'],
      ['Validación 2 de 2', 'Viable', 'Consultora Dos'],
    ]);
    expect(v[0].campos).toEqual([]);
    expect(v[0].aviso).toMatch(/solo de la última validación/);
    expect(v[1].texto).toBe('Revisado con el equipo');
  });

  it('no viable: «Cerrado por viabilidad» tras la validación, sin diseño ni cierre', () => {
    const caso = { ticketId: 'T2', estado: 'noViable', resultadoValidacion: 'no_viable', fechaRecepcion: '2026-11-20T08:00:00', fechaValidacion: '2026-11-21T09:00:00' };
    const h = construirHistorial(entrada({ caso, tareas: [tarea('Validar la solicitud', '2026-11-21 09:00:00.000')] }));
    expect(h.eventos.map((e) => [e.titulo, e.resultado?.texto])).toEqual([
      ['Solicitud recibida', undefined],
      ['Validación', 'No viable'],
      ['Cerrado por viabilidad', 'Caso terminado'],
    ]);
  });

  it('datos ausentes: «—» (null) en lo que el caso no tiene; sin tareas legibles, la validación sale del caso y se avisa', () => {
    const caso = { ticketId: 'T3', estado: 'validada', resultadoValidacion: 'viable' };
    const h = construirHistorial(entrada({ caso, tareas: null }));
    expect(h.avisos).toEqual(['No se pudo leer quién hizo cada tarea: se muestra lo que guarda el caso.']);
    const [solicitud, validacion] = h.eventos;
    expect(solicitud.fecha).toBeNull();
    expect(solicitud.campos.map((c) => c.valor)).toEqual([null, null]);
    expect(validacion.quien).toBeNull();
    expect(validacion.campos.map((c) => c.valor)).toEqual([null, null]);
    expect(validacion.texto).toBeNull();
    expect(h.eventos).toHaveLength(2); // ni diseño ni cierre: no ocurrieron
    expect(h.enCurso).toBe(true);
  });

  it('enlaces: solo http(s) se abre; un texto o un esquema raro se muestra como texto', () => {
    const caso = { ...CASO_17, valoracionOperaciones: 'Ver hoja compartida', urlPptaPreventa: 'javascript:alert(1)' };
    const diseno = construirHistorial(entrada({ caso })).eventos.find((e) => e.tipo === 'diseno')!;
    expect(diseno.campos.map((c) => c.enlace)).toEqual([false, false, true]);
    expect(esEnlace('https://a.example/x')).toBe(true);
    expect(esEnlace('ftp://a.example')).toBe(false);
    expect(esEnlace(null)).toBe(false);
  });

  it('comentarios: se intercalan por fecha; los de fecha ilegible, al final', () => {
    const h = construirHistorial(
      entrada({ comentarios: [comentario('2', ''), comentario('1', '2026-11-20 09:00:00.000')] }),
    );
    expect(h.eventos.map((e) => e.clave)).toEqual([
      'solicitud',
      'comentario-1',
      'validacion-1',
      'diseno',
      'cierre',
      'desenlace',
      'comentario-2',
    ]);
  });
});

describe('lecturas del historial', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('tareaDelCaso y adjuntosDe (pura): quién ejecutó; adjuntos de la propuesta sin repetir y por índice', () => {
    expect(tareaDelCaso({ name: 'x', displayName: 'Validar la solicitud', state: 'completed', archivedDate: 'f', executedBy: { firstname: 'Ana', lastname: 'Uno' } })).toEqual({
      nombre: 'Validar la solicitud',
      fecha: 'f',
      quien: 'Ana Uno',
      completada: true,
    });
    expect(tareaDelCaso({ name: 'y', state: 'aborted', executedBy: '0' }).quien).toBeNull();
    expect(
      adjuntosDe([
        { id: '2', name: 'adjuntosPropuesta', fileName: 'b.pdf', contentStorageId: '20', index: 1 },
        { id: '1', name: 'adjuntosPropuesta', fileName: 'a.pdf', contentStorageId: '10', index: 0 },
        { id: '1', name: 'adjuntosPropuesta', fileName: 'a.pdf', contentStorageId: '10', index: 0 },
        { id: '3', name: 'otro', fileName: 'c.pdf', contentStorageId: '30' },
        { id: '4', name: 'adjuntosPropuesta', fileName: 'sin.pdf', index: 2 },
      ]),
    ).toEqual([
      { nombre: 'a.pdf', url: '/bonita/portal/documentDownload?fileName=a.pdf&contentStorageId=10' },
      { nombre: 'b.pdf', url: '/bonita/portal/documentDownload?fileName=b.pdf&contentStorageId=20' },
      { nombre: 'sin.pdf', url: null },
    ]);
  });

  it('cargarHistorial: lee el caso, sus tareas, comentarios y adjuntos (archivados si terminó); lo que falla se dice', async () => {
    const urls: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: RequestInfo | URL) => {
        const u = decodeURIComponent(String(url));
        urls.push(u);
        if (u.includes('/bpm/archivedHumanTask?')) {
          return new Response(JSON.stringify([{ name: 'v', displayName: 'Validar la solicitud', state: 'completed', archivedDate: '2026-11-21 09:00:00.000', executedBy: { userName: 'consultora.uno' } }]));
        }
        if (u.includes('/bpm/archivedCaseDocument?')) {
          return new Response(JSON.stringify([{ id: '1', name: 'adjuntosPropuesta', fileName: 'a.pdf', contentStorageId: '9', index: 0 }]));
        }
        return new Response('{}', { status: 500 }); // comentarios: fallan
      }),
    );
    const leer = vi.fn(async () => ({ estado: 'noViable', resultadoValidacion: 'no_viable', fechaValidacion: '2026-11-21T09:00:00' }));
    const h = await cargarHistorial('42', '1.7', true, leer);
    expect(leer).toHaveBeenCalledWith('42');
    expect(urls.some((u) => u.includes('/bpm/archivedHumanTask?') && u.includes('f=caseId=42') && u.includes('d=executedBy'))).toBe(true);
    expect(urls.some((u) => u.includes('/bpm/archivedCaseDocument?') && u.includes('f=name=adjuntosPropuesta'))).toBe(true);
    expect(urls.some((u) => u.includes('/bpm/caseDocument?'))).toBe(false);
    expect(h.eventos.find((e) => e.tipo === 'validacion')!.quien).toBe('consultora.uno');
    expect(h.avisos).toEqual(['No se pudieron leer los comentarios del caso.']);
  });

  it('cargarHistorial: sin el objeto del caso es un error; con el caso vivo lee bpm/caseDocument', async () => {
    const urls: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: RequestInfo | URL) => {
        urls.push(decodeURIComponent(String(url)));
        return new Response('[]');
      }),
    );
    await expect(cargarHistorial('1', '1.7', false, async () => Promise.reject(new Error('404')))).rejects.toThrow('404');
    expect(urls.some((u) => u.includes('/bpm/caseDocument?') && u.includes('f=caseId=1'))).toBe(true);
  });
});
