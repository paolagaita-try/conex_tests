/**
 * Validación de la pantalla antes de enviar. El esquema generado (`generado/esquema.ts`) espeja la matriz;
 * las reglas propias de esta pantalla se añaden aquí. La verdad última es el contrato de Bonita.
 */
import { esquema } from './generado/esquema';
import type { CuerpoDelContrato } from './generado/contrato';
import { esUrl } from '$lib/preventa/contexto';
import { TEXTOS } from './textos';

/** Los errores por ruta (`grupo.campo`); vacío = se puede enviar. */
export function erroresDe(cuerpo: CuerpoDelContrato): Record<string, string> {
  const resultado = esquema.safeParse(cuerpo);
  const errores: Record<string, string> = {};
  if (resultado.success) return errores;
  for (const problema of resultado.error.issues) {
    // Un input múltiple trae el índice en la ruta: el campo es el mismo para todos.
    const ruta = problema.path.filter((p): p is string => typeof p === 'string').join('.');
    if (!(ruta in errores)) errores[ruta] = problema.message;
  }
  return errores;
}

/** Clave del error de grupo «al menos un enlace» (constraint `alMenosUnEnlace`, no es de un solo campo). */
export const ERROR_DE_GRUPO = 'enlaces';

/**
 * Un enlace del cierre válido: URL http(s) bien formada (`esUrl`, la misma regla que «Diseñar la propuesta») y sin
 * espacios. Espeja `linkVideo_valido` / `linkDocumentacion_valido` (`(?i)https?://\S+` sobre el texto sin espacios a
 * los lados); HubSpot responde 400 `INVALID_URL` si el valor no es una URL.
 */
export function esEnlaceValido(v: string | null | undefined): boolean {
  const t = (v ?? '').trim();
  return t !== '' && esUrl(t) && !/\s/.test(t);
}

/**
 * Reglas propias (espejan el contrato `ctr_30_registrarCierre`):
 *  - `alMenosUnEnlace`: no se envía con los dos enlaces vacíos (error de grupo, `ERROR_DE_GRUPO`);
 *  - `linkVideo_valido` y `linkDocumentacion_valido`: un enlace escrito debe ser una URL http(s) sin espacios.
 */
export function erroresDePantalla(cuerpo: CuerpoDelContrato): Record<string, string> {
  const errores = erroresDe(cuerpo);
  const video = (cuerpo.linkVideo ?? '').trim();
  const documentacion = (cuerpo.linkDocumentacion ?? '').trim();
  if (video === '' && documentacion === '') errores[ERROR_DE_GRUPO] = TEXTOS.alMenosUnEnlace;
  if (video !== '' && !esEnlaceValido(video)) errores.linkVideo = TEXTOS.enlaceInvalido;
  if (documentacion !== '' && !esEnlaceValido(documentacion)) errores.linkDocumentacion = TEXTOS.enlaceInvalido;
  return errores;
}
