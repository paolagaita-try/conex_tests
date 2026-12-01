/**
 * Precarga del caso de preventa: la REST API extension `preventa/contexto` (bonita-project/extensions/
 * preventa-contexto-api-extension) devuelve `{ticket, deal, company, contacts, owner}` leídos de HubSpot.
 * Del proyecto (no generado).
 */
import { peticion, tareaHumana } from '$lib/bonita/cliente';
import { ErrorDeBonita } from '$lib/bonita/tipos';
import { idCasoDe, leerCaso } from '$lib/bonita/caso';
import type { ContextoBonita } from '$lib/bonita/tipos';
import { parametroDeUrl } from '$lib/bonita/config';

export interface ObjetoHubspot {
  readonly id: string;
  readonly properties: Readonly<Record<string, string | null>>;
  /** Etiqueta real de cada propiedad en HubSpot (1.6.1, `preventa/contexto`). */
  readonly etiquetas?: Readonly<Record<string, string>>;
  /** Valor legible real (nombre del owner, del pipeline, de la etapa, etiqueta de la opción) cuando difiere del crudo. */
  readonly legibles?: Readonly<Record<string, string>>;
}

/** Lo que se muestra cuando HubSpot no tiene el dato (nunca un valor inventado). */
export const SIN_DATO_HUBSPOT = 'Sin dato en HubSpot';

export interface OwnerHubspot {
  readonly id?: string;
  readonly email?: string | null;
  readonly firstName?: string | null;
  readonly lastName?: string | null;
  readonly userId?: number | string | null;
}

/** Estado real del ticket en HubSpot: id y nombre del stage (lo añade `preventa/contexto` desde la 1.6). */
export interface EstadoTicket {
  readonly id: string;
  readonly etiqueta: string;
}

/** El ticket con lo que `preventa/contexto` resuelve además de sus propiedades (1.6). */
export interface TicketHubspot extends ObjetoHubspot {
  readonly estado?: EstadoTicket | null;
  /** Nombre del comercial creador (`comercial_creador` trae su id de owner); `null` si no se pudo resolver. */
  readonly comercialCreadorNombre?: string | null;
}

export interface ContextoPreventa {
  readonly ticket: TicketHubspot;
  readonly deal: ObjetoHubspot | null;
  readonly company: ObjetoHubspot | null;
  readonly contacts: readonly ObjetoHubspot[];
  readonly owner: OwnerHubspot | null;
}

/** Lo que la pantalla sabe del caso en Bonita (objeto de negocio Preventa). */
export type DatosDelCaso = Readonly<Record<string, unknown>>;

const ID_VALIDO = /^[A-Za-z0-9-]{1,40}$/;

/** Lee la precarga de HubSpot del ticket. */
export function cargarContexto(ticketId: string): Promise<ContextoPreventa> {
  if (!ID_VALIDO.test(ticketId)) return Promise.reject(new Error('El identificador del ticket no es válido.'));
  return peticion<ContextoPreventa>(`/extension/preventa/contexto?ticketId=${encodeURIComponent(ticketId)}`);
}

/**
 * Lee el objeto de negocio `Preventa` del caso por la extensión de lecturas del caso del arnés
 * (`extension/consultas/caso`), nunca por la API del BDM directa (regla de check_formularios).
 */
export async function leerPreventa(contexto: ContextoBonita): Promise<DatosDelCaso> {
  const idCaso = await idCasoDe(contexto);
  if (!idCaso) throw new Error("La pantalla no se abrió desde su tarea o su caso en el portal.");
  return leerCaso(idCaso);
}

/** Texto legible de una propiedad (vacío → guion largo). */
export function valor(v: unknown): string {
  if (v === null || v === undefined || v === '') return '—';
  return String(v);
}

/** Nombres en español de las propiedades estándar de HubSpot (las propias del portal ya vienen legibles). */
export const ETIQUETAS_HUBSPOT: Readonly<Record<string, string>> = {
  createdate: 'Fecha de creación',
  hs_lastmodifieddate: 'Última modificación',
  hs_object_id: 'ID del objeto',
  hubspot_owner_id: 'Propietario',
  hs_ticket_priority: 'Prioridad del ticket',
  hs_ticket_category: 'Categoría',
  hs_pipeline: 'Pipeline',
  hs_pipeline_stage: 'Etapa del ticket',
  source_type: 'Origen',
  content: 'Descripción',
  closed_date: 'Fecha de cierre',
  closedate: 'Fecha de cierre',
  dealstage: 'Etapa del negocio',
  dealtype: 'Tipo de negocio',
  description: 'Descripción',
  pipeline: 'Pipeline',
  hs_priority: 'Prioridad',
  hs_next_step: 'Siguiente paso',
  amount: 'Monto',
  concepto_viabilidad: 'Concepto viabilidad',
  valoracion_operaciones: 'Valoración de operaciones',
  url_ppta_preventa: 'URL propuesta',
  link_repo_preventa: 'Link repositorio preventa',
};

/** Valores codificados de HubSpot que se leen mejor traducidos. */
const VALORES_HUBSPOT: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  dealtype: { newbusiness: 'Negocio nuevo', existingbusiness: 'Negocio existente' },
  hs_priority: { urgent: 'Urgente', high: 'Alta', medium: 'Media', low: 'Baja' },
  hs_ticket_priority: { urgent: 'Urgente', high: 'Alta', medium: 'Media', low: 'Baja' },
};

/** El valor de una propiedad para mostrarlo: traducido si es un código conocido, fecha local si es ISO. */
export function valorDe(clave: string, v: unknown): string {
  if (clave === 'hs_pipeline_stage' && typeof v === 'string' && ETAPAS_TICKET[v]) return ETAPAS_TICKET[v];
  const traducido = typeof v === 'string' ? VALORES_HUBSPOT[clave]?.[v.toLowerCase()] : undefined;
  return traducido ?? fecha(v);
}

/** Texto corto de un enlace (sin protocolo ni `www.`, recortado) para mostrarlo en una rejilla estrecha. */
export function enlaceCorto(url: string, maximo = 18): string {
  // Como el diseño definitivo (1.6.1): el dominio y, de la ruta, los primeros `maximo` caracteres con «…».
  try {
    const u = new URL(url);
    const ruta = u.pathname.length > maximo ? `${u.pathname.slice(0, maximo)}…` : u.pathname;
    return u.hostname + ruta;
  } catch {
    return url;
  }
}

/**
 * La etiqueta de una propiedad del objeto: la española del formulario para las estándar de HubSpot (la API las da en
 * inglés), la real de HubSpot para las personalizadas del portal y, sin ninguna, la derivada de la clave.
 */
export function etiquetaPara(o: ObjetoHubspot, clave: string): string {
  return ETIQUETAS_HUBSPOT[clave] ?? o.etiquetas?.[clave] ?? etiquetaDe(clave);
}

/**
 * El valor de una propiedad del objeto. Las estándar con traducción propia (`VALORES_HUBSPOT`: prioridades, tipo de
 * negocio) van en español: HubSpot las da con la etiqueta inglesa del portal («High», «New Business»). Para lo demás, el
 * legible real de HubSpot si lo hay; si no, el crudo con formato (fechas…).
 */
export function valorPara(o: ObjetoHubspot, clave: string, v: unknown): string {
  const traducido = typeof v === 'string' ? VALORES_HUBSPOT[clave]?.[v.toLowerCase()] : undefined;
  return traducido ?? o.legibles?.[clave] ?? valorDe(clave, v);
}

/** Etiqueta legible de una clave de HubSpot (`hs_ticket_priority` → «Prioridad del ticket»; sin traducción, «Mi campo»). */
export function etiquetaDe(clave: string): string {
  if (ETIQUETAS_HUBSPOT[clave]) return ETIQUETAS_HUBSPOT[clave];
  const limpia = clave.replace(/^hs_/, '').replace(/_/g, ' ').trim();
  return limpia.charAt(0).toUpperCase() + limpia.slice(1);
}

export const PRIORIDADES: Readonly<Record<string, string>> = { URGENT: 'Urgente', HIGH: 'Alta', MEDIUM: 'Media', LOW: 'Baja' };

/**
 * Traduce la etiqueta de la etapa del ticket que llega de HubSpot en inglés: el stage de cierre viene como «Closed» y
 * en la aplicación se muestra «Cerrado». Lo demás se deja tal cual lo manda HubSpot.
 */
const ETAPA_TRADUCIDA: Readonly<Record<string, string>> = { closed: 'Cerrado' };
export function traducirEtapa(etiqueta: string | null | undefined): string {
  const e = (etiqueta ?? '').trim();
  return ETAPA_TRADUCIDA[e.toLowerCase()] ?? e;
}

/** Nombre completo del owner o del contacto. */
export function nombreDe(p: { firstName?: string | null; lastName?: string | null } | null): string {
  if (!p) return '—';
  return [p.firstName, p.lastName].filter(Boolean).join(' ') || '—';
}

/** Cuando HubSpot devuelve una fecha ISO, se pinta en local. */
export function fecha(v: unknown): string {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}/.test(v)) return valor(v);
  const d = new Date(v);
  return Number.isNaN(d.getTime())
    ? v
    : d.toLocaleString('es-CO', { dateStyle: 'medium', timeStyle: v.length > 10 ? 'short' : undefined });
}

export interface Precarga {
  readonly caso: DatosDelCaso;
  readonly hubspot: ContextoPreventa;
}

/**
 * Dirección de la lista de tareas de la consultora: el portal propio de la aplicación (1.7), no la bandeja genérica de
 * la plataforma (`userAppBonita`), que la usuaria no quiere que se vea.
 */
export const URL_LISTA_DE_TAREAS = '/bonita/apps/hubspotBonita/portalTareas/';

/** La pantalla se abrió sin tarea ni caso (p. ej. por la dirección general de la aplicación). */
export class SinTarea extends Error {
  constructor() {
    super('La pantalla se abrió sin una tarea.');
    this.name = 'SinTarea';
  }
}

/** La tarea ya se envió: la plataforma ya no la tiene activa (404) o la da por completada. */
export class TareaCompletada extends Error {
  constructor() {
    super('Esta tarea ya se completó.');
    this.name = 'TareaCompletada';
  }
}

/**
 * Contexto de la vista del caso (frmOverview). El portal la abre con `?id=<caseId>` (dirección corta
 * `/portal/form/processInstance/{id}`), y `leerContexto` toma un id corto por id de TAREA: `comprobarEntrada` pedía
 * entonces una tarea con el número del caso, recibía 404 y la vista decía «Esta tarea ya se completó» (visto en vivo,
 * 1.6.1). Aquí el `id` es el del caso y no hay tarea.
 */
export function contextoDeResumen(contexto: ContextoBonita, id: string | null = parametroDeUrl('id')): ContextoBonita {
  return { ...contexto, idTarea: null, idCaso: contexto.idCaso ?? id ?? contexto.idTarea };
}

/** Estados de una tarea humana que ya no admiten envío. */
const ESTADOS_TERMINADOS = new Set(['completed', 'aborted', 'cancelled', 'skipped']);

/**
 * Antes de leer nada, comprueba que hay una tarea abierta: sin `id` lanza `SinTarea`; con una tarea que la
 * plataforma ya no tiene activa (404 de `humanTask`, que es como responde a una tarea archivada) o terminada, lanza
 * `TareaCompletada`. Devuelve el contexto con el `caseId` ya resuelto, para no volver a pedir la tarea.
 */
export async function comprobarEntrada(contexto: ContextoBonita): Promise<ContextoBonita> {
  if (!contexto.idTarea && !contexto.idCaso) throw new SinTarea();
  if (!contexto.idTarea) return contexto;
  let tarea;
  try {
    tarea = await tareaHumana(contexto.idTarea);
  } catch (e) {
    if (e instanceof ErrorDeBonita && e.estado === 404) throw new TareaCompletada();
    throw e;
  }
  if (ESTADOS_TERMINADOS.has(String(tarea.state).toLowerCase())) throw new TareaCompletada();
  return { ...contexto, idCaso: contexto.idCaso ?? String(tarea.caseId) };
}

/**
 * Nombres de los stages del pipeline de Preventa, solo como respaldo cuando la respuesta trae el id del stage y no su
 * nombre (`POST enValidacion`). Lo que manda es `ticket.estado.etiqueta`, que viene de HubSpot.
 */
export const ETAPAS_TICKET: Readonly<Record<string, string>> = {
  '1': 'Solicitud recibida',
  '2': 'En validación',
  '3': 'Asignado / En diseño',
  '1425810257': 'En espera información del lead',
  '1425810258': 'Entregado a ventas',
  '4': 'Cerrado',
};

/** Stage «Closed» del pipeline de Preventa: el mismo valor que `param_stageCerrado` (`docs/07-bonita/bdm.md`). */
export const STAGE_CERRADO = '4';

/**
 * ¿El ticket ya está cerrado en HubSpot? Lo dice su estado real (`ticket.estado.id`) o, sin él, `hs_pipeline_stage`.
 * Lo usa «Registrar el cierre» (versión 1.7) para avisar de que el ticket ya se cerró, sin impedir el envío.
 */
export function ticketCerrado(hubspot: ContextoPreventa | null | undefined): boolean {
  const ticket = hubspot?.ticket;
  if (!ticket) return false;
  const id = ticket.estado?.id ?? ticket.properties.hs_pipeline_stage ?? '';
  return String(id).trim() === STAGE_CERRADO;
}

/**
 * Punto de la tarjeta ESTADO (diseño 1.7): `pendiente` (#000C4C) mientras la tarea no se ha iniciado, `curso` (#D97706)
 * mientras se trabaja y `hecho` (#16A34A) cuando ya se envió. Lo decide la pantalla, que sabe en qué punto está.
 */
export type TonoEstado = 'pendiente' | 'curso' | 'hecho';

/** El estado que se muestra: el real del ticket en HubSpot y, si no llegó, el respaldo de la pantalla. */
export function estadoMostrado(hubspot: ContextoPreventa | null | undefined, respaldo: string): string {
  const etiqueta = hubspot?.ticket.estado?.etiqueta;
  const t = traducirEtapa(etiqueta);
  return t !== '' ? t : respaldo;
}

/**
 * El ticket para pintar sus propiedades: `comercial_creador` (un id de owner) se sustituye por el nombre que resolvió
 * `preventa/contexto`; sin nombre, se queda el id como hasta ahora.
 */
export function ticketParaMostrar(ticket: TicketHubspot, estadoActual: string | null = null): ObjetoHubspot {
  const propiedades: Record<string, string | null> = { ...ticket.properties };
  const legibles: Record<string, string> = { ...(ticket.legibles ?? {}) };
  // Comercial creador: el nombre real de su owner (cualquier owner); sin valor en HubSpot, se dice, no se inventa.
  const nombre = ticket.comercialCreadorNombre;
  if (nombre && propiedades.comercial_creador) legibles.comercial_creador = nombre;
  if (!propiedades.comercial_creador || !String(propiedades.comercial_creador).trim()) {
    propiedades.comercial_creador = SIN_DATO_HUBSPOT;
    delete legibles.comercial_creador;
  }
  // La etapa: la que ya muestra la pantalla (refrescada tras `enValidacion`) o el nombre real del stage para ese id.
  const estado = ticket.estado;
  if (estadoActual && propiedades.hs_pipeline_stage) legibles.hs_pipeline_stage = traducirEtapa(estadoActual);
  else if (estado?.etiqueta && propiedades.hs_pipeline_stage === estado.id) legibles.hs_pipeline_stage = traducirEtapa(estado.etiqueta);
  return { ...ticket, properties: propiedades, legibles };
}

/**
 * ¿El caso sigue abierto en el motor? `GET bpm/case/{id}`: responde si el caso está vivo y 404 si ya terminó (archivado).
 * `null` si no se pudo saber (otro error). La usa la vista del caso para distinguir un caso de la 1.6 que terminó en
 * «Entregado a ventas» (archivado) de uno de la 1.7 al que todavía le falta «Registrar el cierre» (vivo).
 */
export async function casoAbierto(idCaso: string): Promise<boolean | null> {
  try {
    await peticion<unknown>(`/bpm/case/${encodeURIComponent(idCaso)}`);
    return true;
  } catch (e) {
    return e instanceof ErrorDeBonita && e.estado === 404 ? false : null;
  }
}

/** Respuesta de `POST preventa/enValidacion`: el stage en que quedó el ticket y si hubo que moverlo. */
export interface RespuestaEnValidacion {
  readonly stage: string;
  readonly cambiado: boolean;
}

/**
 * Al abrir «Validar la solicitud» con la tarea pendiente, el ticket pasa a «En validación» (regla 1.6: ya no pasa al
 * asignarse). Es una escritura: lleva el token CSRF y se recupera de un token viejo como las demás (`peticion`).
 */
export function marcarEnValidacion(ticketId: string): Promise<RespuestaEnValidacion> {
  return peticion<RespuestaEnValidacion>('/extension/preventa/enValidacion', { metodo: 'POST', cuerpo: { ticketId } });
}

/** Espera antes del único reintento de una lectura de carga. */
export const ESPERA_REINTENTO_MS = 1500;

/** Un fallo que suele pasar solo: sin respuesta (tiempo agotado, estado 0) o error del servidor (5xx). */
function esTransitorio(e: unknown): boolean {
  return e instanceof ErrorDeBonita && (e.estado === 0 || e.estado >= 500);
}

/**
 * Reintenta UNA vez, tras una espera corta, una lectura que falló de forma transitoria. En el arranque en frío de
 * Bonita la primera lectura de `consultas/caso` agotaba el tiempo mientras las extensiones REST se cargaban (demo
 * v1.5: «Sin respuesta de la API de Bonita en /extension/consultas/caso»); al reintentar respondía en un segundo.
 * Un 4xx no se reintenta: no se arregla solo.
 */
export async function conReintento<T>(leer: () => Promise<T>, espera = ESPERA_REINTENTO_MS): Promise<T> {
  try {
    return await leer();
  } catch (e) {
    if (!esTransitorio(e)) throw e;
    await new Promise((r) => setTimeout(r, espera));
    return leer();
  }
}

/** El objeto `Preventa` del caso y, con su `ticketId`, la precarga de HubSpot. */
export async function precargar(contexto: ContextoBonita, espera = ESPERA_REINTENTO_MS): Promise<Precarga> {
  const entrada = await comprobarEntrada(contexto);
  const caso = await conReintento(() => leerPreventa(entrada), espera);
  const ticketId = typeof caso.ticketId === 'string' ? caso.ticketId : String(caso.ticketId ?? '');
  return { caso, hubspot: await conReintento(() => cargarContexto(ticketId), espera) };
}

/** Una URL http(s) bien formada. */
export function esUrl(v: string | null | undefined): boolean {
  if (!v) return false;
  try {
    const u = new URL(v);
    return (u.protocol === 'http:' || u.protocol === 'https:') && u.hostname.includes('.');
  } catch {
    return false;
  }
}
