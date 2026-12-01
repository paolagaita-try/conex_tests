<script lang="ts">
  /**
   * Vista «enviado» de un formulario de tarea (decisión de la usuaria, 2026-12-01): al enviar, la información del caso y
   * el formulario se sustituyen por esta tarjeta (check verde, resultado, qué pasa ahora y «Ir a mi lista de tareas»),
   * y la página sube hasta ella. Antes era un aviso verde dentro de la tarjeta del formulario y, como quien envía está
   * abajo junto al botón, parecía que no había pasado nada.
   */
  import { URL_LISTA_DE_TAREAS } from './contexto';

  interface Props {
    /** «Enviado · Viable». */
    titulo: string;
    /** Lo que pasa ahora con el caso y el ticket. */
    detalle: string;
  }
  const { titulo, detalle }: Props = $props();

  let raiz: HTMLElement | undefined = $state();

  // Sube la vista hasta la tarjeta y le da el foco (lo anuncia el lector de pantalla). jsdom no tiene scrollIntoView.
  $effect(() => {
    if (!raiz) return;
    raiz.scrollIntoView?.({ block: 'start', behavior: 'smooth' });
    raiz.focus({ preventScroll: true });
  });
</script>

<section
  class="ds-tarjeta enviado"
  data-testid="aviso-enviado"
  aria-labelledby="titulo-enviado"
  tabindex="-1"
  bind:this={raiz}
>
  <span class="icono" aria-hidden="true"
    ><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"
      ><path d="m5 12 5 5 9-10" /></svg
    ></span
  >
  <h2 id="titulo-enviado">{titulo}</h2>
  <p>{detalle}</p>
  <a class="ir" href={URL_LISTA_DE_TAREAS} target="_top">Ir a mi lista de tareas</a>
</section>

<style>
  .enviado {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 10px;
    padding: 40px 24px 36px;
    text-align: center;
    outline: none;
  }
  .icono {
    width: 60px;
    height: 60px;
    margin-bottom: 6px;
    border-radius: 50%;
    background: var(--ds-verde-fondo, #e6f5ec);
    color: var(--ds-verde-texto, #166534);
    box-shadow: 0 0 0 6px #f3faf6;
    display: grid;
    place-items: center;
  }
  h2 {
    margin: 0;
    font-family: var(--ds-titulo);
    font-size: 20px;
    font-weight: 600;
    color: var(--ds-tinta, #14161f);
  }
  p {
    margin: 0;
    max-width: 520px;
    font-size: 14px;
    line-height: 1.55;
    color: var(--ds-texto, #3a3a40);
  }
  .ir {
    margin-top: 12px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    height: 42px;
    padding: 0 22px;
    border-radius: 10px;
    background: #9a1446;
    color: #fff;
    font-family: var(--ds-titulo);
    font-size: 13.5px;
    font-weight: 600;
    text-decoration: none;
  }
  .ir:hover {
    background: #7a0f37;
    color: #fff;
    text-decoration: none;
  }
  .ir:focus-visible {
    outline: 2px solid #9a1446;
    outline-offset: 2px;
  }
</style>
