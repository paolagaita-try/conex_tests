<script lang="ts">
  /**
   * El panel de la tarea elegida: botón para cerrarlo y tres pestañas.
   *
   *  - Formulario: el formulario real de la tarea en un marco (`bonitaframe…`, para que avise al enviar y la lista se
   *    vuelva a consultar), sin borde y a todo el alto de su contenido. La cabecera del caso (cliente, fase, ticket,
   *    prioridad…) la dibuja el propio formulario: aquí no se repite. Una tarea ya realizada no tiene formulario que
   *    enviar: se ve «Enviado · <resultado>», el historial del caso (`HistorialDelCaso`: solicitud, validaciones, diseño,
   *    cierre, desenlace y comentarios, en orden cronológico) y la vista del caso de Bonita.
   *  - Comentarios: los del caso, y el campo para publicar uno (`POST bpm/comment`).
   *  - Vista global: el recorrido real del caso por `GestionPreventa`.
   */
  import { urlDelFormularioDeTarea, urlDelResumenDeCaso } from '$lib/bonita/marco';
  import HistorialDelCaso from './HistorialDelCaso.svelte';
  import Iconos from './Iconos.svelte';
  import { altoDelContenido } from './altura';
  import {
    casoTerminado,
    fechaDeComentario,
    fechaDelDiseno,
    fechaDelMotor,
    recorrido,
    referenciaDe,
    resultadoDe,
    type Comentario,
    type Tarea,
  } from './datos';
  import type { Servicios } from './servicios';
  import { PESTANAS, type Pestana } from './vistas';

  interface Props {
    tarea: Tarea;
    todas: Tarea[];
    pestana: Pestana;
    comentarios: Servicios['comentarios'];
    comentar: Servicios['comentar'];
    historial: Servicios['historial'];
    avisar: (mensaje: string) => void;
    alCerrar: () => void;
    alCambiarPestana: (p: Pestana) => void;
  }
  const { tarea, todas, pestana, comentarios, comentar, historial, avisar, alCerrar, alCambiarPestana }: Props = $props();

  /** El largo máximo de un comentario en el motor (`process_comment.content`, VARCHAR(512)). */
  const LARGO_MAXIMO = 512;

  let lista = $state<Comentario[] | null>(null);
  let falloLectura = $state(false);
  let borrador = $state('');
  let enviando = $state(false);
  const botones: Record<string, HTMLButtonElement | undefined> = $state({});

  const referencia = $derived(referenciaDe(tarea));
  const resultado = $derived(resultadoDe(tarea, todas));
  const pasos = $derived(recorrido(tarea));
  const terminado = $derived(casoTerminado(tarea.caso, tarea.versionProceso));

  let turno = 0;
  async function leerComentarios(): Promise<void> {
    const mio = ++turno;
    falloLectura = false;
    try {
      const l = await comentarios(tarea.caseId, tarea.realizada);
      if (mio === turno) lista = l;
    } catch {
      if (mio === turno) falloLectura = true;
    }
  }

  $effect(() => {
    if (pestana === 'comments' && lista === null && !falloLectura) void leerComentarios();
  });

  async function publicar(e: SubmitEvent): Promise<void> {
    e.preventDefault();
    const texto = borrador.trim();
    if (!texto || enviando) return;
    enviando = true;
    try {
      await comentar(tarea.caseId, texto);
      borrador = '';
      avisar('Comentario publicado');
      await leerComentarios();
    } catch {
      avisar('No se pudo publicar el comentario');
    } finally {
      enviando = false;
    }
  }

  /** Flechas izquierda y derecha entre pestañas (patrón de pestañas de WAI-ARIA). */
  function teclaEnPestanas(e: KeyboardEvent): void {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft' && e.key !== 'Home' && e.key !== 'End') return;
    e.preventDefault();
    const i = PESTANAS.findIndex(([k]) => k === pestana);
    const n = PESTANAS.length;
    const j = e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : (i + (e.key === 'ArrowRight' ? 1 : n - 1)) % n;
    const siguiente = PESTANAS[j][0];
    alCambiarPestana(siguiente);
    botones[siguiente]?.focus();
  }

  const ESTADO_DEL_PASO = { hecho: 'completado', actual: 'etapa actual', pendiente: 'pendiente' } as const;
</script>

<section class="tarjeta panel" aria-label={`Tarea ${tarea.nombre} · ${referencia}`} data-testid="panel-tarea">
  <div class="panel-pestanas">
    <button type="button" class="cerrar-panel" title="Cerrar formulario" aria-label="Cerrar formulario" onclick={alCerrar}>
      <Iconos nombre="cerrar" tam={16} grosor={2} />
    </button>
    <div class="pestanas" role="tablist" aria-label="Detalle de la tarea">
      {#each PESTANAS as [k, rotulo] (k)}
        <button
          type="button"
          role="tab"
          id={`pestana-${k}`}
          class="pestana"
          class:activa={pestana === k}
          aria-selected={pestana === k}
          aria-controls={pestana === k ? `panel-${k}` : undefined}
          tabindex={pestana === k ? 0 : -1}
          bind:this={botones[k]}
          onkeydown={teclaEnPestanas}
          onclick={() => alCambiarPestana(k)}>{rotulo}</button
        >
      {/each}
    </div>
  </div>

  {#if pestana === 'form'}
    <div class="panel-cuerpo con-marco" role="tabpanel" id="panel-form" aria-labelledby="pestana-form">
      {#if tarea.realizada}
        <div class="banda-enviado" data-testid="banda-enviado">
          <span class="circulo" aria-hidden="true"><Iconos nombre="check" tam={16} grosor={2.2} /></span>
          <div>
            <p class="titulo">Enviado{resultado ? ` · ${resultado.texto}` : ''}</p>
            <p class="texto">{resultado?.descripcion ?? `Cerrada el ${fechaDelDiseno(fechaDelMotor(tarea.fecha))}.`}</p>
          </div>
        </div>
        <HistorialDelCaso {tarea} cargar={historial} />
        <iframe
          id="bonitaframePortalCaso"
          class="marco-tarea"
          src={urlDelResumenDeCaso(tarea.caseId)}
          title={`Vista del caso ${referencia}`}
          use:altoDelContenido
        ></iframe>
      {:else}
        <iframe
          id="bonitaframePortalTarea"
          class="marco-tarea"
          src={urlDelFormularioDeTarea(tarea.id)}
          title={`Formulario: ${tarea.nombre} · ${referencia}`}
          use:altoDelContenido
        ></iframe>
      {/if}
    </div>
  {:else if pestana === 'comments'}
    <div class="panel-cuerpo" role="tabpanel" id="panel-comments" aria-labelledby="pestana-comments">
      <div class="tarjeta-interior">
        {#if falloLectura}
          <p class="nota-comentarios" role="alert">
            No se pudieron leer los comentarios.
            <button type="button" class="enlace-foto" onclick={leerComentarios}>Reintentar</button>
          </p>
        {:else if lista === null}
          <p class="nota-comentarios">Cargando comentarios…</p>
        {:else if lista.length === 0}
          <p class="nota-comentarios">Aún no hay comentarios en este caso.</p>
        {:else}
          <ol class="comentarios" data-testid="comentarios">
            {#each lista as c (c.id)}
              <li class="comentario">
                <span class="comentario-avatar" aria-hidden="true">{c.iniciales}</span>
                <div class="burbuja">
                  <div class="burbuja-cab">
                    <span class="burbuja-autor">{c.autor}</span>
                    <span class="burbuja-fecha">{fechaDeComentario(fechaDelMotor(c.fecha))}</span>
                  </div>
                  <p class="burbuja-texto">{c.contenido}</p>
                </div>
              </li>
            {/each}
          </ol>
        {/if}
        {#if terminado}
          <p class="nota-comentarios">El caso ya terminó: no admite comentarios nuevos.</p>
        {:else}
          <form class="comentar" onsubmit={publicar}>
            <input
              aria-label="Escribe un comentario"
              placeholder="Escribe un comentario…"
              maxlength={LARGO_MAXIMO}
              autocomplete="off"
              bind:value={borrador}
            />
            <button type="submit" class="boton-primario" disabled={enviando}>Comentar</button>
          </form>
        {/if}
      </div>
    </div>
  {:else}
    <div class="panel-cuerpo" role="tabpanel" id="panel-global" aria-labelledby="pestana-global">
      <div class="tarjeta-interior recorrido">
        <h2 class="recorrido-titulo">Recorrido del caso · {tarea.proceso || 'GestionPreventa'}</h2>
        {#if pasos}
          <ol class="pasos" data-testid="recorrido">
            {#each pasos as p (p.nombre)}
              <li class="paso {p.estado}" aria-current={p.estado === 'actual' ? 'step' : undefined}>
                <span class="paso-eje" aria-hidden="true">
                  <span class="paso-circulo"></span>
                  <span class="paso-linea"></span>
                </span>
                <div class="paso-textos">
                  <p class="paso-nombre">{p.nombre}<span class="oculto">{` (${ESTADO_DEL_PASO[p.estado]})`}</span></p>
                  <p class="paso-detalle">{p.detalle}</p>
                </div>
              </li>
            {/each}
          </ol>
        {:else}
          <p class="nota-comentarios">Esta tarea no es del proceso de preventa: no hay recorrido que mostrar.</p>
        {/if}
      </div>
    </div>
  {/if}
</section>
