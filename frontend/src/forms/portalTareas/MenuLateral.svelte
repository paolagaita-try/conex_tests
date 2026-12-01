<script lang="ts">
  /**
   * Menú lateral del diseño: blanco, plegable de 248 px (logo completo) a 72 px (símbolo); grupos «Operación» (Inicio)
   * y «Tareas» (Mis tareas con su contador, Por vencer, Tareas realizadas). Plegado, los grupos son separadores y Mis
   * tareas lleva un punto si tiene tareas abiertas.
   */
  import Iconos, { type NombreDeIcono } from './Iconos.svelte';
  import logoTrycore from './imagenes/logo-trycore.png';
  import simboloTrycore from './imagenes/logo-trycore-simbolo.png';
  import { TITULOS, type Seccion } from './vistas';
  import type { Usuaria } from './datos';

  interface Props {
    seccion: Seccion;
    expandido: boolean;
    /** Tareas abiertas; `null` mientras se cargan. */
    abiertas: number | null;
    /** La persona de la sesión (para el avatar del pie del riel plegado); `null` mientras carga. */
    usuaria?: Usuaria | null;
    /** Foto de perfil (data URI); '' si no hay. */
    foto?: string;
    alIr: (s: Seccion) => void;
    alPlegar: () => void;
    /** Abre el diálogo de perfil (avatar del pie). */
    alPerfil?: () => void;
    /** Cierra la sesión (icono del pie). */
    alSalir?: () => void;
  }
  const {
    seccion,
    expandido,
    abiertas,
    usuaria = null,
    foto = '',
    alIr,
    alPlegar,
    alPerfil,
    alSalir,
  }: Props = $props();

  const TAREAS: readonly (readonly [Seccion, NombreDeIcono])[] = [
    ['mis', 'mis'],
    ['porvencer', 'porvencer'],
    ['realizadas', 'realizadas'],
  ];
</script>

<aside class="lateral" class:plegado={!expandido} aria-label="Menú">
  {#if expandido}
    <div class="marca">
      <img src={logoTrycore} alt="Trycore" />
      <button
        type="button"
        class="boton-plegar"
        title="Contraer menú"
        aria-label="Contraer menú"
        aria-expanded="true"
        onclick={alPlegar}
      >
        <Iconos nombre="panel" tam={18} grosor={1.6} />
      </button>
    </div>
  {:else}
    <button
      type="button"
      class="simbolo"
      title="Expandir menú"
      aria-label="Expandir menú"
      aria-expanded="false"
      onclick={alPlegar}
    >
      <img src={simboloTrycore} alt="" />
    </button>
  {/if}

  <nav aria-label="Secciones">
    {#if expandido}
      <span class="grupo">Operación</span>
    {:else}
      <div class="separador" aria-hidden="true"></div>
    {/if}
    <button
      type="button"
      class="item"
      class:activo={seccion === 'inicio'}
      title="Inicio"
      aria-current={seccion === 'inicio' ? 'page' : undefined}
      onclick={() => alIr('inicio')}
      data-testid="menu-inicio"
    >
      <Iconos nombre="inicio" tam={18} grosor={1.6} />
      {#if expandido}<span class="rotulo">Inicio</span>{:else}<span class="oculto">Inicio</span>{/if}
    </button>

    {#if expandido}
      <span class="grupo segundo">Tareas</span>
    {:else}
      <div class="separador segundo" aria-hidden="true"></div>
    {/if}
    {#each TAREAS as [k, icono] (k)}
      <button
        type="button"
        class="item"
        class:activo={seccion === k}
        title={TITULOS[k]}
        aria-current={seccion === k ? 'page' : undefined}
        onclick={() => alIr(k)}
        data-testid={`menu-${k}`}
      >
        <Iconos nombre={icono} tam={18} grosor={1.6} />
        {#if expandido}
          <span class="rotulo">{TITULOS[k]}</span>
          {#if k === 'mis' && abiertas !== null}
            <span class="contador" data-testid="cuenta-mis"
              >{abiertas}<span class="oculto">{` ${abiertas === 1 ? 'abierta' : 'abiertas'}`}</span></span
            >
          {/if}
        {:else}
          <span class="oculto"
            >{TITULOS[k]}{k === 'mis' && abiertas ? ` (${abiertas} ${abiertas === 1 ? 'abierta' : 'abiertas'})` : ''}</span
          >
          {#if k === 'mis' && abiertas}<span class="punto-mis" aria-hidden="true" data-testid="punto-mis"></span>{/if}
        {/if}
      </button>
    {/each}
  </nav>

  {#if !expandido && usuaria}
    <!-- Pie del riel plegado (estilo de la referencia): avatar de la persona y cerrar sesión. Abierto, esto vive en
         la cabecera; por eso el pie solo aparece plegado y no duplica a la persona. -->
    <div class="pie">
      <button
        type="button"
        class="avatar-mini"
        title="Mi perfil"
        aria-label="Mi perfil"
        aria-haspopup="dialog"
        style:background-image={foto ? `url("${foto}")` : undefined}
        onclick={alPerfil}
        data-testid="boton-usuaria-lateral"
      >
        {#if !foto}<span aria-hidden="true">{usuaria.iniciales}</span>{/if}
      </button>
      <button
        type="button"
        class="salir-lateral"
        title="Cerrar sesión"
        aria-label="Cerrar sesión"
        onclick={alSalir}
        data-testid="menu-salir"
      >
        <Iconos nombre="salir" tam={18} grosor={1.6} />
      </button>
    </div>
  {/if}
</aside>
<div class="hueco-lateral" aria-hidden="true"></div>
