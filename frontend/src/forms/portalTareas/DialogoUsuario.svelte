<script lang="ts">
  /**
   * «Detalles del usuario»: la persona de la sesión (usuario, cargo, correo), el idioma de Bonita y «Cerrar sesión».
   * Modal: se cierra con Escape, con el fondo o con «Cerrar», y el foco vuelve al botón que lo abrió (lo hace quien lo
   * usa, con `alCerrar`).
   */
  import { onMount } from 'svelte';
  import Iconos from './Iconos.svelte';
  import type { Idioma, Usuaria } from './datos';

  interface Props {
    usuaria: Usuaria;
    idiomas: Idioma[];
    idioma: string;
    alCerrar: () => void;
    alAplicarIdioma: (locale: string) => void;
    alSalir: () => void;
  }
  const { usuaria, idiomas, idioma, alCerrar, alAplicarIdioma, alSalir }: Props = $props();

  // svelte-ignore state_referenced_locally
  let elegido = $state(idioma);
  let mensaje = $state('');
  let dialogo: HTMLDivElement | undefined = $state();

  /** El idioma elegido aunque no esté en la lista (p. ej. sin permiso para leerla): la lista real, más el actual. */
  const opciones = $derived(
    idiomas.some((i) => i.locale === idioma) ? idiomas : [{ locale: idioma, nombre: idioma }, ...idiomas],
  );

  onMount(() => {
    dialogo?.focus();
    const alTeclear = (e: KeyboardEvent) => {
      if (e.key === 'Escape') alCerrar();
    };
    window.addEventListener('keydown', alTeclear);
    return () => window.removeEventListener('keydown', alTeclear);
  });

  function aplicar(): void {
    mensaje = 'Idioma actualizado';
    alAplicarIdioma(elegido);
  }
</script>

<!-- svelte-ignore a11y_click_events_have_key_events -->
<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="fondo" onclick={alCerrar} data-testid="fondo-usuario">
  <!-- svelte-ignore a11y_click_events_have_key_events -->
  <div
    role="dialog"
    aria-modal="true"
    aria-label="Detalles del usuario"
    class="dialogo"
    tabindex="-1"
    bind:this={dialogo}
    onclick={(e) => e.stopPropagation()}
  >
    <div class="cabeza">
      <div class="avatar" aria-hidden="true">{usuaria.iniciales}</div>
      <div class="quien">
        <span class="nombre">{usuaria.nombre}</span>
        {#if usuaria.rol}<span class="rol">{usuaria.rol}</span>{/if}
      </div>
      <button type="button" class="cerrar" title="Cerrar" aria-label="Cerrar" onclick={alCerrar}>
        <Iconos nombre="cerrar" grosor={2} />
      </button>
    </div>
    <div class="cuerpo">
      <div class="datos">
        <div class="dato">
          <span class="ico"><Iconos nombre="usuario" /></span>
          <div class="texto"><span class="et">Nombre de usuario</span><span class="va">{usuaria.usuario}</span></div>
        </div>
        <div class="dato">
          <span class="ico"><Iconos nombre="correo" /></span>
          <div class="texto"><span class="et">Correo electrónico</span><span class="va correo">{usuaria.correo || '—'}</span></div>
        </div>
      </div>
      <div class="idioma">
        <label for="idioma-bonita">Idioma</label>
        <div class="fila">
          <select id="idioma-bonita" bind:value={elegido} onchange={() => (mensaje = '')}>
            {#each opciones as o (o.locale)}
              <option value={o.locale}>{o.nombre}</option>
            {/each}
          </select>
          <button type="button" class="aplicar" onclick={aplicar}>Aplicar</button>
        </div>
        {#if mensaje}<span class="ok" role="status">{mensaje}</span>{/if}
      </div>
    </div>
    <div class="pie">
      <button type="button" class="salir" onclick={alSalir}><Iconos nombre="salir" tam={15} grosor={2} />Cerrar sesión</button>
      <button type="button" class="secundario" onclick={alCerrar}>Cerrar</button>
    </div>
  </div>
</div>

<style>
  .fondo {
    position: fixed;
    inset: 0;
    z-index: 100;
    background: rgba(30, 8, 16, 0.55);
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 24px;
  }
  .dialogo {
    width: 100%;
    max-width: 460px;
    background: #fff;
    border-radius: 6px;
    box-shadow: 0 24px 60px rgba(30, 8, 16, 0.35);
    overflow: hidden;
    outline: none;
  }
  .cabeza {
    position: relative;
    padding: 28px 28px 22px;
    display: flex;
    align-items: center;
    gap: 16px;
    border-bottom: 1px solid #eadde2;
  }
  .avatar {
    flex: none;
    width: 64px;
    height: 64px;
    border-radius: 999px;
    background: #5e1832;
    color: #fff;
    display: flex;
    align-items: center;
    justify-content: center;
    font-family: Poppins, sans-serif;
    font-size: 22px;
    font-weight: 600;
    box-shadow: 0 0 0 4px #f7ebef;
  }
  .quien {
    display: flex;
    flex-direction: column;
    gap: 4px;
    min-width: 0;
  }
  .nombre {
    font-family: Poppins, sans-serif;
    font-size: 18px;
    font-weight: 700;
    color: #3f0f21;
    letter-spacing: -0.01em;
  }
  .rol {
    display: inline-flex;
    align-self: flex-start;
    padding: 3px 10px;
    border-radius: 999px;
    background: #f7ebef;
    color: #5e1832;
    font-family: Poppins, sans-serif;
    font-size: 11.5px;
    font-weight: 600;
  }
  .cerrar {
    position: absolute;
    top: 12px;
    right: 12px;
    width: 32px;
    height: 32px;
    border: 0;
    border-radius: 6px;
    background: transparent;
    color: #7a6b71;
    cursor: pointer;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .cerrar:hover {
    background: #f7ebef;
    color: #5e1832;
  }
  .cuerpo {
    padding: 20px 28px;
    display: flex;
    flex-direction: column;
    gap: 18px;
  }
  .datos {
    margin: 0;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 14px;
  }
  .dato {
    display: flex;
    align-items: center;
    gap: 12px;
  }
  .ico {
    flex: none;
    width: 34px;
    height: 34px;
    border-radius: 6px;
    background: #f7ebef;
    color: #7a1f42;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .texto {
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }
  .et {
    font-family: Poppins, sans-serif;
    font-size: 11.5px;
    font-weight: 500;
    color: #7a6b71;
  }
  .va {
    margin: 0;
    font-size: 14.5px;
    color: #3f0f21;
  }
  .correo {
    overflow-wrap: break-word;
  }
  .idioma {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding-top: 16px;
    border-top: 1px solid #f1e7ea;
  }
  label {
    font-family: Poppins, sans-serif;
    font-size: 13px;
    font-weight: 600;
    color: #3f0f21;
    margin: 0;
  }
  .fila {
    display: flex;
    gap: 10px;
  }
  select {
    flex: 1;
    min-width: 0;
    height: 40px;
    padding: 0 10px;
    font-family: Karla, sans-serif;
    font-size: 14px;
    color: #3f0f21;
    background: #fff;
    border: 1px solid #dcccd2;
    border-radius: 4px;
    outline: none;
    cursor: pointer;
  }
  select:focus {
    border-color: #7a1f42;
    box-shadow: 0 0 0 3px rgba(122, 31, 66, 0.14);
  }
  .aplicar {
    height: 40px;
    padding: 0 18px;
    border: 0;
    border-radius: 6px;
    background: #5e1832;
    color: #fff;
    font-family: Poppins, sans-serif;
    font-size: 13px;
    font-weight: 600;
    cursor: pointer;
  }
  .aplicar:hover {
    background: #4a1228;
  }
  .ok {
    font-size: 12.5px;
    color: #15803d;
  }
  .pie {
    padding: 14px 28px;
    background: #fbf8f9;
    border-top: 1px solid #eadde2;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }
  .salir {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    height: 38px;
    padding: 0 14px;
    border: 1px solid #fecaca;
    border-radius: 6px;
    background: #fff;
    color: #b91c1c;
    font-family: Poppins, sans-serif;
    font-size: 13px;
    font-weight: 600;
    cursor: pointer;
  }
  .salir:hover {
    background: #fef2f2;
    border-color: #dc2626;
  }
  .secundario {
    height: 38px;
    padding: 0 18px;
    border: 1px solid #dcccd2;
    border-radius: 6px;
    background: #fff;
    color: #3f0f21;
    font-family: Poppins, sans-serif;
    font-size: 13px;
    font-weight: 600;
    cursor: pointer;
  }
  .secundario:hover {
    background: #f7ebef;
  }
  button:focus-visible,
  select:focus-visible {
    outline: 2px solid #7a1f42;
    outline-offset: 2px;
  }
</style>
