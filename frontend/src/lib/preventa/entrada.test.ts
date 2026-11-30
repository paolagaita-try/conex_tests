/**
 * `comprobarEntrada`: antes de leer HubSpot, la pantalla sabe si tiene una tarea que trabajar (demo v1.5).
 *  - sin `id` (la dirección general de la aplicación) → `SinTarea`;
 *  - la tarea ya enviada: la plataforma responde 404 a `humanTask/{id}` (tarea archivada) → `TareaCompletada`;
 *  - la tarea viva → el contexto con su `caseId`.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { comprobarEntrada, contextoDeResumen, precargar, SinTarea, TareaCompletada } from './contexto';
import type { ContextoBonita } from '$lib/bonita/tipos';

const conTarea = (id: string | null): ContextoBonita => ({ idTarea: id, idProceso: null, idCaso: null, tipo: 'tarea' });

function motor(estado: number, cuerpo: unknown = {}) {
  return vi.fn(async () => new Response(JSON.stringify(cuerpo), { status: estado, headers: { 'Content-Type': 'application/json' } }));
}

afterEach(() => vi.unstubAllGlobals());

describe('comprobarEntrada', () => {
  it('sin id de tarea ni de caso lanza SinTarea, sin llamar a la plataforma', async () => {
    const fetch = motor(200);
    vi.stubGlobal('fetch', fetch);
    await expect(comprobarEntrada(conTarea(null))).rejects.toBeInstanceOf(SinTarea);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('una tarea que la plataforma ya no tiene (404) es una tarea completada', async () => {
    vi.stubGlobal('fetch', motor(404, { message: 'not found' }));
    await expect(comprobarEntrada(conTarea('6'))).rejects.toBeInstanceOf(TareaCompletada);
  });

  it('una tarea en estado completed también', async () => {
    vi.stubGlobal('fetch', motor(200, { id: '6', caseId: '1', state: 'completed' }));
    await expect(comprobarEntrada(conTarea('6'))).rejects.toBeInstanceOf(TareaCompletada);
  });

  it('una tarea viva devuelve el contexto con su caso', async () => {
    vi.stubGlobal('fetch', motor(200, { id: '6', caseId: '1', state: 'ready' }));
    await expect(comprobarEntrada(conTarea('6'))).resolves.toMatchObject({ idTarea: '6', idCaso: '1' });
  });

  it('otros fallos (p. ej. 500) siguen siendo errores, no se disfrazan de «completada»', async () => {
    vi.stubGlobal('fetch', motor(500, { message: 'boom' }));
    const e = await comprobarEntrada(conTarea('6')).catch((x: unknown) => x);
    expect(e).not.toBeInstanceOf(TareaCompletada);
    expect(e).toBeInstanceOf(Error);
  });
});

describe('precargar: arranque en frío de Bonita (demo v1.5)', () => {
  /** Responde según la ruta; `fallos` dice cuántas veces falla primero cada ruta y con qué estado. */
  function plataforma(fallos: Record<string, { veces: number; estado: number }>) {
    const llamadas: string[] = [];
    const quedan: Record<string, number> = Object.fromEntries(Object.entries(fallos).map(([k, v]) => [k, v.veces]));
    const fetch = vi.fn(async (url: string) => {
      llamadas.push(url);
      const ruta = Object.keys(fallos).find((k) => url.includes(k));
      if (ruta && quedan[ruta] > 0) {
        quedan[ruta] -= 1;
        return new Response('{}', { status: fallos[ruta].estado });
      }
      if (url.includes('/bpm/humanTask/')) return new Response(JSON.stringify({ caseId: '1', state: 'ready' }), { status: 200 });
      if (url.includes('/extension/consultas/caso')) return new Response(JSON.stringify({ ticketId: 'T1' }), { status: 200 });
      return new Response(JSON.stringify({ ticket: { id: 'T1', properties: {} }, deal: null, company: null, contacts: [], owner: null }), {
        status: 200,
      });
    });
    return { fetch, llamadas };
  }

  it('un 503 de consultas/caso en la primera carga se reintenta una vez y la pantalla carga', async () => {
    const { fetch, llamadas } = plataforma({ '/extension/consultas/caso': { veces: 1, estado: 503 } });
    vi.stubGlobal('fetch', fetch);
    const p = await precargar(conTarea('6'), 0);
    expect(p.caso.ticketId).toBe('T1');
    expect(llamadas.filter((u) => u.includes('consultas/caso'))).toHaveLength(2);
  });

  it('un 500 de preventa/contexto también se reintenta una vez', async () => {
    const { fetch, llamadas } = plataforma({ '/extension/preventa/contexto': { veces: 1, estado: 500 } });
    vi.stubGlobal('fetch', fetch);
    const p = await precargar(conTarea('6'), 0);
    expect(p.hubspot.ticket.id).toBe('T1');
    expect(llamadas.filter((u) => u.includes('preventa/contexto'))).toHaveLength(2);
  });

  it('solo una vez: si vuelve a fallar, la pantalla recibe el error', async () => {
    const { fetch, llamadas } = plataforma({ '/extension/consultas/caso': { veces: 5, estado: 503 } });
    vi.stubGlobal('fetch', fetch);
    await expect(precargar(conTarea('6'), 0)).rejects.toThrow(/503/);
    expect(llamadas.filter((u) => u.includes('consultas/caso'))).toHaveLength(2);
  });

  it('un 4xx (p. ej. 403) no se reintenta', async () => {
    const { fetch, llamadas } = plataforma({ '/extension/consultas/caso': { veces: 1, estado: 403 } });
    vi.stubGlobal('fetch', fetch);
    await expect(precargar(conTarea('6'), 0)).rejects.toThrow(/403/);
    expect(llamadas.filter((u) => u.includes('consultas/caso'))).toHaveLength(1);
  });
});

describe('vista del caso (frmOverview): el id de la dirección es el del caso (visto en vivo, 1.6.1)', () => {
  it('con ?id=<caseId> no se busca una tarea: se lee el caso y no sale «Esta tarea ya se completó»', async () => {
    const llamadas: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        llamadas.push(url);
        if (url.includes('/bpm/humanTask/')) return new Response('{}', { status: 404 });
        if (url.includes('/extension/consultas/caso')) return new Response(JSON.stringify({ ticketId: 'T1' }), { status: 200 });
        return new Response(JSON.stringify({ ticket: { id: 'T1', properties: {} }, deal: null, company: null, contacts: [], owner: null }), { status: 200 });
      }),
    );
    // leerContexto con ?id=7 lo toma por tarea; la vista del caso lo corrige.
    const contexto = contextoDeResumen({ idTarea: '7', idProceso: null, idCaso: null, tipo: 'tarea' }, '7');
    expect(contexto).toMatchObject({ idTarea: null, idCaso: '7' });
    const p = await precargar(contexto, 0);
    expect(p.hubspot.ticket.id).toBe('T1');
    expect(llamadas.some((u) => u.includes('/bpm/humanTask/'))).toBe(false);
    expect(llamadas.some((u) => u.includes('consultas/caso?caseId=7'))).toBe(true);
  });
});
