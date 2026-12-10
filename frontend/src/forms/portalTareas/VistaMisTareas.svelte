<script lang="ts">
  import Desplegable from '../../lib/ui/Desplegable.svelte';
  /**
   * «Mis tareas» del diseño: a la izquierda (máx. 460 px) los filtros (proceso y nombre) y la lista ordenable por
   * nombre; a la derecha, «Selecciona una tarea» o el panel de la tarea elegida (formulario, comentarios, vista global).
   * Sin elegir y sin haber cerrado el panel, se abre la primera de la lista.
   */
  import Iconos from './Iconos.svelte';
  import PanelDeTarea from './PanelDeTarea.svelte';
  import { claveDe, clienteDe, fechaDelDiseno, referenciaDe, venceDe, type Tarea } from './datos';
  import type { Servicios } from './servicios';
  import type { Pestana } from './vistas';

  interface Props {
    abiertas: Tarea[];
    realizadas: Tarea[];
    cargando: boolean;
    completando: boolean;
    /** La tarea elegida (`claveDe`) o `null`. */
    seleccion: string | null;
    /** `true` si la persona cerró el panel (entonces no se abre ninguna sola). */
    cerrado: boolean;
    pestana: Pestana;
    comentarios: Servicios['comentarios'];
    historial: Servicios['historial'];
    comentar: Servicios['comentar'];
    alElegir: (t: Tarea) => void;
    alCerrar: () => void;
    alCambiarPestana: (p: Pestana) => void;
    alActualizar: () => void;
    avisar: (mensaje: string) => void;
  }
  const {
    abiertas,
    realizadas,
    cargando,
    completando,
    seleccion,
    cerrado,
    pestana,
    comentarios,
    historial,
    comentar,
    alElegir,
    alCerrar,
    alCambiarPestana,
    alActualizar,
    avisar,
  }: Props = $props();

  let proceso = $state('Todos');
  let busqueda = $state('');
  let ascendente = $state(true);
  let giros = $state(0);

  const todas = $derived([...abiertas, ...realizadas]);
  const buscada = $derived(seleccion ? (todas.find((t) => claveDe(t) === seleccion) ?? null) : null);
  /** Las abiertas y, si se eligió una realizada (desde «Tareas realizadas»), también esa. */
  const base = $derived(buscada?.realizada ? [...abiertas, buscada] : abiertas);
  const procesos = $derived([...new Set(base.map((t) => t.proceso).filter(Boolean))].sort());
  const lista = $derived.by(() => {
    const q = busqueda.trim().toLowerCase();
    const signo = ascendente ? 1 : -1;
    return base
      .filter((t) => (proceso === 'Todos' || t.proceso === proceso) && (!q || t.nombre.toLowerCase().includes(q)))
      .sort((a, b) => signo * a.nombre.localeCompare(b.nombre, 'es') || a.orden - b.orden);
  });
  const sel = $derived(buscada);
  const rango = $derived(`${lista.length ? `1 - ${lista.length}` : '0'} / ${lista.length}`);

  // Sin tarea elegida (o la elegida ya no está: se envió) y sin haber cerrado el panel, se elige la primera de la
  // lista: queda fija aunque luego cambien los filtros.
  $effect(() => {
    if (!buscada && !cerrado && lista.length) alElegir(lista[0]);
  });

  function actualizar(): void {
    giros += 1;
    alActualizar();
  }
</script>

<div class="mis">
  <div class="mis-izquierda">
    <section class="tarjeta compacta" aria-labelledby="t-filtros">
      <h2 class="titulo-chico" id="t-filtros">Filtros</h2>
      <div class="filtros">
        <div class="campo">
          <span id="filtro-proceso-etiqueta">Proceso</span>
          <Desplegable
            id="filtro-proceso"
            etiquetadoPor="filtro-proceso-etiqueta"
            bind:valor={proceso}
            opciones={[{ valor: 'Todos', etiqueta: 'Todos' }, ...procesos.map((p) => ({ valor: p, etiqueta: p }))]}
          />
        </div>
      </div>
      <label class="buscador">
        <Iconos nombre="buscar" tam={15} grosor={1.8} />
        <span class="oculto">Buscar por nombre de tarea</span>
        <input type="search" placeholder="Buscar por nombre de tarea" bind:value={busqueda} />
      </label>
    </section>

    <section class="tarjeta compacta" aria-labelledby="t-lista">
      <div class="lista-cab">
        <h2 class="titulo-chico" id="t-lista">Lista de tareas</h2>
        <span class="rango" data-testid="rango">{rango}</span>
        <button type="button" class="boton-cuadrado" title="Actualizar" aria-label="Actualizar" onclick={actualizar}>
          <span class="giro" style:transform={`rotate(${giros * 360}deg)`}
            ><Iconos nombre="actualizar" tam={15} grosor={1.8} /></span
          >
        </button>
      </div>
      <div class="rejilla-tareas cabecera-rosa">
        <button
          type="button"
          onclick={() => (ascendente = !ascendente)}
          aria-label={`Tarea, orden ${ascendente ? 'ascendente' : 'descendente'}: cambiar el orden`}
          data-testid="ordenar">Tarea {ascendente ? '↑' : '↓'}</button
        >
        <span aria-hidden="true">Proceso</span>
        <span aria-hidden="true">Vencimiento</span>
      </div>
      {#if lista.length}
        <ul class="filas-tareas">
          {#each lista as t (claveDe(t))}
            {@const elegida = sel !== null && claveDe(sel) === claveDe(t)}
            <li>
              <button
                type="button"
                class="fila-tarea rejilla-tareas"
                class:elegida
                aria-pressed={elegida}
                onclick={() => alElegir(t)}
                data-testid="fila-tarea"
              >
                <span class="celda-nombre">
                  <span class="nombre">{t.nombre}</span>
                  <span class="sub">{referenciaDe(t)} · {clienteDe(t, completando)}</span>
                </span>
                <span class="proceso"><span class="oculto">{'Proceso: '}</span>{t.proceso}</span>
                <span class="vence"><span class="oculto">{'Vencimiento: '}</span>{fechaDelDiseno(venceDe(t))}</span>
              </button>
            </li>
          {/each}
        </ul>
      {:else}
        <div class="vacio-lista">{cargando ? 'Cargando…' : 'No hay tareas con estos filtros.'}</div>
      {/if}
    </section>
  </div>

  {#if sel}
    {#key claveDe(sel)}
      <PanelDeTarea
        tarea={sel}
        {todas}
        {pestana}
        {comentarios}
        {historial}
        {comentar}
        {avisar}
        {alCerrar}
        {alCambiarPestana}
      />
    {/key}
  {:else}
    <section class="tarjeta sin-seleccion" aria-labelledby="t-sin-seleccion">
      <span class="icono-cuadro" aria-hidden="true"><Iconos nombre="portapapeles" tam={20} grosor={1.6} /></span>
      <h2 class="titulo-chico" id="t-sin-seleccion">Selecciona una tarea</h2>
      <p class="texto">El formulario se abre aquí.</p>
    </section>
  {/if}
</div>
