<script lang="ts">
  /**
   * Aviso flotante («toast») de envío correcto, como el diseño definitivo (1.6.1): navy, abajo a la derecha, con el
   * icono de verificación turquesa. Se anuncia (`role="status"`) y toma el foco al aparecer; se oculta solo a los
   * pocos segundos. El acuse que queda en pantalla es la tarjeta «Tarea completada» (`EstadoDeEntrada`).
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
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#1FE0D7" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="m9 12 2 2 4-4" /></svg>
    <span>{mensaje}</span>
  </div>
{/if}

<style>
  .acuse {
    position: fixed;
    right: 24px;
    bottom: 24px;
    z-index: 50;
    max-width: calc(100vw - 48px);
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 12px 16px;
    background: var(--ds-navy, #1d2751);
    color: #fff;
    border-radius: 6px;
    box-shadow: 0 12px 32px rgba(10, 16, 40, 0.28);
    font-family: var(--ds-cuerpo, inherit);
    font-size: 14px;
    line-height: 1.4;
    animation: entra 0.25s cubic-bezier(0.4, 0, 0.2, 1);
  }
  .acuse svg {
    flex: none;
  }
  .acuse:focus-visible {
    outline: 3px solid #1fe0d7;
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
      transform: translateY(8px);
    }
    to {
      opacity: 1;
      transform: none;
    }
  }
</style>
