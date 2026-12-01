/**
 * Textos de la pantalla «Registrar el cierre» (`frm_30_registrarCierre`). Este fichero es del proyecto: el arnés lo escribió
 * una vez y no lo vuelve a tocar.
 */
export const TEXTOS = {
  titulo: 'Registrar el cierre',
  accion: 'Enviar cierre',
  enviado: 'Listo',
  enviadoDetalle: 'Recibimos sus datos.',
  error: 'No se pudo enviar',
  sinContexto: 'La pantalla no se abrió desde su tarea o su proceso en el portal.',
  errorGenerico: 'Ocurrió un error inesperado.',
  cargando: 'Cargando…',
  errorLectura: 'No se pudieron cargar los datos del caso',
  sinDatosNoSeEnvia: 'Sin los datos del caso no se puede enviar. Vuelva a abrir la pantalla.',
  subidaFallida: 'No se pudo subir un archivo; no se envió nada.',
  ticketCerrado: 'El ticket ya está cerrado en HubSpot; puedes registrar los enlaces igual.',
  alMenosUnEnlace: 'Registra al menos un enlace: el de video o el de documentación.',
  enlaceInvalido: 'Escribe un enlace válido que empiece por http:// o https://, sin espacios.',
} as const;

/** Etiquetas propias por ruta del contrato; sin una, se usa la «Campo» de la matriz (`generado/contrato.ts`). */
export const ETIQUETAS: Readonly<Record<string, string>> = {};

/**
 * Mapeo PROVISIONAL de cada enlace del cierre a la propiedad del Negocio de HubSpot donde vive (decisión de la usuaria
 * del 2026-12-01, hasta que creen propiedades propias). De aquí salen los valores iniciales del formulario
 * (`ctx.deal.<propiedad>`). El mismo mapeo lo escribe Bonita al enviar: el mapa `propiedades` del Groovy de
 * `conn_hubspotNegocio.30_registrarCierre.propiedadesJson` (`docs/08-construccion/expresiones.md`). Si cambia, se cambia
 * en los dos sitios (`docs/07-bonita/bpmn.md` › «Mapeo provisional de los enlaces del cierre»).
 */
export const PROPIEDADES_DEL_NEGOCIO = {
  linkVideo: 'documentacion_adicional',
  linkDocumentacion: 'documentacion_tecnica',
} as const;
