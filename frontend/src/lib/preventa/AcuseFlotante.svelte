<script lang="ts">
  /**
   * Aviso flotante («toast») de envío correcto. El acuse dentro de la tarjeta quedaba arriba, fuera de la vista de
   * quien acaba de pulsar «Enviar» al final del formulario (demo v1.5: «no sale nada»). Este queda fijo en pantalla,
   * se anuncia (`role="status"`), recibe el foco al aparecer y lleva a la lista de tareas.
   */
  import { onMount } from 'svelte';
  import { URL_LISTA_DE_TAREAS } from './contexto';

  interface Props {
    titulo: string;
    detalle?: string;
  }
  const { titulo, detalle = '' }: Props = $props();

  let caja: HTMLDivElement;
  let visible = $state(true);

  onMount(() => {
    caja?.focus();
    caja?.scrollIntoView?.({ block: 'nearest' });
  });
</script>

{#if visible}
  <div class="acuse" role="status" aria-live="polite" tabindex="-1" bind:this={caja} data-testid="acuse-flotante">
    <span class="marca" aria-hidden="true">✓</span>
    <div class="texto">
      <strong>{titulo}</strong>
      {#if detalle}<span>{detalle}</span>{/if}
      <a href={URL_LISTA_DE_TAREAS} target="_top">Ir a mi lista de tareas</a>
    </div>
    <button type="button" class="cerrar" aria-label="Cerrar el aviso" onclick={() => (visible = false)}>✕</button>
  </div>
{/if}

<style>
  .acuse {
    position: fixed;
    inset-block-start: 1rem;
    inset-inline-end: 1rem;
    z-index: 1000;
    max-inline-size: min(26rem, calc(100vw - 2rem));
    display: flex;
    gap: 0.75rem;
    align-items: flex-start;
    padding: 0.9rem 1rem;
    border-radius: 12px;
    background: #fff;
    border: 1px solid var(--tc-borde);
    border-inline-start: 5px solid var(--tc-turquesa);
    box-shadow: 0 12px 32px rgb(0 12 76 / 0.18);
    color: var(--tc-texto);
    animation: entra 0.2s ease-out;
  }
  .acuse:focus-visible {
    outline: 3px solid var(--tc-marino);
    outline-offset: 2px;
  }
  .marca {
    flex: none;
    inline-size: 1.75rem;
    block-size: 1.75rem;
    border-radius: 50%;
    display: grid;
    place-items: center;
    font-weight: 700;
    color: #fff;
    background: var(--tc-turquesa-texto);
  }
  .texto {
    display: grid;
    gap: 0.2rem;
    font-size: 0.9rem;
  }
  .texto strong {
    color: var(--tc-marino);
  }
  .texto span {
    color: var(--tc-texto-suave);
  }
  .texto a {
    color: var(--tc-turquesa-texto);
    font-weight: 600;
  }
  .cerrar {
    flex: none;
    border: 0;
    background: transparent;
    color: var(--tc-texto-suave);
    cursor: pointer;
    font-size: 0.9rem;
    padding: 0.1rem 0.3rem;
  }
  @media (prefers-reduced-motion: reduce) {
    .acuse {
      animation: none;
    }
  }
  @keyframes entra {
    from {
      opacity: 0;
      transform: translateY(-0.5rem);
    }
  }
</style>
