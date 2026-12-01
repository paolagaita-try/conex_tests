<script lang="ts">
  /**
   * Tarjeta centrada para cuando no hay formulario que mostrar (paleta del diseño 1.7): los anillos de la marca, el
   * círculo con el icono, el sobretítulo, el título, el texto y el botón a la lista de tareas. Dos usos:
   *  - `completada`: se reabre una tarea ya enviada (la plataforma ya no la tiene activa);
   *  - `sinTarea`: la pantalla se abrió sin tarea (la dirección general de la aplicación).
   * Justo después de enviar ya no se usa: la pantalla se queda con el aviso verde «Enviado · …» (`AvisoEnviado`).
   */
  import { URL_LISTA_DE_TAREAS } from './contexto';

  interface Props {
    motivo: 'sinTarea' | 'completada';
  }
  const { motivo }: Props = $props();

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
  } as const;
  const t = $derived(TEXTOS[motivo]);
</script>

<div class="cierre">
  <section class="ds-tarjeta tarjeta" data-testid="estado-de-entrada" data-motivo={motivo} aria-labelledby="titulo-entrada">
    <div class="cuerpo">
      <div class="orbita" class:info={motivo === 'sinTarea'} aria-hidden="true">
        <div class="anillo"></div>
        <div class="anillo anillo--punteado"></div>
        <div class="centro">
          {#if motivo === 'sinTarea'}
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9" /><path d="M12 16v-4M12 8h.01" /></svg>
          {:else}
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12 5 5 9-10" /></svg>
          {/if}
        </div>
      </div>
      <div class="textos">
        <span class="sobre">{t.sobre}</span>
        <h1 id="titulo-entrada">{t.titulo}</h1>
        <p>{t.detalle}</p>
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
    /* Centrada en la ventana (la página tiene 20 px de relleno arriba y abajo). */
    min-height: calc(100vh - 40px);
    width: 100%;
    padding: 32px 0;
    display: flex;
    justify-content: center;
    align-items: center;
  }
  .tarjeta {
    width: 100%;
    max-width: 520px;
  }
  .cuerpo {
    padding: 36px 32px 32px;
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
    border-radius: 50%;
    border: 1px solid var(--ds-verde-borde, #bfe3cc);
  }
  .anillo--punteado {
    inset: 10px;
    border: 1px dashed var(--ds-verde-borde, #bfe3cc);
  }
  .centro {
    width: 52px;
    height: 52px;
    border-radius: 50%;
    background: var(--ds-verde-fondo, #e6f5ec);
    color: var(--ds-verde-texto, #166534);
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .info .anillo,
  .info .anillo--punteado {
    border-color: var(--ds-rosa-borde, #ebc3d2);
  }
  .info .centro {
    background: var(--ds-rosa, #f6e1e9);
    color: var(--ds-primario, #9a1446);
  }
  .textos {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .sobre {
    font-family: var(--ds-titulo);
    font-size: 10.5px;
    font-weight: 600;
    letter-spacing: 1.1px;
    text-transform: uppercase;
    color: var(--ds-primario, #9a1446);
  }
  h1 {
    margin: 0;
    font-family: var(--ds-titulo);
    font-weight: 700;
    font-size: 22px;
    line-height: 1.3;
    letter-spacing: -0.01em;
    color: var(--ds-tinta, #14161f);
  }
  p {
    margin: 0;
    font-size: 14px;
    line-height: 1.55;
    color: var(--ds-texto, #3a3a40);
    text-wrap: pretty;
  }
  .acciones {
    display: flex;
    justify-content: center;
    padding-top: 4px;
  }
</style>
