/**
 * Datos del portal de tareas (`portalTareas`): todo sale de Bonita o de HubSpot, nada se inventa.
 *
 *  - La usuaria: la sesión (`system/session`) y su usuario (`identity/user`, con `professional_data`).
 *  - Sus tareas abiertas: `bpm/humanTask` listas para ella (`state=ready`, `user_id=<yo>`; el actor filter ya se las
 *    asignó). Las realizadas: `bpm/archivedHumanTask` asignadas a ella.
 *  - Por caso, el objeto `Preventa` (extensión de consultas, `$lib/bonita/caso`): el `ticketId`, el `estado`, el
 *    `resultadoValidacion`, la consultora y las fechas de cada etapa. Y de HubSpot, el resumen del ticket (asunto,
 *    prioridad, cliente y `fecha_de_vencimiento`) por la extensión propia `GET /API/extension/preventa/resumen?ticketIds=`
 *    (el token de HubSpot nunca llega al navegador).
 *  - Comentarios del caso: `bpm/comment` (y `bpm/archivedComment` si el caso ya terminó); publicar, `POST bpm/comment`
 *    con el token CSRF (lo pone `peticion` en toda escritura).
 *  - La foto de perfil: el icono del usuario en Bonita (`icon` de `identity/user`); se guarda por la extensión propia
 *    `POST /API/extension/preventa/fotoDePerfil`.
 *
 * Lo puro (vencimiento, fechas, prioridades, resultado, recorrido del caso, iniciales, recuentos) está separado y
 * probado en `datos.test.ts`.
 */

import { peticion, peticionPaginada } from '$lib/bonita/cliente';
import { consulta } from '$lib/bonita/bandeja';
import { leerCaso } from '$lib/bonita/caso';

// ------------------------------------------------------------------------------------------------ proceso

/** Las tareas humanas de `GestionPreventa` (nombre de la tarea en el `.proc`, ver `docs/07-bonita/bpmn.md`). */
export const TAREA_VALIDAR = 'Validar la solicitud';
export const TAREA_DISENAR = 'Diseñar la propuesta';
/** Tercera tarea humana, desde la versión 1.7 del pool (`30_registrarCierre`). */
export const TAREA_CERRAR = 'Registrar el cierre';
/** «Mis tareas por etapa»: las etapas humanas del proceso, en su orden, aunque estén a 0. */
export const ETAPAS_DEL_PROCESO: readonly string[] = [TAREA_VALIDAR, TAREA_DISENAR, TAREA_CERRAR];

/** Primera versión del pool con la tarea de cierre: los casos de versiones anteriores terminaban en «Entregado a ventas». */
export const VERSION_CON_CIERRE = '1.7';

/**
 * ¿La versión del proceso es anterior a la que trae «Registrar el cierre»? Compara por números («1.6» < «1.7» <
 * «1.10»). Sin versión (no se pudo leer) se toma la vigente, con cierre.
 */
export function versionSinCierre(version: string | null | undefined): boolean {
  if (!version || !/^\d+(\.\d+)*$/.test(version.trim())) return false;
  const a = version.trim().split('.').map(Number);
  const b = VERSION_CON_CIERRE.split('.').map(Number);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const x = a[i] ?? 0;
    const y = b[i] ?? 0;
    if (x !== y) return x < y;
  }
  return false;
}

// ------------------------------------------------------------------------------------------------ usuaria

export interface Usuaria {
  id: string;
  /** Nombre de inicio de sesión (`viviana.velasquez`). */
  usuario: string;
  /** Lo que se muestra: el nombre de pila de Bonita o, sin él, el usuario con mayúscula inicial. */
  nombre: string;
  /** El cargo de Bonita (`job_title`); vacío si no tiene. */
  rol: string;
  iniciales: string;
  /** Correo profesional (o, sin él, el personal); vacío si no hay. */
  correo: string;
  /** La foto de perfil (icono de Bonita, `/bonita/API/avatars/<id>?v=…`); vacía con el icono por defecto. */
  foto: string;
}

interface SesionDelMotor {
  user_id: string;
  user_name: string;
}

interface UsuarioDelMotor {
  firstname?: string;
  lastname?: string;
  userName?: string;
  job_title?: string;
  professional_data?: { email?: string } | string | null;
  personnal_data?: { email?: string } | string | null;
  icon?: string;
}

/** «viviana.velasquez» -> «Viviana.velasquez». */
export function conMayuscula(texto: string): string {
  return texto ? texto.charAt(0).toUpperCase() + texto.slice(1) : texto;
}

/**
 * Dos iniciales del nombre mostrado: la primera y la última palabra, separadas por espacios, puntos, guiones o guiones
 * bajos («Viviana.velasquez» -> «VV», «Ana María Pérez» -> «AP»); con una sola palabra, su primera letra.
 */
export function iniciales(nombre: string, usuario = ''): string {
  const partes = (nombre || usuario).split(/[\s._-]+/).filter(Boolean);
  if (partes.length === 0) return '?';
  const primera = partes[0].charAt(0);
  const ultima = partes.length > 1 ? partes[partes.length - 1].charAt(0) : '';
  return (primera + ultima).toUpperCase();
}

/** La primera parte del nombre, con mayúscula («Viviana.velasquez» -> «Viviana»): la consultora en las listas. */
export function nombreCorto(nombre: string): string {
  return conMayuscula(nombre.split(/[\s.]+/).filter(Boolean)[0] ?? nombre);
}

function correoDe(dato: UsuarioDelMotor['professional_data']): string {
  return typeof dato === 'object' && dato && typeof dato.email === 'string' ? dato.email.trim() : '';
}

/** La usuaria a partir de lo que devuelve el motor (pura). */
export function usuariaDe(sesion: SesionDelMotor, u: UsuarioDelMotor | null): Usuaria {
  const usuario = sesion.user_name;
  const nombre = u?.firstname?.trim() || conMayuscula(usuario);
  return {
    id: String(sesion.user_id),
    usuario,
    nombre,
    rol: u?.job_title?.trim() ?? '',
    iniciales: iniciales(nombre, usuario),
    correo: correoDe(u?.professional_data) || correoDe(u?.personnal_data),
    foto: fotoDeIcono(u?.icon, Date.now()),
  };
}

export async function cargarUsuaria(): Promise<Usuaria> {
  const sesion = await peticion<SesionDelMotor>('/system/session/unusedId');
  let u: UsuarioDelMotor | null = null;
  try {
    u = await peticion<UsuarioDelMotor>(
      `/identity/user/${encodeURIComponent(String(sesion.user_id))}?d=professional_data&d=personnal_data`,
    );
  } catch {
    // Sin el usuario se muestra el de la sesión: no es un error de la página.
  }
  return usuariaDe(sesion, u);
}

// ------------------------------------------------------------------------------------------------ tareas

export type Vencimiento = 'vencida' | 'porVencer' | 'enPlazo' | 'sinFecha';

export interface ResumenTicket {
  id: string;
  asunto: string | null;
  prioridad: string | null;
  fechaVencimiento: string | null;
  cliente: string | null;
  clienteOrigen: string | null;
}

/** Lo que el portal usa del objeto `Preventa` del caso (atributos del BDM, `docs/07-bonita/bdm.md`). */
export interface DatosDelCaso {
  /**
   * `recibida`, `asignada`, `validada`, `bloqueada`, `noViable`, `propuestaDisenada`, `entregadaAVentas` o, desde la
   * versión 1.7, `cerrada` (tras «Registrar el cierre»).
   */
  estado: string | null;
  /** `viable`, `bloqueado` o `no_viable` (la última validación). */
  resultadoValidacion: string | null;
  /** La consultora del caso (de `param_consultores`). */
  consultor: string | null;
  fechaRecepcion: string | null;
  fechaValidacion: string | null;
  fechaPropuesta: string | null;
  fechaEntrega: string | null;
  /** Cierre del caso (versión 1.7, `31_cerrarTicket`); vacía en los casos de la 1.6. */
  fechaCierre: string | null;
}

export interface Tarea {
  /** El id del motor (en una realizada, el del registro archivado). */
  id: string;
  /** El id de la tarea (en una realizada, `sourceObjectId`): el mismo para todos sus registros. */
  idOrigen: string;
  /** El nombre visible de la tarea (`displayName`). */
  nombre: string;
  caseId: string;
  proceso: string;
  /** Versión del proceso de la tarea (`processId.version`, «1.7»); vacía si el motor no la dio. */
  versionProceso: string;
  /** `true` si viene de `archivedHumanTask`. */
  realizada: boolean;
  /** `state` del motor (`ready`, `completed`…). */
  estadoMotor: string;
  /** Cuándo quedó lista (abiertas) o cuándo se archivó (realizadas), como la da el motor. */
  fecha: string;
  /** Orden de creación en el motor (para desempatar como el proceso). */
  orden: number;
  ticketId: string | null;
  /** El resumen de HubSpot; `null` si no se pudo leer (o el caso no tiene ticket). */
  ticket: ResumenTicket | null;
  /** El objeto `Preventa` del caso; `null` si no se pudo leer. */
  caso: DatosDelCaso | null;
  /** `true` si falló la lectura del caso o de HubSpot (no es lo mismo que «sin fecha»). */
  sinDatosHubspot: boolean;
}

interface TareaDelMotor {
  id: string;
  name: string;
  displayName?: string;
  caseId: string;
  rootCaseId?: string;
  sourceObjectId?: string;
  state?: string;
  reached_state_date?: string;
  archivedDate?: string;
  processId?: { displayName?: string; name?: string; version?: string } | string;
}

function procesoDe(p: TareaDelMotor['processId']): string {
  if (typeof p === 'object' && p) return p.displayName || p.name || '';
  return '';
}

function versionDe(p: TareaDelMotor['processId']): string {
  return typeof p === 'object' && p && typeof p.version === 'string' ? p.version.trim() : '';
}

/** Una tarea del motor a la forma del portal (pura). */
export function tareaDe(t: TareaDelMotor, realizada = false): Tarea {
  const origen = String(realizada ? t.sourceObjectId ?? t.id : t.id);
  return {
    id: String(t.id),
    idOrigen: origen,
    nombre: t.displayName || t.name,
    caseId: String(t.rootCaseId || t.caseId),
    proceso: procesoDe(t.processId),
    versionProceso: versionDe(t.processId),
    realizada,
    estadoMotor: t.state ?? '',
    fecha: (realizada ? t.archivedDate : t.reached_state_date) ?? '',
    orden: Number(origen) || 0,
    ticketId: null,
    ticket: null,
    caso: null,
    sinDatosHubspot: false,
  };
}

/** Clave única en el portal: los ids de abiertas y archivadas son de series distintas y pueden coincidir. */
export function claveDe(t: Tarea): string {
  return `${t.realizada ? 'h' : 'a'}${t.id}`;
}

/** «#48000000001» (el ticket de HubSpot, como el diseño) o, si el caso no tiene ticket, «Caso #12». */
export function referenciaDe(t: Tarea): string {
  return t.ticketId ? `#${t.ticketId}` : `Caso #${t.caseId}`;
}

/** El cliente del ticket (empresa, Negocio o asunto, lo que da la extensión); sin él, lo que pasó. */
export function clienteDe(t: Tarea, completando = false): string {
  if (t.ticket?.cliente) return t.ticket.cliente;
  if (completando) return 'Cargando…';
  if (t.sinDatosHubspot) return 'Cliente no disponible';
  return t.ticketId ? 'Sin cliente en HubSpot' : 'Sin ticket';
}

/** La consultora del caso (`Preventa.consultor`) o, sin el caso, la persona de la sesión (sus tareas son suyas). */
export function consultoraDe(t: Tarea, usuaria: Usuaria | null): string {
  const nombre = t.caso?.consultor ?? usuaria?.nombre ?? '';
  return nombre ? nombreCorto(nombre) : '—';
}

/** Máximo que se lee de cada lista (una persona no debería tener más abiertas; las realizadas dicen su total). */
export const MAXIMO_POR_LISTA = 100;

export async function cargarAbiertas(idUsuaria: string): Promise<Tarea[]> {
  const { elementos } = await peticionPaginada<TareaDelMotor>(
    consulta(
      '/bpm/humanTask',
      { state: 'ready', user_id: idUsuaria },
      { porPagina: MAXIMO_POR_LISTA, despliega: ['processId'] },
    ),
  );
  return elementos.map((t) => tareaDe(t));
}

export async function cargarRealizadas(idUsuaria: string): Promise<{ tareas: Tarea[]; total: number }> {
  const { elementos, total } = await peticionPaginada<TareaDelMotor>(
    consulta(
      '/bpm/archivedHumanTask',
      { assigned_id: idUsuaria },
      { porPagina: MAXIMO_POR_LISTA, despliega: ['processId'], orden: 'archivedDate DESC' },
    ),
  );
  // Un registro por tarea: si el motor archivara la misma tarea dos veces, vale el más reciente (el primero).
  const vistas = new Set<string>();
  const tareas = elementos
    .map((t) => tareaDe(t, true))
    .filter((t) => (vistas.has(t.idOrigen) ? false : (vistas.add(t.idOrigen), true)));
  return { tareas, total: total ?? elementos.length };
}

/** Máximo de tickets por petición al resumen (el mismo tope que la extensión). */
export const TICKETS_POR_PETICION = 50;

export async function leerResumenes(ids: readonly string[]): Promise<Record<string, ResumenTicket | null>> {
  const out: Record<string, ResumenTicket | null> = {};
  for (let i = 0; i < ids.length; i += TICKETS_POR_PETICION) {
    const lote = ids.slice(i, i + TICKETS_POR_PETICION);
    const r = await peticion<{ tickets: Record<string, ResumenTicket | null> }>(
      `/extension/preventa/resumen?ticketIds=${encodeURIComponent(lote.join(','))}`,
    );
    Object.assign(out, r?.tickets ?? {});
  }
  return out;
}

function textoDe(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  const s = String(v).trim();
  return s ? s : null;
}

/** Lo que el portal usa del objeto `Preventa` (pura). */
export function datosDelCaso(o: Record<string, unknown>): DatosDelCaso {
  return {
    estado: textoDe(o.estado),
    resultadoValidacion: textoDe(o.resultadoValidacion),
    consultor: textoDe(o.consultor),
    fechaRecepcion: textoDe(o.fechaRecepcion),
    fechaValidacion: textoDe(o.fechaValidacion),
    fechaPropuesta: textoDe(o.fechaPropuesta),
    fechaEntrega: textoDe(o.fechaEntrega),
    fechaCierre: textoDe(o.fechaCierre),
  };
}

/**
 * Completa las tareas con el objeto `Preventa` de su caso y el resumen de HubSpot de su ticket. Un caso que no se puede
 * leer o un fallo de HubSpot no tumban la lista: esas tareas quedan con `sinDatosHubspot`.
 */
export async function completarConHubspot(
  tareas: Tarea[],
  leer: (caseId: string) => Promise<Record<string, unknown>> = leerCaso,
  resumenes: (ids: readonly string[]) => Promise<Record<string, ResumenTicket | null>> = leerResumenes,
): Promise<Tarea[]> {
  const casos = [...new Set(tareas.map((t) => t.caseId))];
  const leidos = new Map<string, { ticketId: string | null; caso: DatosDelCaso }>();
  await Promise.all(
    casos.map(async (c) => {
      try {
        const objeto = (await leer(c)) ?? {};
        leidos.set(c, { ticketId: textoDe(objeto.ticketId), caso: datosDelCaso(objeto) });
      } catch {
        // Sin entrada en el mapa: el caso no se pudo leer.
      }
    }),
  );
  const ids = [...new Set([...leidos.values()].map((l) => l.ticketId).filter((v): v is string => v !== null))];
  let porTicket: Record<string, ResumenTicket | null> | null = {};
  if (ids.length) {
    try {
      porTicket = await resumenes(ids);
    } catch {
      porTicket = null;
    }
  }
  return tareas.map((t) => {
    const l = leidos.get(t.caseId);
    if (l === undefined) return { ...t, sinDatosHubspot: true };
    if (l.ticketId === null) return { ...t, ticketId: null, caso: l.caso };
    if (porTicket === null) return { ...t, ticketId: l.ticketId, caso: l.caso, sinDatosHubspot: true };
    return { ...t, ticketId: l.ticketId, caso: l.caso, ticket: porTicket[l.ticketId] ?? null };
  });
}

// ------------------------------------------------------------------------------------------------ fechas

/**
 * Una fecha de HubSpot o del BDM. Una propiedad `datetime` llega como ISO 8601 (o como milisegundos); una `date`, como
 * `aaaa-mm-dd` (se toma el final de ese día, hora local). Vacía o ilegible: `null`.
 */
export function leerFecha(v: string | null | undefined): Date | null {
  if (v === null || v === undefined) return null;
  const s = String(v).trim();
  if (!s) return null;
  if (/^\d{10,}$/.test(s)) return new Date(Number(s));
  const dia = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (dia) return new Date(Number(dia[1]), Number(dia[2]) - 1, Number(dia[3]), 23, 59, 59);
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Una fecha del motor de Bonita (`2026-11-30 10:00:52.249`, hora del servidor). */
export function fechaDelMotor(v: string): Date | null {
  if (!v) return null;
  const d = new Date(v.includes('T') ? v : v.replace(' ', 'T'));
  return Number.isNaN(d.getTime()) ? null : d;
}

export const HORAS_POR_VENCER = 24;
const HORA_MS = 3600 * 1000;

export function vencimientoDe(vence: Date | null, ahora: Date): Vencimiento {
  if (!vence) return 'sinFecha';
  const faltan = vence.getTime() - ahora.getTime();
  if (faltan <= 0) return 'vencida';
  if (faltan < HORAS_POR_VENCER * HORA_MS) return 'porVencer';
  return 'enPlazo';
}

export function venceDe(t: Tarea): Date | null {
  return leerFecha(t.ticket?.fechaVencimiento);
}

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const dos = (n: number) => String(n).padStart(2, '0');

/** «5:00 p. m.» (hora local, como el diseño). */
function hora(d: Date): string {
  const h = d.getHours() % 12 || 12;
  return `${h}:${dos(d.getMinutes())} ${d.getHours() < 12 ? 'a. m.' : 'p. m.'}`;
}

/** «1 dic 2026, 5:00 p. m.» (hora local); sin fecha, «—». */
export function fechaDelDiseno(d: Date | null): string {
  return d ? `${d.getDate()} ${MESES[d.getMonth()]} ${d.getFullYear()}, ${hora(d)}` : '—';
}

/** «18 nov · 10:42 a. m.» (la fecha de un comentario); sin fecha, «—». */
export function fechaDeComentario(d: Date | null): string {
  return d ? `${d.getDate()} ${MESES[d.getMonth()]} · ${hora(d)}` : '—';
}

/** El lunes de esta semana a las 00:00 (hora local). */
export function inicioDeSemana(ahora: Date): Date {
  const d = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate());
  const desdeLunes = (d.getDay() + 6) % 7;
  d.setDate(d.getDate() - desdeLunes);
  return d;
}

export interface Pastilla {
  texto: string;
  fondo: string;
  color: string;
}

/**
 * «Tiempo restante» del diseño: «Vencido hace 5 h» / «Vencido hace 3 días» (rojo), «Vence en 23 h» (ámbar, menos de
 * 24 h), «Vence en 30 h» / «En 4 días» (verde) y «Sin fecha» (gris), el caso normal: casi ningún ticket tiene
 * `fecha_de_vencimiento`.
 */
export function tiempoRestante(vence: Date | null, ahora: Date): Pastilla {
  if (!vence) return { texto: 'Sin fecha', fondo: '#F3F3F5', color: '#6B6E7A' };
  const ms = vence.getTime() - ahora.getTime();
  const horas = Math.round(Math.abs(ms) / HORA_MS);
  if (ms <= 0) {
    const texto =
      horas < 1 ? 'Vencido hace menos de 1 h' : horas < 48 ? `Vencido hace ${horas} h` : `Vencido hace ${Math.round(horas / 24)} días`;
    return { texto, fondo: '#FDE8E8', color: '#B91C1C' };
  }
  if (ms < HORAS_POR_VENCER * HORA_MS) {
    return { texto: horas < 1 ? 'Vence en menos de 1 h' : `Vence en ${horas} h`, fondo: '#FDF3E3', color: '#92400E' };
  }
  return { texto: horas < 48 ? `Vence en ${horas} h` : `En ${Math.round(horas / 24)} días`, fondo: '#E6F5EC', color: '#166534' };
}

/** El color del texto de «Vencimiento» en «Próximas tareas» (rojo si vence en menos de 24 h o ya venció). */
export const COLOR_DEL_VENCIMIENTO: Readonly<Record<Vencimiento, string>> = {
  vencida: '#C0262D',
  porVencer: '#C0262D',
  enPlazo: '#3A3A40',
  sinFecha: '#6B6E7A',
};

// ------------------------------------------------------------------------------------------------ prioridad

export interface Prioridad extends Pastilla {
  alta: boolean;
}

const PRIORIDADES: Readonly<Record<string, [texto: string, fondo: string, color: string]>> = {
  URGENT: ['Urgente', '#FDE8E8', '#B91C1C'],
  HIGH: ['Alta', '#E3FAF8', '#000C4C'],
  MEDIUM: ['Media', '#FDF3E3', '#92400E'],
  LOW: ['Baja', '#E6F5EC', '#166534'],
};

/** La prioridad de HubSpot (`hs_ticket_priority`) en español, con los colores del diseño; sin prioridad, `null`. */
export function prioridadDe(valor: string | null | undefined): Prioridad | null {
  if (!valor) return null;
  const clave = valor.toUpperCase();
  const [texto, fondo, color] = PRIORIDADES[clave] ?? [valor, '#F3F3F5', '#6B6E7A'];
  return { texto, fondo, color, alta: clave === 'HIGH' || clave === 'URGENT' };
}

// ------------------------------------------------------------------------------------------------ inicio

export interface Etapa {
  nombre: string;
  cuenta: number;
}

/**
 * «Mis tareas por etapa»: cuántas tareas abiertas hay de cada tarea humana del proceso (las tres, también con 0) y,
 * después, de cualquier otra tarea que tenga abierta (otro proceso), en el orden en que el motor las creó.
 */
export function etapas(abiertas: readonly Tarea[]): Etapa[] {
  const otras = new Map<string, number>();
  for (const t of abiertas) {
    if (ETAPAS_DEL_PROCESO.includes(t.nombre)) continue;
    const previo = otras.get(t.nombre);
    if (previo === undefined || t.orden < previo) otras.set(t.nombre, t.orden);
  }
  const nombres = [
    ...ETAPAS_DEL_PROCESO,
    ...[...otras.entries()].sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0], 'es')).map(([n]) => n),
  ];
  return nombres.map((nombre) => ({ nombre, cuenta: abiertas.filter((t) => t.nombre === nombre).length }));
}

export interface Alerta {
  tarea: Tarea;
  motivo: 'Vencida' | 'Por vencer' | 'Prioridad alta';
  color: string;
}

/** Tareas abiertas vencidas, por vencer o de prioridad alta (una alerta por tarea, la más grave). */
export function alertas(abiertas: readonly Tarea[], ahora: Date): Alerta[] {
  const out: Alerta[] = [];
  for (const t of abiertas) {
    const v = vencimientoDe(venceDe(t), ahora);
    if (v === 'vencida') out.push({ tarea: t, motivo: 'Vencida', color: '#C0262D' });
    else if (v === 'porVencer') out.push({ tarea: t, motivo: 'Por vencer', color: '#D97706' });
    else if (prioridadDe(t.ticket?.prioridad)?.alta) out.push({ tarea: t, motivo: 'Prioridad alta', color: '#C0262D' });
  }
  const peso = { Vencida: 0, 'Por vencer': 1, 'Prioridad alta': 2 } as const;
  return out.sort((a, b) => peso[a.motivo] - peso[b.motivo]);
}

/** Por fecha de vencimiento, de la más próxima a la más lejana; las que no tienen, al final (en orden de creación). */
export function porVencimiento(tareas: readonly Tarea[]): Tarea[] {
  const clave = (t: Tarea) => venceDe(t)?.getTime() ?? Number.POSITIVE_INFINITY;
  return [...tareas].sort((a, b) => {
    const ca = clave(a);
    const cb = clave(b);
    return ca === cb ? a.orden - b.orden : ca < cb ? -1 : 1;
  });
}

/** Realizadas desde el lunes de esta semana (solo las completadas). */
export function realizadasEstaSemana(realizadas: readonly Tarea[], ahora: Date): number {
  const desde = inicioDeSemana(ahora).getTime();
  return realizadas.filter(
    (t) => (t.estadoMotor === '' || t.estadoMotor === 'completed') && (fechaDelMotor(t.fecha)?.getTime() ?? 0) >= desde,
  ).length;
}

// ------------------------------------------------------------------------------------------------ resultado

export interface Resultado {
  texto: 'Viable' | 'Bloqueado' | 'No viable' | 'Propuesta lista' | 'Cerrado';
  color: string;
  /** Qué pasó después en el proceso (`docs/07-bonita/bpmn.md`, mapa de estados del ticket). */
  descripcion: string;
}

const RESULTADOS: Readonly<Record<'viable' | 'bloqueado' | 'no_viable' | 'propuesta' | 'cierre', Resultado>> = {
  viable: { texto: 'Viable', color: '#166534', descripcion: 'La solicitud pasa a Diseño de la propuesta.' },
  bloqueado: {
    texto: 'Bloqueado',
    color: '#92400E',
    descripcion: 'El ticket queda «En espera información del lead» hasta que llegue lo que falta.',
  },
  no_viable: { texto: 'No viable', color: '#B91C1C', descripcion: 'El ticket se cierra como «cerrado por viabilidad».' },
  propuesta: { texto: 'Propuesta lista', color: '#166534', descripcion: 'El ticket pasa a «Entregado a ventas».' },
  cierre: {
    texto: 'Cerrado',
    color: '#166534',
    descripcion: 'Los enlaces quedaron en el Negocio y el ticket pasó a «Cerrado». El caso terminó.',
  },
};

const ESTADOS_CON_PROPUESTA = ['propuestaDisenada', 'entregadaAVentas', 'cerrada'];
/** Estados en los que el caso ya terminó, en cualquier versión: cerrado al registrar el cierre o por viabilidad. */
const ESTADOS_FINALES = ['cerrada', 'noViable'];

/**
 * ¿El caso ya terminó (según su `Preventa.estado`)? `false` si no se sabe. «Entregado a ventas» era el final hasta la
 * versión 1.6; desde la 1.7 al caso le queda «Registrar el cierre», así que solo cuenta como terminado si la tarea es de
 * un proceso anterior (`versionProceso`, de `processId.version`).
 */
export function casoTerminado(caso: DatosDelCaso | null, versionProceso = ''): boolean {
  const estado = caso?.estado;
  if (!estado) return false;
  if (ESTADOS_FINALES.includes(estado)) return true;
  return estado === 'entregadaAVentas' && versionSinCierre(versionProceso);
}

/**
 * El resultado de una tarea realizada, deducido de datos reales (nunca inventado; sin datos, `null` = «—»):
 *
 *  - «Diseñar la propuesta» solo tiene una salida en el proceso: si el caso está en `propuestaDisenada`,
 *    `entregadaAVentas` o `cerrada`, «Propuesta lista».
 *  - «Registrar el cierre» (versión 1.7): con el caso en `cerrada`, «Cerrado».
 *  - «Validar la solicitud»: la única forma de que el mismo caso tenga OTRA validación después es «bloqueado»
 *    (`gwXor_1` → `12_pasarAEnEspera` → `10_validarSolicitud`); si la hay (abierta o archivada más tarde), fue
 *    «Bloqueado». Si es la última, vale `Preventa.resultadoValidacion` (que guarda la última validación).
 *  - Una tarea que el motor no archivó como `completed` (anulada, omitida) no tiene resultado.
 */
export function resultadoDe(t: Tarea, todas: readonly Tarea[]): Resultado | null {
  if (!t.realizada || (t.estadoMotor !== '' && t.estadoMotor !== 'completed')) return null;
  if (t.nombre === TAREA_DISENAR) {
    return t.caso?.estado && ESTADOS_CON_PROPUESTA.includes(t.caso.estado) ? RESULTADOS.propuesta : null;
  }
  if (t.nombre === TAREA_CERRAR) return t.caso?.estado === 'cerrada' ? RESULTADOS.cierre : null;
  if (t.nombre !== TAREA_VALIDAR) return null;
  const cuando = fechaDelMotor(t.fecha)?.getTime() ?? 0;
  const otraDespues = todas.some(
    (o) =>
      o.caseId === t.caseId &&
      o.nombre === TAREA_VALIDAR &&
      o.idOrigen !== t.idOrigen &&
      (!o.realizada || (fechaDelMotor(o.fecha)?.getTime() ?? 0) > cuando),
  );
  if (otraDespues) return RESULTADOS.bloqueado;
  const r = t.caso?.resultadoValidacion;
  return r === 'viable' || r === 'bloqueado' || r === 'no_viable' ? RESULTADOS[r] : null;
}

// ------------------------------------------------------------------------------------------------ recorrido

export interface Paso {
  nombre: string;
  estado: 'hecho' | 'actual' | 'pendiente';
  /** «Completado · 27 nov 2026, 4:10 p. m.», «Etapa actual · Pendiente», «Pendiente»… */
  detalle: string;
}

/**
 * Los pasos de un recorrido: sus nombres, el paso automático del final (el que se ve «En curso», no «Pendiente»), en qué
 * paso está el caso según `Preventa.estado` (su índice; `pasos.length` = terminado) y la fecha de cada paso.
 */
interface Recorrido {
  pasos: readonly string[];
  automatico: number;
  pasoDelEstado: Readonly<Record<string, number>>;
  fechas: (c: DatosDelCaso | null) => (string | null | undefined)[];
}

/** Versión 1.7 en adelante: tras diseñar, «Registrar el cierre» y el ticket «Cerrado». */
const CON_CIERRE: Recorrido = {
  pasos: ['Solicitud recibida', TAREA_VALIDAR, TAREA_DISENAR, TAREA_CERRAR, 'Cerrado'],
  automatico: 4,
  pasoDelEstado: { recibida: 1, asignada: 1, bloqueada: 1, validada: 2, propuestaDisenada: 3, entregadaAVentas: 3, cerrada: 5 },
  fechas: (c) => [c?.fechaRecepcion, c?.fechaValidacion, c?.fechaPropuesta, c?.fechaCierre, c?.fechaCierre],
};

/** Hasta la versión 1.6: el caso terminaba con el ticket «Entregado a ventas» (se cerraba a mano en HubSpot). */
const SIN_CIERRE: Recorrido = {
  pasos: ['Solicitud recibida', TAREA_VALIDAR, TAREA_DISENAR, 'Entregado a ventas'],
  automatico: 3,
  pasoDelEstado: { recibida: 1, asignada: 1, bloqueada: 1, validada: 2, propuestaDisenada: 3, entregadaAVentas: 4 },
  fechas: (c) => [c?.fechaRecepcion, c?.fechaValidacion, c?.fechaPropuesta, c?.fechaEntrega],
};

const PASOS_NO_VIABLE = ['Solicitud recibida', TAREA_VALIDAR, 'Cerrado por viabilidad'] as const;

function completado(fecha: string | null | undefined, extra?: string): string {
  const d = leerFecha(fecha);
  return ['Completado', extra, d ? fechaDelDiseno(d) : null].filter(Boolean).join(' · ');
}

/**
 * «Recorrido del caso»: los pasos reales de `GestionPreventa` (`docs/07-bonita/bpmn.md`) —la solicitud que abre el
 * caso, las tareas humanas y el final— marcados con el `Preventa.estado` del caso y las fechas que guarda. Desde la
 * versión 1.7 son «Validar la solicitud», «Diseñar la propuesta», «Registrar el cierre» y «Cerrado»; un caso de un
 * proceso anterior (`versionProceso` < 1.7) termina en «Entregado a ventas»; con la validación «no viable», en «Cerrado
 * por viabilidad». Sin el objeto del caso, se deduce de la tarea elegida (y lo que no se sabe se dice). Una tarea de
 * otro proceso: `null`.
 */
export function recorrido(t: Tarea): Paso[] | null {
  const caso = t.caso;
  const validacion = caso?.resultadoValidacion;
  const textoValidacion =
    validacion === 'viable' || validacion === 'bloqueado' || validacion === 'no_viable' ? RESULTADOS[validacion].texto : undefined;

  if (caso?.estado === 'noViable') {
    const fechas = [caso.fechaRecepcion, caso.fechaValidacion, caso.fechaValidacion];
    return PASOS_NO_VIABLE.map((nombre, i) => ({
      nombre,
      estado: 'hecho',
      detalle: completado(fechas[i], i === 1 ? 'No viable' : undefined),
    }));
  }

  const r = caso?.estado !== 'cerrada' && versionSinCierre(t.versionProceso) ? SIN_CIERRE : CON_CIERRE;
  const fechas = r.fechas(caso);
  let actual = caso?.estado ? r.pasoDelEstado[caso.estado] : undefined;
  let desconocidoDesde = r.pasos.length; // desde qué paso no se sabe nada (sin datos del caso)
  if (actual === undefined) {
    const i = r.pasos.indexOf(t.nombre);
    if (i < 0) return null;
    actual = t.realizada ? i + 1 : i;
    if (t.realizada) desconocidoDesde = i + 1;
  }
  const enCurso = actual;
  return r.pasos.map((nombre, i) => {
    if (i < enCurso) {
      return { nombre, estado: 'hecho', detalle: completado(fechas[i], i === 1 ? textoValidacion : undefined) };
    }
    if (i >= desconocidoDesde) return { nombre, estado: 'pendiente', detalle: 'Sin datos del caso' };
    if (i === enCurso) {
      const extra = i === 1 && caso?.estado === 'bloqueada' ? 'volvió tras «Bloqueado»' : null;
      const detalle =
        i === r.automatico ? 'Etapa actual · En curso' : ['Etapa actual · Pendiente', extra].filter(Boolean).join(' · ');
      return { nombre, estado: 'actual', detalle };
    }
    return { nombre, estado: 'pendiente', detalle: 'Pendiente' };
  });
}

// ------------------------------------------------------------------------------------------------ comentarios

export interface Comentario {
  id: string;
  contenido: string;
  autor: string;
  iniciales: string;
  fecha: string;
}

interface ComentarioDelMotor {
  id: string;
  content: string;
  postDate: string;
  userId?: { userName?: string; firstname?: string; lastname?: string } | string;
}

export function comentarioDe(c: ComentarioDelMotor): Comentario {
  const u = c.userId;
  const autor =
    (typeof u === 'object' && u
      ? [u.firstname, u.lastname].filter(Boolean).join(' ').trim() || u.userName || ''
      : '') || 'Sistema';
  return { id: String(c.id), contenido: c.content, autor, iniciales: iniciales(autor), fecha: c.postDate };
}

function comentariosDe(recurso: string, caseId: string): Promise<Comentario[]> {
  return peticionPaginada<ComentarioDelMotor>(
    consulta(recurso, { processInstanceId: caseId }, { porPagina: 100, despliega: ['userId'], orden: 'postDate ASC' }),
  ).then(({ elementos }) => elementos.map(comentarioDe));
}

/**
 * Los comentarios del caso, del más antiguo al más reciente (el nuevo queda abajo, junto al campo). Con
 * `tambienArchivados` (una tarea realizada: su caso puede haber terminado) se leen también los de `archivedComment`,
 * que es donde el motor los guarda al cerrar el caso; basta con que responda una de las dos.
 */
export async function cargarComentarios(caseId: string, tambienArchivados = false): Promise<Comentario[]> {
  if (!tambienArchivados) return comentariosDe('/bpm/comment', caseId);
  const [vivos, archivados] = await Promise.allSettled([
    comentariosDe('/bpm/comment', caseId),
    comentariosDe('/bpm/archivedComment', caseId),
  ]);
  if (vivos.status === 'rejected' && archivados.status === 'rejected') throw vivos.reason;
  const todos = [
    ...(vivos.status === 'fulfilled' ? vivos.value : []),
    ...(archivados.status === 'fulfilled' ? archivados.value : []),
  ];
  const vistos = new Set<string>();
  return todos
    .filter((c) => (vistos.has(c.id) ? false : (vistos.add(c.id), true)))
    .sort((a, b) => (fechaDelMotor(a.fecha)?.getTime() ?? 0) - (fechaDelMotor(b.fecha)?.getTime() ?? 0));
}

/** Publica un comentario en el caso: `POST bpm/comment` (lleva el token CSRF, como toda escritura de `peticion`). */
export function publicarComentario(caseId: string, contenido: string): Promise<void> {
  return peticion<void>('/bpm/comment', { metodo: 'POST', cuerpo: { processInstanceId: caseId, content: contenido } });
}

// ------------------------------------------------------------------------------------------------ foto de perfil

/** La foto de perfil es el icono del usuario en Bonita: `identity/user` la da como `../API/avatars/<id>`. */
const ICONO_DE_BONITA = /^(?:\.\.\/|\/bonita\/)?API\/avatars\/(\d+)$/;

/**
 * La dirección de la foto a partir del `icon` del usuario de Bonita (`''` con el icono por defecto). Lleva `?v=` para
 * que el navegador no muestre la anterior tras cambiarla (Bonita reutiliza el mismo `avatars/<id>`).
 */
export function fotoDeIcono(icono: string | null | undefined, version = 0): string {
  const m = ICONO_DE_BONITA.exec(icono?.trim() ?? '');
  return m ? `/bonita/API/avatars/${m[1]}${version ? `?v=${version}` : ''}` : '';
}

/**
 * Solo una imagen en `data:` (lo que produce `recortarFoto`) o el avatar de Bonita (`/bonita/API/avatars/<id>`): lo
 * demás no se pinta (va dentro de un `url(…)` de CSS).
 */
export function fotoValida(foto: string | null | undefined): string {
  if (!foto) return '';
  return /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/.test(foto) ||
    /^\/bonita\/API\/avatars\/\d+(?:\?v=\d+)?$/.test(foto)
    ? foto
    : '';
}

/** La foto guardada en Bonita de la persona de la sesión, o `''`. */
export function leerFoto(usuaria: Usuaria): string {
  return fotoValida(usuaria.foto);
}

/**
 * Guarda la foto (`data:` de `recortarFoto`) como icono del usuario de la sesión en Bonita, o la quita con `''`, por la
 * extensión propia `POST /API/extension/preventa/fotoDePerfil` (solo cambia el icono de quien llama). Así aparece
 * también en el círculo de la barra del layout y en la ventana «Detalles del usuario».
 */
export async function guardarFoto(foto: string): Promise<void> {
  await peticion('/extension/preventa/fotoDePerfil', { metodo: 'POST', cuerpo: { imagen: foto } });
}

export const LADO_DE_FOTO = 240;

/** Recorta la imagen elegida al cuadrado central y la reduce a 240 px (JPEG), como el diseño. */
export function recortarFoto(archivo: File): Promise<string> {
  return new Promise((resolver, rechazar) => {
    const lector = new FileReader();
    lector.onerror = () => rechazar(new Error('No se pudo leer la imagen'));
    lector.onload = () => {
      const img = new Image();
      img.onerror = () => rechazar(new Error('No es una imagen'));
      img.onload = () => {
        const lienzo = document.createElement('canvas');
        const m = Math.min(img.width, img.height);
        lienzo.width = lienzo.height = LADO_DE_FOTO;
        const ctx = lienzo.getContext('2d');
        if (!ctx || !m) return rechazar(new Error('No se pudo procesar la imagen'));
        ctx.drawImage(img, (img.width - m) / 2, (img.height - m) / 2, m, m, 0, 0, LADO_DE_FOTO, LADO_DE_FOTO);
        resolver(lienzo.toDataURL('image/jpeg', 0.85));
      };
      img.src = String(lector.result);
    };
    lector.readAsDataURL(archivo);
  });
}

// ------------------------------------------------------------------------------------------------ sesión

export const URL_SALIR = '/bonita/logoutservice?redirect=true';
