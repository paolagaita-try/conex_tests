<script lang="ts">
  /**
   * Aviso flotante («toast») de envío correcto, como el diseño 1.7: píldora oscura (#14161F) abajo y al centro, con el
   * punto rosa. Se anuncia (`role="status"`) y toma el foco al aparecer; se oculta solo a los pocos segundos. Lo que
   * queda en pantalla es el aviso verde «Enviado · …» de la tarjeta del formulario (`AvisoEnviado`).
   */
  import { onMount } from 'svelte';

  interface Props {
    mensaje: string;
    /** Milisegundos antes de ocultarse (0 = no se oculta). */
    duracion?: number;
  }
  const { mensaje, duracion = 4000 }: Props = $props();

  let caja: HTMLDivElement | undefined = $state();
  let visible = $state(true);

  onMount(() => {
    caja?.focus();
    if (!duracion) return;
    const reloj = setTimeout(() => (visible = false), duracion);
    return () => clearTimeout(reloj);
  });
</script>

{#if visible}
  <div class="acuse" role="status" aria-live="polite" tabindex="-1" bind:this={caja} data-testid="acuse-flotante">
    <span class="punto" aria-hidden="true"></span>
    <span>{mensaje}</span>
  </div>
{/if}

<style>
  .acuse {
    position: fixed;
    left: 50%;
    bottom: 24px;
    transform: translateX(-50%);
    z-index: 60;
    width: max-content;
    max-width: calc(100vw - 32px);
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 12px 20px;
    background: var(--ds-tinta, #14161f);
    color: #fff;
    border-radius: 999px;
    box-shadow: 0 12px 30px rgba(20, 22, 31, 0.25);
    font-family: var(--ds-titulo, inherit);
    font-size: 13.5px;
    line-height: 1.4;
    animation: entra 0.25s cubic-bezier(0.4, 0, 0.2, 1);
  }
  .punto {
    flex: none;
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--ds-rosa-claro, #7fe3dc);
  }
  .acuse:focus-visible {
    outline: 2px solid var(--ds-rosa-claro, #7fe3dc);
    outline-offset: 2px;
  }
  @media (prefers-reduced-motion: reduce) {
    .acuse {
      animation: none;
    }
  }
  @keyframes entra {
    from {
      opacity: 0;
      transform: translate(-50%, 8px);
    }
    to {
      opacity: 1;
      transform: translate(-50%, 0);
    }
  }
</style>
