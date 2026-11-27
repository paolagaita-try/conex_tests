/**
 * El token CSRF cuando el navegador guarda una cookie vieja de otra sesión (demo v1.5: «No se pudo enviar», 401).
 *
 * El navegador da primero la cookie de ruta más larga, que era la caducada; la pantalla la mandaba y la plataforma
 * respondía 401. Lo que se mide: con dos cookies del token, la escritura acaba con el token de la sesión actual
 * (la cabecera de `/system/session/unusedId`) y, ante un 401, se pide uno fresco y se reintenta **una sola vez**.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ejecutarTarea, olvidarToken } from './cliente';
import { subirArchivo } from './archivos';
import { ErrorDeBonita } from './tipos';

const VIEJO = 'token-de-una-sesion-anterior';
const BUENO = 'token-de-la-sesion-actual';

function cookies(valor: string): void {
  Object.defineProperty(document, 'cookie', { get: () => valor, set: () => undefined, configurable: true });
}

interface Llamada {
  url: string;
  token: string | undefined;
}

/** Un motor falso: la sesión vale solo con `BUENO`; `unusedId` lo devuelve en su cabecera. */
function motor(llamadas: Llamada[], ejecucion: Response | (() => Response) = () => new Response(null, { status: 204 })) {
  return vi.fn(async (url: string, init?: RequestInit) => {
    const token = (init?.headers as Record<string, string> | undefined)?.['X-Bonita-API-Token'];
    llamadas.push({ url, token });
    if (url.endsWith('/system/session/unusedId')) {
      return new Response('{}', { status: 200, headers: { 'X-Bonita-API-Token': BUENO } });
    }
    if (token !== BUENO) return new Response('{"message":"invalid token"}', { status: 401 });
    if (url.includes('formFileUpload') || url.includes('Upload')) {
      return new Response(JSON.stringify({ filename: 'a.pdf', tempPath: 'tmp_1.pdf', contentType: 'application/pdf' }), {
        status: 200,
      });
    }
    return typeof ejecucion === 'function' ? ejecucion() : ejecucion;
  });
}

beforeEach(() => olvidarToken());
afterEach(() => {
  vi.unstubAllGlobals();
  // Vuelve el `cookie` de jsdom (el del prototipo).
  delete (document as unknown as Record<string, unknown>).cookie;
  olvidarToken();
});

describe('token CSRF con una cookie vieja duplicada', () => {
  it('con dos cookies del token no confía en la primera: pide el de la sesión y la ejecución pasa', async () => {
    cookies(`X-Bonita-API-Token=${VIEJO}; X-Bonita-API-Token=${BUENO}; BOS_Locale=es`);
    const llamadas: Llamada[] = [];
    vi.stubGlobal('fetch', motor(llamadas));

    await expect(ejecutarTarea('6', { resultado: 'viable' })).resolves.toBeUndefined();

    const ejecuciones = llamadas.filter((l) => l.url.includes('/execution'));
    expect(ejecuciones.map((l) => l.token)).toEqual([BUENO]);
  });

  it('si la única cookie es vieja: 401 → token fresco de la sesión → reintento único que pasa', async () => {
    cookies(`X-Bonita-API-Token=${VIEJO}`);
    const llamadas: Llamada[] = [];
    vi.stubGlobal('fetch', motor(llamadas));

    await expect(ejecutarTarea('6', {})).resolves.toBeUndefined();

    const ejecuciones = llamadas.filter((l) => l.url.includes('/execution'));
    expect(ejecuciones.map((l) => l.token)).toEqual([VIEJO, BUENO]);
  });

  it('no reintenta en bucle: si con el token fresco sigue el 401, la pantalla recibe el error', async () => {
    cookies(`X-Bonita-API-Token=${VIEJO}`);
    const llamadas: Llamada[] = [];
    vi.stubGlobal('fetch', motor(llamadas, () => new Response('{}', { status: 401 })));

    await expect(ejecutarTarea('6', {})).rejects.toBeInstanceOf(ErrorDeBonita);

    expect(llamadas.filter((l) => l.url.includes('/execution'))).toHaveLength(2);
  });

  it('la subida de adjuntos también se recupera de un token viejo', async () => {
    cookies(`X-Bonita-API-Token=${VIEJO}`);
    const llamadas: Llamada[] = [];
    vi.stubGlobal('fetch', motor(llamadas));

    const ref = await subirArchivo({ nombre: 'a.pdf', contenido: btoa('pdf') });

    expect(ref.tempPath).toBe('tmp_1.pdf');
    const subidas = llamadas.filter((l) => !l.url.endsWith('/system/session/unusedId'));
    expect(subidas.map((l) => l.token)).toEqual([VIEJO, BUENO]);
  });
});
