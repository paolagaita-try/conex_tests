<script lang="ts">
  /**
   * «Tickets por vencer» (las abiertas, por fecha de vencimiento, con el tiempo restante) y «Tickets cerrados» (las
   * realizadas, de la más reciente a la más antigua, con su fecha de cierre y su resultado): las filas-tarjeta del diseño.
   */
  import Iconos from './Iconos.svelte';
  import {
    clienteDe,
    fechaDelDiseno,
    fechaDelMotor,
    prioridadDe,
    referenciaDe,
    resultadoDe,
    tiempoRestante,
    venceDe,
    type Tarea,
  } from './datos';

  interface Props {
    tipo: 'porvencer' | 'realizadas';
    /** Las filas, ya en su orden. */
    tareas: Tarea[];
    /** Todas las tareas de la persona (para deducir el resultado de una validación). */
    todas: Tarea[];
    /** Cuántas hay en el motor (las realizadas se leen hasta un máximo). */
    total: number;
    ahora: Date;
    cargando: boolean;
    completando: boolean;
    alAbrir: (t: Tarea) => void;
  }
  const { tipo, tareas, todas, total, ahora, cargando, completando, alAbrir }: Props = $props();

  const porVencer = $derived(tipo === 'porvencer');
  const idTitulo = $derived(`t-${tipo}`);
  const ESTADOS: Readonly<Record<string, string>> = { aborted: 'Anulada', skipped: 'Omitida', cancelled: 'Cancelada' };
</script>

<section class="tarjeta" aria-labelledby={idTitulo}>
  <div class="cab-lista">
    <div class="textos">
      <h2 class="titulo-tarjeta" id={idTitulo}>{porVencer ? 'Tickets por vencer' : 'Tickets cerrados'}</h2>
      <p class="subtitulo">
        {porVencer ? 'Ordenados por fecha de vencimiento' : 'Tareas terminadas, de la más reciente a la más antigua'}
      </p>
    </div>
    <span class="pastilla" class:rosa={porVencer} class:verde={!porVencer} data-testid="cuenta-lista">
      {cargando ? '…' : total}
      {porVencer ? 'tickets' : 'cerradas'}
    </span>
  </div>

  {#if tareas.length}
    <ul class="tickets">
      {#each tareas as t (t.id)}
        {@const p = prioridadDe(t.ticket?.prioridad)}
        {@const cliente = clienteDe(t, completando)}
        <li class="ticket" data-testid="ticket">
          <div class="ticket-cab">
            <div class="ticket-quien">
              <span class="ticket-icono" class:rosa={porVencer} class:verde={!porVencer} aria-hidden="true">
                <Iconos nombre="ticket" tam={17} grosor={1.7} />
              </span>
              <div class="ticket-textos">
                <h3 class="ticket-titulo">{cliente}</h3>
                <span class="ticket-sub">{referenciaDe(t)} · {t.nombre}</span>
              </div>
            </div>
            <button
              type="button"
              class="boton-pildora"
              aria-label={`${porVencer ? 'Abrir' : 'Ver'} ${t.nombre} · ${cliente}`}
              onclick={() => alAbrir(t)}>{porVencer ? 'Abrir' : 'Ver'}</button
            >
          </div>
          <dl class="ticket-datos">
            <div>
              <dt>Prioridad</dt>
              <dd>
                {#if p}
                  <span class="pastilla" style:background={p.fondo} style:color={p.color}>{p.texto}</span>
                {:else}
                  <span class="valor">—</span>
                {/if}
              </dd>
            </div>
            {#if porVencer}
              {@const vence = venceDe(t)}
              {@const r = tiempoRestante(vence, ahora)}
              <div>
                <dt>Vencimiento</dt>
                <dd><span class="valor">{vence ? fechaDelDiseno(vence) : 'Sin fecha definida'}</span></dd>
              </div>
              <div>
                <dt>Tiempo restante</dt>
                <dd>
                  <span class="pastilla" style:background={r.fondo} style:color={r.color} data-testid="tiempo-restante"
                    >{r.texto}</span
                  >
                </dd>
              </div>
            {:else}
              {@const res = resultadoDe(t, todas)}
              {@const estado = ESTADOS[t.estadoMotor]}
              <div>
                <dt>Fecha de cierre</dt>
                <dd><span class="valor">{fechaDelDiseno(fechaDelMotor(t.fecha))}</span></dd>
              </div>
              <div>
                <dt>Resultado</dt>
                <dd>
                  <span class="valor resultado" style:color={res?.color ?? '#3A3A40'} data-testid="resultado"
                    >{res?.texto ?? '—'}</span
                  >
                </dd>
              </div>
              <div>
                <dt>Estado</dt>
                <dd>
                  {#if estado}
                    <span class="pastilla" style:background="#F3F3F5" style:color="#6B6E7A">{estado}</span>
                  {:else}
                    <span class="pastilla verde"><Iconos nombre="check" tam={12} grosor={2.6} />Cerrada</span>
                  {/if}
                </dd>
              </div>
            {/if}
          </dl>
        </li>
      {/each}
    </ul>
    {#if !porVencer && total > tareas.length}
      <p class="ticket-pie">Se muestran las {tareas.length} más recientes de {total}.</p>
    {/if}
  {:else}
    <div class="vacio-guiones">
      {cargando ? 'Cargando…' : porVencer ? 'No hay tickets por vencer.' : 'Aún no hay tareas cerradas.'}
    </div>
  {/if}
</section>
