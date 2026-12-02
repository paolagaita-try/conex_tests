/**
 * Historial del caso (el «Ver» de una tarea realizada): todo lo que Bonita guarda del caso, en orden cronológico, aunque
 * el caso ya haya terminado. Nada se inventa: lo que el caso no tiene no se muestra o sale como «—».
 *
 * De dónde sale cada dato:
 *  - El objeto `Preventa` del caso (extensión de consultas, `$lib/bonita/caso`): fechas de cada etapa, consultora,
 *    resultado, concepto, supuestos y nota de la ÚLTIMA validación, los tres enlaces y la nota de la propuesta, los
 *    enlaces del cierre y el `estado` (de él sale el desenlace). Ver `docs/07-bonita/bdm.md`.
 *  - Quién hizo cada tarea y cuándo: `bpm/archivedHumanTask` del caso (`executedBy`, `archivedDate`). Las validaciones
 *    anteriores a la última solo pudieron ser «Bloqueado» (`gwXor_1` → `12_pasarAEnEspera` → `10_validarSolicitud`); sus
 *    textos no se conservan (el objeto guarda solo la última) y se dice.
 *  - Adjuntos de la propuesta: el documento de lista `adjuntosPropuesta` (`bpm/caseDocument` con el caso vivo,
 *    `bpm/archivedCaseDocument` con el caso terminado).
 *  - Comentarios: `bpm/comment` y `bpm/archivedComment` (`cargarComentarios`).
 */

import { peticionPaginada } from '$lib/bonita/cliente';
import { consulta } from '$lib/bonita/bandeja';
import { leerCaso } from '$lib/bonita/caso';
import { urlDeDescargaDeDocumento } from '$lib/bonita/documentos';
import {
  cargarComentarios,
  fechaDelDiseno,
  fechaDelMotor,
  leerFecha,
  nombreCorto,
  TAREA_CERRAR,
  TAREA_DISENAR,
  TAREA_VALIDAR,
  versionSinCierre,
  type Comentario,
} from './datos';

/** El documento de lista con los adjuntos de «Diseñar la propuesta» (`docs/07-bonita/contratos.md`). */
export const DOCUMENTO_ADJUNTOS = 'adjuntosPropuesta';

export type TipoDeEvento = 'solicitud' | 'validacion' | 'diseno' | 'cierre' | 'desenlace' | 'comentario';

export interface Campo {
  etiqueta: string;
  /** El valor; `null` = el caso no lo tiene («—»). */
  valor: string | null;
  /** `true` si el valor es una dirección `http(s)` que se abre en pestaña nueva. */
  enlace: boolean;
}

export interface Adjunto {
  nombre: string;
  /** Descarga por `portal/documentDownload`; `null` si el documento no tiene contenido. */
  url: string | null;
}

export interface EventoDelHistorial {
  clave: string;
  tipo: TipoDeEvento;
  titulo: string;
  /** «Viable», «Bloqueado», «No viable»… con su color; `null` si no aplica o no se sabe. */
  resultado: { texto: string; color: string } | null;
  fecha: Date | null;
  /** Quién lo hizo (la persona que ejecutó la tarea, o la autora del comentario); `null` si no se sabe. */
  quien: string | null;
  campos: Campo[];
  /** Texto libre (una nota, un comentario); `null` si no hay. */
  texto: string | null;
  /** Solo en el diseño: los adjuntos; `null` si no se pudieron listar. */
  adjuntos?: Adjunto[] | null;
  /** Una aclaración de lo que no se conserva o no se pudo leer. */
  aviso?: string;
}

/** Una tarea archivada del caso: lo que el historial usa. */
export interface TareaDelCaso {
  nombre: string;
  /** `archivedDate` del motor. */
  fecha: string;
  quien: string | null;
  completada: boolean;
}

export interface EntradaDelHistorial {
  /** El objeto `Preventa` del caso, tal como lo devuelve la extensión. */
  caso: Readonly<Record<string, unknown>>;
  /** Versión del proceso del caso (`processId.version`); anterior a la 1.7 = sin «Registrar el cierre». */
  version: string;
  /** Tareas archivadas del caso; `null` si no se pudieron leer. */
  tareas: readonly TareaDelCaso[] | null;
  comentarios: readonly Comentario[];
  adjuntos: readonly Adjunto[] | null;
}

export interface Historial {
  eventos: EventoDelHistorial[];
  /** `true` si el caso aún no terminó (no hay desenlace). */
  enCurso: boolean;
  /** Avisos generales (p. ej. no se pudieron leer los comentarios). */
  avisos: string[];
}

const RESULTADOS: Readonly<Record<string, { texto: string; color: string }>> = {
  viable: { texto: 'Viable', color: '#166534' },
  bloqueado: { texto: 'Bloqueado', color: '#92400E' },
  no_viable: { texto: 'No viable', color: '#B91C1C' },
};

function texto(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  const s = String(v).trim();
  return s ? s : null;
}

/** ¿Es una dirección web que se puede abrir? Solo `http(s)`: nada de `javascript:` ni rutas sueltas. */
export function esEnlace(v: string | null): boolean {
  return v !== null && /^https?:\/\/\S+$/i.test(v);
}

function campo(etiqueta: string, valor: unknown, puedeSerEnlace = false): Campo {
  const t = texto(valor);
  return { etiqueta, valor: t, enlace: puedeSerEnlace && esEnlace(t) };
}

/** Una fecha que el caso guarda en ISO, mostrada como las demás («1 dic 2026, 5:47 p. m.»); sin fecha, «—». */
function campoFecha(etiqueta: string, valor: unknown): Campo {
  const d = leerFecha(texto(valor));
  return { etiqueta, valor: d ? fechaDelDiseno(d) : null, enlace: false };
}

function ultima(tareas: readonly TareaDelCaso[], nombre: string): TareaDelCaso | undefined {
  return tareas.filter((t) => t.nombre === nombre).at(-1);
}

const MILIS = (d: Date | null) => d?.getTime() ?? null;

/**
 * Los eventos del caso en orden cronológico (pura). Un evento sin fecha se queda detrás del anterior en el orden del
 * proceso (solicitud, validaciones, diseño, cierre, desenlace); los comentarios se intercalan por su fecha.
 */
export function construirHistorial(e: EntradaDelHistorial): Historial {
  const c = e.caso;
  const avisos: string[] = [];
  const tareas = [...(e.tareas ?? [])]
    .filter((t) => t.completada)
    .sort((a, b) => (MILIS(fechaDelMotor(a.fecha)) ?? 0) - (MILIS(fechaDelMotor(b.fecha)) ?? 0));
  if (e.tareas === null) avisos.push('No se pudo leer quién hizo cada tarea: se muestra lo que guarda el caso.');
  const conCierre = !versionSinCierre(e.version);
  const estado = texto(c.estado);
  const delProceso: EventoDelHistorial[] = [];

  // 1. Solicitud recibida
  const consultora = texto(c.consultor);
  delProceso.push({
    clave: 'solicitud',
    tipo: 'solicitud',
    titulo: 'Solicitud recibida',
    resultado: null,
    fecha: leerFecha(texto(c.fechaRecepcion)),
    quien: null,
    campos: [
      { etiqueta: 'Consultora asignada', valor: consultora ? nombreCorto(consultora) : null, enlace: false },
      campoFecha('Asignada el', c.fechaAsignacion),
    ],
    texto: null,
  });

  // 2. Validaciones: todas las archivadas; las anteriores a la última fueron «Bloqueado».
  const validaciones = tareas.filter((t) => t.nombre === TAREA_VALIDAR);
  const ultimoResultado = RESULTADOS[texto(c.resultadoValidacion) ?? ''] ?? null;
  const detalleDeLaUltima = (): Pick<EventoDelHistorial, 'campos' | 'texto'> => ({
    campos: [
      campo('Concepto de viabilidad', c.conceptoViabilidad),
      campo('Supuestos o condiciones', c.supuestos),
    ],
    texto: texto(c.notaValidacion),
  });
  if (validaciones.length === 0 && (ultimoResultado || texto(c.fechaValidacion))) {
    delProceso.push({
      clave: 'validacion-1',
      tipo: 'validacion',
      titulo: 'Validación',
      resultado: ultimoResultado,
      fecha: leerFecha(texto(c.fechaValidacion)),
      quien: null,
      ...detalleDeLaUltima(),
    });
  }
  validaciones.forEach((v, i) => {
    const esUltima = i === validaciones.length - 1;
    delProceso.push({
      clave: `validacion-${i + 1}`,
      tipo: 'validacion',
      titulo: validaciones.length > 1 ? `Validación ${i + 1} de ${validaciones.length}` : 'Validación',
      resultado: esUltima ? ultimoResultado : RESULTADOS.bloqueado,
      fecha: fechaDelMotor(v.fecha) ?? (esUltima ? leerFecha(texto(c.fechaValidacion)) : null),
      quien: v.quien,
      ...(esUltima
        ? detalleDeLaUltima()
        : {
            campos: [],
            texto: null,
            aviso: 'El caso guarda los textos solo de la última validación; de esta queda el resultado, quién y cuándo.',
          }),
    });
  });

  // 3. Diseño de la propuesta
  const diseno = ultima(tareas, TAREA_DISENAR);
  const camposDiseno = [
    campo('Valoración de operaciones', c.valoracionOperaciones, true),
    campo('URL de la propuesta', c.urlPptaPreventa, true),
    campo('Repositorio', c.linkRepoPreventa, true),
  ];
  if (diseno || texto(c.fechaPropuesta) || camposDiseno.some((x) => x.valor) || texto(c.notaPropuesta)) {
    delProceso.push({
      clave: 'diseno',
      tipo: 'diseno',
      titulo: 'Diseño de la propuesta',
      resultado: null,
      fecha: leerFecha(texto(c.fechaPropuesta)) ?? (diseno ? fechaDelMotor(diseno.fecha) : null),
      quien: diseno?.quien ?? null,
      campos: camposDiseno,
      texto: texto(c.notaPropuesta),
      adjuntos: e.adjuntos === null ? null : [...e.adjuntos],
    });
  }

  // 4. Registro del cierre (solo la versión 1.7 en adelante)
  const cierre = ultima(tareas, TAREA_CERRAR);
  const camposCierre = [
    campo('Link de video', c.linkVideo, true),
    campo('Link de documentación', c.linkDocumentacion, true),
    campoFecha('Fecha de cierre', c.fechaCierre),
  ];
  if (conCierre && (cierre || camposCierre.some((x) => x.valor))) {
    delProceso.push({
      clave: 'cierre',
      tipo: 'cierre',
      titulo: 'Registro del cierre',
      resultado: null,
      fecha: cierre ? fechaDelMotor(cierre.fecha) : leerFecha(texto(c.fechaCierre)),
      quien: cierre?.quien ?? null,
      campos: camposCierre,
      texto: null,
    });
  }

  // 5. Desenlace
  const desenlace =
    estado === 'cerrada'
      ? { titulo: 'Cerrado', fecha: c.fechaCierre, color: '#166534' }
      : estado === 'noViable'
        ? { titulo: 'Cerrado por viabilidad', fecha: c.fechaValidacion, color: '#B91C1C' }
        : estado === 'entregadaAVentas' && !conCierre
          ? { titulo: 'Entregado a ventas', fecha: c.fechaEntrega, color: '#166534' }
          : null;
  if (desenlace) {
    delProceso.push({
      clave: 'desenlace',
      tipo: 'desenlace',
      titulo: desenlace.titulo,
      resultado: { texto: 'Caso terminado', color: desenlace.color },
      fecha: leerFecha(texto(desenlace.fecha)),
      quien: null,
      campos: [],
      texto: null,
    });
  }

  // Un evento sin fecha toma la del anterior: así conserva su lugar en el proceso al ordenar.
  let previa = Number.NEGATIVE_INFINITY;
  const conOrden = delProceso.map((ev, i) => {
    const t = MILIS(ev.fecha);
    previa = t === null ? previa : Math.max(previa, t);
    return { ev, t: previa, i };
  });
  const comentarios = e.comentarios.map((cm, j) => ({
    ev: {
      clave: `comentario-${cm.id}`,
      tipo: 'comentario' as const,
      titulo: `Comentario de ${cm.autor}`,
      resultado: null,
      fecha: fechaDelMotor(cm.fecha),
      quien: cm.autor,
      campos: [],
      texto: cm.contenido,
    },
    t: MILIS(fechaDelMotor(cm.fecha)) ?? Number.POSITIVE_INFINITY,
    i: delProceso.length + j,
  }));
  const eventos = [...conOrden, ...comentarios].sort((a, b) => a.t - b.t || a.i - b.i).map((x) => x.ev);
  return { eventos, enCurso: desenlace === null, avisos };
}

// ------------------------------------------------------------------------------------------------ lectura

interface TareaArchivadaDelMotor {
  name: string;
  displayName?: string;
  state?: string;
  archivedDate?: string;
  executedBy?: { firstname?: string; lastname?: string; userName?: string } | string;
}

function personaDe(u: TareaArchivadaDelMotor['executedBy']): string | null {
  if (typeof u !== 'object' || !u) return null;
  return [u.firstname, u.lastname].filter(Boolean).join(' ').trim() || u.userName || null;
}

/** Una tarea archivada del motor a la forma del historial (pura). */
export function tareaDelCaso(t: TareaArchivadaDelMotor): TareaDelCaso {
  return {
    nombre: t.displayName || t.name,
    fecha: t.archivedDate ?? '',
    quien: personaDe(t.executedBy),
    completada: !t.state || t.state === 'completed',
  };
}

/** Las tareas archivadas del caso (de todas las personas), de la más antigua a la más reciente. */
export async function cargarTareasDelCaso(caseId: string): Promise<TareaDelCaso[]> {
  const { elementos } = await peticionPaginada<TareaArchivadaDelMotor>(
    consulta('/bpm/archivedHumanTask', { caseId }, { porPagina: 100, despliega: ['executedBy'], orden: 'archivedDate ASC' }),
  );
  return elementos.map(tareaDelCaso);
}

interface DocumentoDelMotor {
  id?: string;
  sourceObjectId?: string;
  name?: string;
  fileName?: string;
  contentStorageId?: string;
  index?: number | string;
}

/** Los adjuntos de un listado de documentos del motor (pura): solo `adjuntosPropuesta`, sin repetidos, por su índice. */
export function adjuntosDe(docs: readonly DocumentoDelMotor[]): Adjunto[] {
  const vistos = new Set<string>();
  return docs
    .filter((d) => d.name === DOCUMENTO_ADJUNTOS)
    .filter((d) => {
      const k = String(d.sourceObjectId ?? d.id ?? d.contentStorageId ?? '');
      return k && vistos.has(k) ? false : (vistos.add(k), true);
    })
    .sort((a, b) => Number(a.index ?? 0) - Number(b.index ?? 0))
    .map((d) => ({
      nombre: d.fileName?.trim() || 'Adjunto sin nombre',
      url: urlDeDescargaDeDocumento({ nombreArchivo: d.fileName, contentStorageId: d.contentStorageId }),
    }));
}

/** Los adjuntos de la propuesta: del caso vivo o, si terminó, de sus documentos archivados. */
export async function cargarAdjuntos(caseId: string, terminado: boolean): Promise<Adjunto[]> {
  const recurso = terminado ? '/bpm/archivedCaseDocument' : '/bpm/caseDocument';
  const { elementos } = await peticionPaginada<DocumentoDelMotor>(
    consulta(recurso, { caseId, name: DOCUMENTO_ADJUNTOS }, { porPagina: 100 }),
  );
  return adjuntosDe(elementos);
}

/**
 * Lee todo el historial de un caso. El objeto del caso es imprescindible (sin él, error); lo demás, si falla, se dice y
 * el historial se muestra con lo que haya.
 */
export async function cargarHistorial(
  caseId: string,
  version: string,
  terminado: boolean,
  leer: (id: string) => Promise<Readonly<Record<string, unknown>>> = leerCaso,
): Promise<Historial> {
  const [caso, tareas, comentarios, adjuntos] = await Promise.allSettled([
    leer(caseId),
    cargarTareasDelCaso(caseId),
    cargarComentarios(caseId, true),
    cargarAdjuntos(caseId, terminado),
  ]);
  if (caso.status === 'rejected') throw caso.reason;
  const h = construirHistorial({
    caso: caso.value ?? {},
    version,
    tareas: tareas.status === 'fulfilled' ? tareas.value : null,
    comentarios: comentarios.status === 'fulfilled' ? comentarios.value : [],
    adjuntos: adjuntos.status === 'fulfilled' ? adjuntos.value : null,
  });
  if (comentarios.status === 'rejected') h.avisos.push('No se pudieron leer los comentarios del caso.');
  return h;
}
