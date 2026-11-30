<script lang="ts">
  /**
   * Pantalla de cierre del diseño definitivo «Tarea completada» (1.6.1): tarjeta centrada con los anillos de la marca
   * («Frecuencia Orbitacional»), el círculo con el icono, el sobretítulo, el título, el texto y el botón navy a la lista
   * de tareas. Tres usos:
   *  - `completada`: se reabre una tarea ya enviada (texto del diseño);
   *  - `enviada`: acuse justo después de enviar, con lo que pasó y el estado nuevo del ticket;
   *  - `sinTarea`: la pantalla se abrió sin tarea (la dirección general de la aplicación).
   */
  import { URL_LISTA_DE_TAREAS } from './contexto';

  interface Props {
    motivo: 'sinTarea' | 'completada' | 'enviada';
    /** Solo con `enviada`: título («Validación enviada») y detalle (lo que pasa ahora). */
    titulo?: string;
    detalle?: string;
    /** Solo con `enviada`: el estado en que queda el ticket. */
    estado?: string | null;
  }
  const { motivo, titulo = '', detalle = '', estado = null }: Props = $props();

  const TEXTOS = {
    sinTarea: {
      sobre: 'Sin tarea abierta',
      titulo: 'Abre la tarea desde el correo o desde tu lista de tareas',
      detalle:
        'Esta pantalla se abrió sin una tarea. Usa el botón «Abrir la tarea en Bonita» del correo que te llegó, o entra a tu lista de tareas pendientes y elige la que quieres trabajar.',
    },
    completada: {
      sobre: 'Tarea completada',
      titulo: 'Esta tarea ya se completó',
      detalle:
        'Lo que enviaste quedó registrado en el caso y en HubSpot. No hace falta hacer nada más aquí: si tienes otra tarea pendiente, la encuentras en tu lista de tareas o en el correo del aviso.',
    },
    enviada: { sobre: 'Tarea completada', titulo: '', detalle: '' },
  } as const;
  const t = $derived(TEXTOS[motivo]);
</script>

<div class="cierre">
  <section class="ds-tarjeta ds-tarjeta--recorte tarjeta" data-testid="estado-de-entrada" data-motivo={motivo} aria-labelledby="titulo-entrada">
    <div class="cuerpo">
      <div class="orbita" class:info={motivo === 'sinTarea'} aria-hidden="true">
        <div class="anillo"></div>
        <div class="anillo anillo--punteado"></div>
        <div class="centro">
          {#if motivo === 'sinTarea'}
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9" /><path d="M12 11v5" /><path d="M12 7.5h.01" /></svg>
          {:else}
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5" /></svg>
          {/if}
        </div>
      </div>
      <div class="textos">
        <span class="sobre">{t.sobre}</span>
        <h1 id="titulo-entrada">{motivo === 'enviada' ? titulo : t.titulo}</h1>
        <p>{motivo === 'enviada' ? detalle : t.detalle}</p>
        {#if motivo === 'enviada' && estado}
          <p class="estado">Estado del ticket: <strong data-testid="estado-ticket">{estado}</strong></p>
        {/if}
      </div>
      <div class="acciones">
        <a class="ds-boton" href={URL_LISTA_DE_TAREAS} target="_top">Ir a mi lista de tareas</a>
      </div>
    </div>
  </section>
</div>

<style>
  .cierre {
    flex: 1;
    /* Centrada en la ventana, como el diseño (la página tiene 28 + 64 px de relleno vertical). */
    min-height: calc(100vh - 92px);
    width: 100%;
    box-sizing: border-box;
    padding: 48px 24px;
    display: flex;
    justify-content: center;
    align-items: center;
  }
  .tarjeta {
    width: 100%;
    max-width: 520px;
  }
  .cuerpo {
    padding: 40px 40px 36px;
    display: flex;
    flex-direction: column;
    align-items: center;
    text-align: center;
    gap: 18px;
  }
  .orbita {
    position: relative;
    width: 88px;
    height: 88px;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .anillo {
    position: absolute;
    inset: 0;
    border-radius: 999px;
    border: 1px solid var(--ds-teal-borde, #b9e4e1);
  }
  .anillo--punteado {
    inset: 10px;
    border: 1px dashed #80d6d1;
  }
  .centro {
    width: 52px;
    height: 52px;
    border-radius: 999px;
    background: var(--ds-teal-texto, #007f7a);
    color: #fff;
    display: flex;
    align-items: center;
    justify-content: center;
    box-shadow: 0 6px 18px rgba(0, 161, 154, 0.35);
  }
  .info .centro {
    background: var(--ds-navy, #1d2751);
    box-shadow: 0 6px 18px rgba(29, 39, 81, 0.3);
  }
  .textos {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .sobre {
    font-family: var(--ds-titulo);
    font-size: 11px;
    font-weight: 600;
    letter-spacing: 1.2px;
    text-transform: uppercase;
    color: var(--ds-teal-texto, #007f7a);
  }
  h1 {
    margin: 0;
    font-family: var(--ds-titulo);
    font-weight: 700;
    font-size: 24px;
    line-height: 1.25;
    color: var(--ds-navy, #1d2751);
    letter-spacing: -0.01em;
  }
  p {
    margin: 0;
    font-size: 15px;
    line-height: 1.6;
    color: var(--ds-texto-m, #4a5568);
    text-wrap: pretty;
  }
  .estado strong {
    font-family: var(--ds-titulo);
    font-weight: 600;
    color: var(--ds-navy, #1d2751);
  }
  .acciones {
    display: flex;
    justify-content: center;
    padding-top: 6px;
  }
</style>
