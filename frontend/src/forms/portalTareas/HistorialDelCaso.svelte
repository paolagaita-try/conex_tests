<script lang="ts">
  /**
   * Historial del caso de una tarea realizada: línea de tiempo con la solicitud, cada validación, el diseño, el registro
   * del cierre, el desenlace y los comentarios, en orden cronológico (`historial.ts` dice de dónde sale cada dato).
   * Los enlaces se abren en pestaña nueva; lo que el caso no tiene sale como «—».
   */
  import { untrack } from 'svelte';
  import { casoTerminado, fechaDelDiseno, type Tarea } from './datos';
  import type { EventoDelHistorial, Historial } from './historial';
  import type { Servicios } from './servicios';

  interface Props {
    tarea: Tarea;
    cargar: Servicios['historial'];
  }
  const { tarea, cargar }: Props = $props();

  let historial = $state<Historial | null>(null);
  let fallo = $state(false);

  let turno = 0;
  async function leer(): Promise<void> {
    const mio = ++turno;
    fallo = false;
    try {
      const h = await cargar(tarea.caseId, tarea.versionProceso, casoTerminado(tarea.caso, tarea.versionProceso));
      if (mio === turno) historial = h;
    } catch {
      if (mio === turno) fallo = true;
    }
  }

  // Una sola lectura al abrir (y al reintentar): que la tarea se complete después con HubSpot no la repite.
  $effect(() => {
    if (historial === null && !fallo) untrack(() => void leer());
  });

  const TIPO_VISIBLE: Readonly<Record<EventoDelHistorial['tipo'], string>> = {
    solicitud: 'solicitud',
    validacion: 'validación',
    diseno: 'diseño',
    cierre: 'cierre',
    desenlace: 'desenlace',
    comentario: 'comentario',
  };
</script>

<div class="tarjeta-interior recorrido historial-caso" data-testid="historial-caso">
  <h2 class="recorrido-titulo">Historial del caso</h2>
  {#if fallo}
    <p class="nota-comentarios" role="alert">
      No se pudo leer el historial del caso.
      <button type="button" class="enlace-foto" onclick={leer}>Reintentar</button>
    </p>
  {:else if historial === null}
    <p class="nota-comentarios">Cargando historial…</p>
  {:else}
    {#each historial.avisos as a (a)}
      <p class="historial-aviso">{a}</p>
    {/each}
    <ol class="pasos historial" data-testid="historial">
      {#each historial.eventos as ev (ev.clave)}
        <li class="paso hecho evento-{ev.tipo}" data-testid="evento" data-tipo={ev.tipo}>
          <span class="paso-eje" aria-hidden="true">
            <span class="paso-circulo"></span>
            <span class="paso-linea"></span>
          </span>
          <div class="paso-textos">
            <p class="paso-nombre">
              {ev.titulo}<span class="oculto">{` (${TIPO_VISIBLE[ev.tipo]})`}</span>
              {#if ev.resultado}
                <span class="historial-resultado" style:color={ev.resultado.color}>· {ev.resultado.texto}</span>
              {/if}
            </p>
            <p class="paso-detalle">
              {fechaDelDiseno(ev.fecha)}{#if ev.quien && ev.tipo !== 'comentario'}{` · ${ev.quien}`}{/if}
            </p>
            {#if ev.campos.length}
              <dl class="historial-campos">
                {#each ev.campos as c (c.etiqueta)}
                  <div class="historial-campo">
                    <dt>{c.etiqueta}</dt>
                    <dd>
                      {#if c.enlace && c.valor}
                        <a href={c.valor} target="_blank" rel="noopener noreferrer">{c.valor}</a>
                      {:else}
                        {c.valor ?? '—'}
                      {/if}
                    </dd>
                  </div>
                {/each}
                {#if ev.tipo === 'diseno'}
                  <div class="historial-campo">
                    <dt>Adjuntos</dt>
                    <dd>
                      {#if ev.adjuntos === null || ev.adjuntos === undefined}
                        No se pudieron listar
                      {:else if ev.adjuntos.length === 0}
                        —
                      {:else}
                        <ul class="historial-adjuntos">
                          {#each ev.adjuntos as a, i (i)}
                            <li>
                              {#if a.url}
                                <a href={a.url} target="_blank" rel="noopener noreferrer">{a.nombre}</a>
                              {:else}
                                {a.nombre}
                              {/if}
                            </li>
                          {/each}
                        </ul>
                      {/if}
                    </dd>
                  </div>
                {/if}
              </dl>
            {/if}
            {#if ev.tipo === 'validacion' || ev.tipo === 'diseno'}
              <p class="historial-nota"><span class="historial-etiqueta">Nota:</span> {ev.texto ?? '—'}</p>
            {:else if ev.texto}
              <p class="historial-nota">{ev.texto}</p>
            {/if}
            {#if ev.aviso}
              <p class="historial-aviso">{ev.aviso}</p>
            {/if}
          </div>
        </li>
      {/each}
    </ol>
    {#if historial.enCurso}
      <p class="nota-comentarios" data-testid="historial-en-curso">El caso sigue en curso.</p>
    {/if}
  {/if}
</div>
