<script lang="ts">
  /**
   * «Mi perfil» del diseño: la foto (subir, cambiar o quitar; se guarda en Bonita como icono del usuario), el nombre, el rol, el nombre de
   * usuario y el correo de Bonita, «Cerrar sesión» y «Cerrar». Modal: el foco queda dentro (Tab y Mayús+Tab dan la
   * vuelta), Escape o el fondo lo cierran, y el foco vuelve al avatar que lo abrió (lo hace quien lo usa, en `alCerrar`).
   */
  import { onMount } from 'svelte';
  import Iconos from './Iconos.svelte';
  import type { Usuaria } from './datos';

  interface Props {
    usuaria: Usuaria;
    /** La foto en `data:` o `''`. */
    foto: string;
    alCambiarFoto: (archivo: File) => void;
    alQuitarFoto: () => void;
    alSalir: () => void;
    alCerrar: () => void;
  }
  const { usuaria, foto, alCambiarFoto, alQuitarFoto, alSalir, alCerrar }: Props = $props();

  let dialogo: HTMLDivElement | undefined = $state();
  let archivo: HTMLInputElement | undefined = $state();

  const ENFOCABLES = 'button:not([disabled]), [href], input:not([type="hidden"]):not([hidden]), select, [tabindex]:not([tabindex="-1"])';

  onMount(() => {
    dialogo?.focus();
  });

  function alTeclear(e: KeyboardEvent): void {
    if (e.key === 'Escape') {
      e.preventDefault();
      alCerrar();
      return;
    }
    if (e.key !== 'Tab' || !dialogo) return;
    const lista = [...dialogo.querySelectorAll<HTMLElement>(ENFOCABLES)].filter((el) => el.tabIndex >= 0);
    if (!lista.length) return;
    const primero = lista[0];
    const ultimo = lista[lista.length - 1];
    const activo = document.activeElement;
    if (e.shiftKey && (activo === primero || activo === dialogo)) {
      e.preventDefault();
      ultimo.focus();
    } else if (!e.shiftKey && activo === ultimo) {
      e.preventDefault();
      primero.focus();
    }
  }

  function elegirFoto(): void {
    archivo?.click();
  }

  function alElegirArchivo(e: Event): void {
    const entrada = e.currentTarget as HTMLInputElement;
    const f = entrada.files?.[0];
    if (f) alCambiarFoto(f);
    entrada.value = '';
  }
</script>

<svelte:window onkeydown={alTeclear} />

<!-- svelte-ignore a11y_click_events_have_key_events -->
<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="fondo-dialogo" onclick={alCerrar} data-testid="fondo-perfil">
  <!-- svelte-ignore a11y_click_events_have_key_events a11y_no_noninteractive_element_interactions -->
  <div
    class="dialogo"
    role="dialog"
    aria-modal="true"
    aria-labelledby="perfil-nombre"
    tabindex="-1"
    bind:this={dialogo}
    onclick={(e) => e.stopPropagation()}
  >
    <div class="dialogo-cab">
      <!-- La foto grande es un atajo para el ratón; con el teclado, el enlace «Subir foto» / «Cambiar foto» (mismo efecto,
           sin dos paradas de tabulación iguales). -->
      <button
        type="button"
        class="foto-grande"
        style:background-image={foto ? `url("${foto}")` : undefined}
        title="Cambiar foto"
        tabindex="-1"
        aria-hidden="true"
        onclick={elegirFoto}
        data-testid="foto-grande"
      >
        {#if !foto}<span>{usuaria.iniciales}</span>{/if}
        <span class="foto-insignia" aria-hidden="true"><Iconos nombre="camara" tam={13} grosor={2} /></span>
      </button>
      <input
        type="file"
        accept="image/*"
        hidden
        aria-label="Foto de perfil"
        bind:this={archivo}
        onchange={alElegirArchivo}
        data-testid="archivo-foto"
      />
      <div class="dialogo-quien">
        <h2 class="dialogo-nombre" id="perfil-nombre">{usuaria.nombre}</h2>
        {#if usuaria.rol}<span class="pastilla rosa rol-dialogo">{usuaria.rol}</span>{/if}
        <div class="acciones-foto">
          <button type="button" class="enlace-foto" onclick={elegirFoto}>{foto ? 'Cambiar foto' : 'Subir foto'}</button>
          {#if foto}<button type="button" class="enlace-foto gris" onclick={alQuitarFoto}>Quitar</button>{/if}
        </div>
      </div>
      <button type="button" class="cerrar-dialogo" title="Cerrar" aria-label="Cerrar" onclick={alCerrar}>
        <Iconos nombre="cerrar" tam={16} grosor={2} />
      </button>
    </div>
    <div class="dialogo-cuerpo">
      <div class="dato">
        <span class="dato-icono" aria-hidden="true"><Iconos nombre="mis" tam={16} grosor={1.8} /></span>
        <div>
          <p class="dato-rotulo">Nombre de usuario</p>
          <p class="dato-valor">{usuaria.usuario}</p>
        </div>
      </div>
      <div class="dato">
        <span class="dato-icono" aria-hidden="true"><Iconos nombre="correo" tam={16} grosor={1.8} /></span>
        <div>
          <p class="dato-rotulo">Correo electrónico</p>
          <p class="dato-valor">{usuaria.correo || '—'}</p>
        </div>
      </div>
    </div>
    <div class="dialogo-pie">
      <button type="button" class="salir" onclick={alSalir}><Iconos nombre="salir" tam={15} grosor={2} />Cerrar sesión</button>
      <button type="button" class="boton-secundario" onclick={alCerrar}>Cerrar</button>
    </div>
  </div>
</div>
