/**
 * Datos del portal de tareas (`portalTareas`): todo sale de Bonita o de HubSpot, nada se inventa.
 *
 *  - La usuaria: la sesión (`system/session`) y su usuario (`identity/user`, con `professional_data`).
 *  - Sus tareas abiertas: `bpm/humanTask` listas para ella (`state=ready`, `user_id=<yo>`: las asignadas a ella y las
 *    del pool de sus actores). Las realizadas: `bpm/archivedHumanTask` asignadas a ella.
 *  - Por caso: el `ticketId` del objeto `Preventa` (extensión de consultas, `$lib/bonita/caso`) y, de HubSpot, el
 *    resumen del ticket (asunto, prioridad, cliente y `fecha_de_vencimiento`) por la extensión propia
 *    `GET /API/extension/preventa/resumen?ticketIds=` (el token de HubSpot nunca llega al navegador).
 *  - Comentarios del caso: `bpm/comment`. Tomar y liberar: `PUT bpm/humanTask/{id}` con `assigned_id`.
 *  - Idioma: el mismo mecanismo que el layout de Bonita (medido en `custompage_layoutBonita` 2026.2-u0): la cookie
 *    `BOS_Locale` con `path=/` y un año de vida, y recargar; la lista de idiomas, de `system/i18nlocale`.
 *
 * Lo puro (vencimiento, fechas, prioridades, iniciales, recuentos) está separado y probado en `datos.test.ts`.
 */

import { peticion, peticionPaginada } from '$lib/bonita/cliente';
import { consulta } from '$lib/bonita/bandeja';
import { leerCaso } from '$lib/bonita/caso';
import { PRIORIDADES } from '$lib/preventa/contexto';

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

/** La primera parte del nombre, con mayúscula («Viviana.velasquez» -> «Viviana»): la responsable en las alertas. */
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

export interface Tarea {
  id: string;
  /** El nombre visible de la tarea (`displayName`). */
  nombre: string;
  caseId: string;
  proceso: string;
  /** `assigned_id` del motor; vacío o `0` si nadie la tomó. */
  asignadaA: string;
  /** Cuándo quedó lista (abiertas) o cuándo se archivó (realizadas), como la da el motor. */
  fecha: string;
  /** Orden de creación en el motor (para ordenar las etapas como el proceso). */
  orden: number;
  ticketId: string | null;
  /** El resumen de HubSpot; `null` si no se pudo leer (o el caso no tiene ticket). */
  ticket: ResumenTicket | null;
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
  assigned_id?: string;
  reached_state_date?: string;
  archivedDate?: string;
  processId?: { displayName?: string; name?: string } | string;
}

function procesoDe(p: TareaDelMotor['processId']): string {
  if (typeof p === 'object' && p) return p.displayName || p.name || '';
  return '';
}

/** Una tarea del motor a la forma del portal (pura). */
export function tareaDe(t: TareaDelMotor, archivada = false): Tarea {
  const fuente = archivada ? t.sourceObjectId ?? t.id : t.id;
  return {
    id: String(t.id),
    nombre: t.displayName || t.name,
    caseId: String(t.rootCaseId || t.caseId),
    proceso: procesoDe(t.processId),
    asignadaA: String(t.assigned_id ?? ''),
    fecha: (archivada ? t.archivedDate : t.reached_state_date) ?? '',
    orden: Number(fuente) || 0,
    ticketId: null,
    ticket: null,
    sinDatosHubspot: false,
  };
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
  return { tareas: elementos.map((t) => tareaDe(t, true)), total: total ?? elementos.length };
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

/**
 * Completa las tareas con el ticket de su caso y su resumen de HubSpot. Un caso que no se puede leer (p. ej. ya
 * cerrado) o un fallo de HubSpot no tumban la lista: esas tareas quedan con `sinDatosHubspot`.
 */
export async function completarConHubspot(
  tareas: Tarea[],
  leer: (caseId: string) => Promise<Record<string, unknown>> = leerCaso,
  resumenes: (ids: readonly string[]) => Promise<Record<string, ResumenTicket | null>> = leerResumenes,
): Promise<Tarea[]> {
  const casos = [...new Set(tareas.map((t) => t.caseId))];
  const ticketDeCaso = new Map<string, string | null>();
  await Promise.all(
    casos.map(async (c) => {
      try {
        const objeto = await leer(c);
        const id = objeto?.ticketId;
        ticketDeCaso.set(c, id === null || id === undefined || id === '' ? null : String(id));
      } catch {
        // Sin entrada en el mapa: el caso no se pudo leer.
      }
    }),
  );
  const ids = [...new Set([...ticketDeCaso.values()].filter((v): v is string => typeof v === 'string'))];
  let porTicket: Record<string, ResumenTicket | null> | null = {};
  if (ids.length) {
    try {
      porTicket = await resumenes(ids);
    } catch {
      porTicket = null;
    }
  }
  return tareas.map((t) => {
    const ticketId = ticketDeCaso.get(t.caseId);
    if (ticketId === undefined) return { ...t, sinDatosHubspot: true };
    if (ticketId === null) return { ...t, ticketId: null };
    if (porTicket === null) return { ...t, ticketId, sinDatosHubspot: true };
    return { ...t, ticketId, ticket: porTicket[ticketId] ?? null };
  });
}

// ------------------------------------------------------------------------------------------------ fechas

/**
 * La fecha de vencimiento de HubSpot. Una propiedad `datetime` llega como ISO 8601 (o como milisegundos); una `date`,
 * como `aaaa-mm-dd` (se toma el final de ese día, hora local). Vacía o ilegible: `null`.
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

export function vencimientoDe(vence: Date | null, ahora: Date): Vencimiento {
  if (!vence) return 'sinFecha';
  const faltan = vence.getTime() - ahora.getTime();
  if (faltan <= 0) return 'vencida';
  if (faltan < HORAS_POR_VENCER * 3600 * 1000) return 'porVencer';
  return 'enPlazo';
}

export function venceDe(t: Tarea): Date | null {
  return leerFecha(t.ticket?.fechaVencimiento);
}

export const ROTULO_VENCIMIENTO: Readonly<Record<Vencimiento, string>> = {
  vencida: 'Vencida',
  porVencer: 'Por vencer',
  enPlazo: 'En plazo',
  sinFecha: 'Sin fecha',
};

export const COLOR_VENCIMIENTO: Readonly<Record<Vencimiento, string>> = {
  vencida: '#DC2626',
  porVencer: '#F59E0B',
  enPlazo: '#16A34A',
  sinFecha: '#9CA3AF',
};

const MESES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
const dos = (n: number) => String(n).padStart(2, '0');

/** «30 Nov 2026 18:00» (hora local); sin fecha, «—». */
export function fechaLarga(d: Date | null): string {
  if (!d) return '—';
  return `${d.getDate()} ${MESES[d.getMonth()]} ${d.getFullYear()} ${dos(d.getHours())}:${dos(d.getMinutes())}`;
}

/** «30 Nov» (hora local); sin fecha, «—». */
export function fechaCorta(d: Date | null): string {
  return d ? `${d.getDate()} ${MESES[d.getMonth()]}` : '—';
}

/** El lunes de esta semana a las 00:00 (hora local). */
export function inicioDeSemana(ahora: Date): Date {
  const d = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate());
  const desdeLunes = (d.getDay() + 6) % 7;
  d.setDate(d.getDate() - desdeLunes);
  return d;
}

// ------------------------------------------------------------------------------------------------ prioridad

export interface Prioridad {
  texto: string;
  fondo: string;
  color: string;
  alta: boolean;
}

const COLORES_PRIORIDAD: Readonly<Record<string, [string, string]>> = {
  URGENT: ['#FEE2E2', '#991B1B'],
  HIGH: ['#FEE2E2', '#B91C1C'],
  MEDIUM: ['#FEF3C7', '#B45309'],
  LOW: ['#DCFCE7', '#15803D'],
};

/** La prioridad de HubSpot (`hs_ticket_priority`) en español; sin prioridad, `null`. */
export function prioridadDe(valor: string | null | undefined): Prioridad | null {
  if (!valor) return null;
  const clave = valor.toUpperCase();
  const [fondo, color] = COLORES_PRIORIDAD[clave] ?? ['#F1E7EA', '#5E1832'];
  return { texto: PRIORIDADES[clave] ?? valor, fondo, color, alta: clave === 'HIGH' || clave === 'URGENT' };
}

// ------------------------------------------------------------------------------------------------ inicio

export interface Etapa {
  nombre: string;
  cuenta: number;
}

/**
 * «Mis tareas por etapa»: cuántas tareas abiertas hay por nombre de tarea. Salen las etapas que la usuaria ha tenido
 * (abiertas o realizadas), también con 0, en el orden en que el motor las creó (el del proceso).
 */
export function etapas(abiertas: readonly Tarea[], realizadas: readonly Tarea[]): Etapa[] {
  const primera = new Map<string, number>();
  for (const t of [...abiertas, ...realizadas]) {
    const previo = primera.get(t.nombre);
    if (previo === undefined || t.orden < previo) primera.set(t.nombre, t.orden);
  }
  return [...primera.entries()]
    .sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0], 'es'))
    .map(([nombre]) => ({ nombre, cuenta: abiertas.filter((t) => t.nombre === nombre).length }));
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
    if (v === 'vencida') out.push({ tarea: t, motivo: 'Vencida', color: COLOR_VENCIMIENTO.vencida });
    else if (v === 'porVencer') out.push({ tarea: t, motivo: 'Por vencer', color: COLOR_VENCIMIENTO.porVencer });
    else if (prioridadDe(t.ticket?.prioridad)?.alta) out.push({ tarea: t, motivo: 'Prioridad alta', color: '#DC2626' });
  }
  const peso = { Vencida: 0, 'Por vencer': 1, 'Prioridad alta': 2 } as const;
  return out.sort((a, b) => peso[a.motivo] - peso[b.motivo]);
}

/** Las abiertas por fecha límite (las que no tienen, al final, de la más antigua a la más reciente). */
export function proximas(abiertas: readonly Tarea[], cuantas = 5): Tarea[] {
  const clave = (t: Tarea) => venceDe(t)?.getTime() ?? Number.POSITIVE_INFINITY;
  return [...abiertas].sort((a, b) => clave(a) - clave(b) || a.orden - b.orden).slice(0, cuantas);
}

// ------------------------------------------------------------------------------------------------ acciones

export function estaSinAsignar(t: Tarea): boolean {
  return t.asignadaA === '' || t.asignadaA === '0';
}

/** Asigna la tarea a la usuaria (`idUsuaria`) o la libera (`''`). */
export function asignar(idTarea: string, idUsuaria: string): Promise<void> {
  return peticion<void>(`/bpm/humanTask/${encodeURIComponent(idTarea)}`, {
    metodo: 'PUT',
    cuerpo: { assigned_id: idUsuaria },
  });
}

export interface Comentario {
  id: string;
  contenido: string;
  autor: string;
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
    typeof u === 'object' && u
      ? [u.firstname, u.lastname].filter(Boolean).join(' ').trim() || u.userName || ''
      : '';
  return { id: String(c.id), contenido: c.content, autor: autor || 'Sistema', fecha: c.postDate };
}

export async function cargarComentarios(caseId: string): Promise<Comentario[]> {
  const { elementos } = await peticionPaginada<ComentarioDelMotor>(
    consulta('/bpm/comment', { processInstanceId: caseId }, { porPagina: 100, despliega: ['userId'], orden: 'postDate DESC' }),
  );
  return elementos.map(comentarioDe);
}

// ------------------------------------------------------------------------------------------------ idioma

export interface Idioma {
  locale: string;
  nombre: string;
}

export async function cargarIdiomas(): Promise<Idioma[]> {
  const lista = await peticion<{ locale: string; name: string }[]>('/system/i18nlocale?p=0&c=100');
  return (lista ?? []).map((l) => ({ locale: l.locale, nombre: l.name }));
}

/** El idioma de Bonita en uso: la cookie `BOS_Locale` (la que escribe el layout); sin ella, `es`. */
export function idiomaActual(cookies: string = typeof document === 'undefined' ? '' : document.cookie): string {
  const m = /(?:^|;\s*)BOS_Locale=([^;]+)/.exec(cookies);
  return m ? decodeURIComponent(m[1]) : 'es';
}

/** Igual que el layout de Bonita: la cookie para todo el sitio, un año. */
export function cookieDeIdioma(locale: string): string {
  return `BOS_Locale=${encodeURIComponent(locale)};path=/;max-age=31536000`;
}

export const URL_SALIR = '/bonita/logoutservice?redirect=true';
export const URL_APLICACIONES = '/bonita/';
