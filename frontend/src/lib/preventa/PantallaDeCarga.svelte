<script lang="ts">
  /**
   * Pantalla de carga limpia (diseño Trycore) mientras llegan los datos de Bonita y HubSpot: el formulario no se
   * muestra a medio armar («Cargando el ticket…», tarjetas con «—», avisos que cambian); aparece completo de una vez.
   * Ocupa el alto de la ventana para que el formulario no «salte» al aparecer.
   */
  import logo from './trycore-logo.png';

  const { mensaje = 'Cargando la información del caso…' }: { mensaje?: string } = $props();
</script>

<div class="carga" role="status" aria-live="polite" aria-busy="true" data-testid="pantalla-de-carga">
  <img src={logo} alt="Trycore" class="carga-logo" width="148" height="40" />
  <span class="carga-indicador" aria-hidden="true"></span>
  <p class="carga-texto">{mensaje}</p>
</div>

<style>
  .carga {
    min-height: calc(100vh - 2rem);
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 1.1rem;
    background: var(--ds-fondo, #f5f7fb);
  }
  .carga-logo {
    height: 40px;
    width: auto;
  }
  .carga-indicador {
    width: 34px;
    height: 34px;
    border-radius: 50%;
    border: 3px solid color-mix(in srgb, var(--ds-primario, #0a1a5c) 15%, transparent);
    border-top-color: var(--ds-acento, #14b8a6);
    animation: girar 0.8s linear infinite;
  }
  .carga-texto {
    margin: 0;
    font-size: 0.92rem;
    color: var(--ds-texto-suave, #5b6478);
  }
  @keyframes girar {
    to {
      transform: rotate(360deg);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .carga-indicador {
      animation-duration: 2.4s;
    }
  }
</style>
