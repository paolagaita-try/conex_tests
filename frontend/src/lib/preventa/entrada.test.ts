/**
 * `comprobarEntrada`: antes de leer HubSpot, la pantalla sabe si tiene una tarea que trabajar (demo v1.5).
 *  - sin `id` (la dirección general de la aplicación) → `SinTarea`;
 *  - la tarea ya enviada: la plataforma responde 404 a `humanTask/{id}` (tarea archivada) → `TareaCompletada`;
 *  - la tarea viva → el contexto con su `caseId`.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { comprobarEntrada, SinTarea, TareaCompletada } from './contexto';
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
