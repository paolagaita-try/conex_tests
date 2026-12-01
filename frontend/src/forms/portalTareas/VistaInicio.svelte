<script lang="ts">
  /**
   * Inicio del diseño: tres indicadores (abiertas, por vencer hoy, realizadas esta semana), «Mis tareas por etapa»,
   * «Alertas operativas» (vencidas, por vencer y prioridad alta) y «Próximas tareas» por fecha de vencimiento.
   */
  import Iconos, { type NombreDeIcono } from './Iconos.svelte';
  import {
    COLOR_DEL_VENCIMIENTO,
    alertas as calcularAlertas,
    clienteDe,
    consultoraDe,
    etapas as calcularEtapas,
    fechaDelDiseno,
    porVencimiento,
    prioridadDe,
    realizadasEstaSemana,
    referenciaDe,
    tiempoRestante,
    vencimientoDe,
    venceDe,
    type Tarea,
    type Usuaria,
  } from './datos';
  import type { Seccion } from './vistas';

  interface Props {
    abiertas: Tarea[];
    realizadas: Tarea[];
    usuaria: Usuaria | null;
    ahora: Date;
    cargando: boolean;
    completando: boolean;
    alIr: (s: Seccion) => void;
    alAbrir: (t: Tarea) => void;
  }
  const { abiertas, realizadas, usuaria, ahora, cargando, completando, alIr, alAbrir }: Props = $props();

  const venc = (t: Tarea) => vencimientoDe(venceDe(t), ahora);
  const vencidas = $derived(abiertas.filter((t) => venc(t) === 'vencida').length);
  const hoy = $derived(abiertas.filter((t) => venc(t) === 'porVencer').length);
  const semana = $derived(realizadasEstaSemana(realizadas, ahora));
  const etapas = $derived(calcularEtapas(abiertas));
  const maxEtapa = $derived(Math.max(1, ...etapas.map((e) => e.cuenta)));
  const alertas = $derived(calcularAlertas(abiertas, ahora));
  const filas = $derived(porVencimiento(abiertas));

  interface Kpi {
    id: string;
    rotulo: string;
    valor: number;
    nota: string;
    fondo: string;
    tinta: string;
    icono: NombreDeIcono;
    ir: Seccion;
  }
  const kpis = $derived<Kpi[]>([
    {
      id: 'mis',
      rotulo: 'Mis tareas abiertas',
      valor: abiertas.length,
      nota: vencidas ? `${vencidas} con vencimiento atrasado` : 'Ninguna con vencimiento atrasado',
      fondo: '#E3FAF8',
      tinta: '#000C4C',
      icono: 'kpiAbiertas',
      ir: 'mis',
    },
    {
      id: 'porvencer',
      rotulo: 'Por vencer hoy',
      valor: hoy,
      nota: 'Tareas con vencimiento < 24 h',
      fondo: '#FDF3E3',
      tinta: '#92400E',
      icono: 'porvencer',
      ir: 'porvencer',
    },
    {
      id: 'realizadas',
      rotulo: 'Realizadas esta semana',
      valor: semana,
      nota: 'Tareas completadas',
      fondo: '#E6F5EC',
      tinta: '#166534',
      icono: 'realizadas',
      ir: 'realizadas',
    },
  ]);
</script>

<div class="kpis">
  {#each kpis as k (k.id)}
    <button type="button" class="kpi" onclick={() => alIr(k.ir)} data-testid={`kpi-${k.id}`}>
      <span class="kpi-cab">
        <span class="kpi-icono" style:background={k.fondo} style:color={k.tinta}>
          <Iconos nombre={k.icono} tam={16} grosor={1.8} />
        </span>
        <span class="kpi-rotulo" style:color={k.tinta}>{k.rotulo}</span>
      </span>
      <span class="kpi-valor">{cargando ? '…' : k.valor}</span>
      <span class="kpi-nota">{k.nota}</span>
    </button>
  {/each}
</div>

<div class="dos">
  <section class="tarjeta" aria-labelledby="t-etapas">
    <h2 class="titulo-tarjeta" id="t-etapas">Mis tareas por etapa</h2>
    <ul class="etapas">
      {#each etapas as e (e.nombre)}
        <li class="etapa" data-testid="etapa">
          <span class="etapa-nombre">{e.nombre}</span>
          <span class="barra" aria-hidden="true"><span style:width={`${(e.cuenta / maxEtapa) * 100}%`}></span></span>
          <span class="etapa-cuenta">{cargando ? '…' : e.cuenta}</span>
        </li>
      {/each}
    </ul>
  </section>

  <section class="tarjeta alertas" aria-labelledby="t-alertas">
    <div class="cab-alertas">
      <h2 class="titulo-tarjeta" id="t-alertas">Alertas operativas</h2>
      <span class="pastilla chica rosa" data-testid="cuenta-alertas"
        >{alertas.length}<span class="oculto">{` ${alertas.length === 1 ? 'alerta' : 'alertas'}`}</span></span
      >
    </div>
    {#if alertas.length}
      <ul class="lista-alertas">
        {#each alertas as a (a.tarea.id)}
          <li>
            <button type="button" class="alerta" onclick={() => alAbrir(a.tarea)} data-testid="alerta">
              <span class="alerta-punto" style:background={a.color} aria-hidden="true"></span>
              <span class="alerta-textos">
                <span class="alerta-titulo">{a.motivo} · {a.tarea.nombre}</span>
                <span class="alerta-detalle"
                  >{referenciaDe(a.tarea)} · {clienteDe(a.tarea, completando)} · {consultoraDe(a.tarea, usuaria)}</span
                >
              </span>
            </button>
          </li>
        {/each}
      </ul>
    {:else}
      <div class="vacio-guiones">{cargando || completando ? 'Revisando…' : 'Sin alertas activas.'}</div>
    {/if}
  </section>
</div>

<section class="tarjeta proximas" aria-labelledby="t-proximas">
  <h2 class="titulo-tarjeta" id="t-proximas">Próximas tareas</h2>
  <div class="desliza">
    <table class="tabla">
      <colgroup>
        <col style="width:27%" />
        <col style="width:31%" />
        <col style="width:13%" />
        <col style="width:16%" />
        <col style="width:13%" />
      </colgroup>
      <thead>
        <tr>
          <th scope="col">Tarea</th>
          <th scope="col">Cliente</th>
          <th scope="col">Prioridad</th>
          <th scope="col">Fecha límite</th>
          <th scope="col">Vencimiento</th>
        </tr>
      </thead>
      <tbody>
        {#each filas as t (t.id)}
          {@const p = prioridadDe(t.ticket?.prioridad)}
          {@const v = venceDe(t)}
          <!-- La fila entera abre la tarea con el ratón; con el teclado, el botón del nombre. -->
          <!-- svelte-ignore a11y_click_events_have_key_events a11y_no_noninteractive_element_interactions -->
          <tr class="fila-tabla" onclick={() => alAbrir(t)} data-testid="proxima">
            <td>
              <button
                type="button"
                class="nombre-tarea"
                onclick={(e) => {
                  e.stopPropagation();
                  alAbrir(t);
                }}>{t.nombre}</button
              >
              <span class="ref">{referenciaDe(t)}</span>
            </td>
            <td class="cliente">{clienteDe(t, completando)} · {consultoraDe(t, usuaria)}</td>
            <td>
              {#if p}
                <span class="pastilla chica" style:background={p.fondo} style:color={p.color}>{p.texto}</span>
              {:else}
                <span class="fecha">—</span>
              {/if}
            </td>
            <td class="fecha">{fechaDelDiseno(v)}</td>
            <td class="relativo" style:color={COLOR_DEL_VENCIMIENTO[venc(t)]}>{tiempoRestante(v, ahora).texto}</td>
          </tr>
        {:else}
          <tr>
            <td colspan="5" class="sin-filas"
              >{cargando ? 'Cargando…' : 'No tienes tareas abiertas.'}</td
            >
          </tr>
        {/each}
      </tbody>
    </table>
  </div>
</section>
