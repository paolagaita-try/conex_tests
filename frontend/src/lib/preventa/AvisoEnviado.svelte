<script lang="ts">
  /**
   * Aviso verde «Enviado · <resultado>» de la tarjeta del formulario (diseño 1.7): se queda en pantalla tras enviar,
   * con lo que pasó y, para quien abrió la tarea desde el correo, el enlace a su lista de tareas.
   */
  import { URL_LISTA_DE_TAREAS } from './contexto';

  interface Props {
    /** «Enviado · Viable». */
    titulo: string;
    /** Lo que pasa ahora con el caso y el ticket. */
    detalle: string;
  }
  const { titulo, detalle }: Props = $props();
</script>

<div class="enviado" data-testid="aviso-enviado">
  <span class="icono" aria-hidden="true"
    ><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"
      ><path d="m5 12 5 5 9-10" /></svg
    ></span
  >
  <div class="texto">
    <h3>{titulo}</h3>
    <p>{detalle}</p>
    <a href={URL_LISTA_DE_TAREAS} target="_top">Ir a mi lista de tareas</a>
  </div>
</div>

<style>
  .enviado {
    display: flex;
    align-items: flex-start;
    gap: 12px;
    padding: 16px;
    border-radius: 14px;
    background: var(--ds-verde-fondo, #e6f5ec);
    border: 1px solid var(--ds-verde-borde, #bfe3cc);
  }
  .icono {
    flex: none;
    width: 32px;
    height: 32px;
    border-radius: 50%;
    background: #fff;
    color: var(--ds-verde-texto, #166534);
    display: grid;
    place-items: center;
  }
  .texto {
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  h3 {
    margin: 0;
    font-family: var(--ds-titulo);
    font-size: 14px;
    font-weight: 600;
    line-height: 1.45;
    color: var(--ds-tinta, #14161f);
  }
  p {
    margin: 0;
    font-size: 13px;
    line-height: 1.5;
    color: var(--ds-texto, #3a3a40);
  }
  a {
    margin-top: 4px;
    align-self: flex-start;
    font-family: var(--ds-titulo);
    font-size: 12.5px;
    font-weight: 600;
    color: var(--ds-verde-texto, #166534);
    text-decoration: underline;
  }
  a:hover {
    color: var(--ds-tinta, #14161f);
  }
</style>
