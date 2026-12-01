<script lang="ts">
  /**
   * Cabecera de las pantallas de tarea de Preventa (diseño 1.7): migas «PREVENTA / <tarea>» con la tarea en magenta, el
   * asunto del ticket como título (24 px), la pastilla de la fase a la derecha (rosa; «Enviado» en verde tras enviar) y
   * las cuatro tarjetitas: Ticket, Prioridad, Consultora (la propietaria del ticket en HubSpot) y Estado (el real del
   * ticket, con el punto del tono que decide la pantalla).
   *
   * No es `header.cabecera`: `tokens.css` (arnés) oculta esa cabecera cuando la pantalla va dentro de un marco, y en
   * el portal siempre va dentro del marco del panel.
   */
  import { nombreDe, PRIORIDADES, valor, type ContextoPreventa, type DatosDelCaso, type TonoEstado } from './contexto';

  interface Props {
    /** La tarea, en las migas («Validar la solicitud»). */
    pantalla: string;
    /** La fase, en la pastilla («Validación», «Diseño»). */
    etapa: string;
    /** La tarea ya se envió: la pastilla dice «Enviado» en verde. */
    enviado?: boolean;
    hubspot: ContextoPreventa | null;
    caso: DatosDelCaso | null;
    /** El estado que se muestra (ya resuelto por la pantalla: real, refrescado o de respaldo). */
    estado: string;
    /** El punto de la tarjeta ESTADO. */
    tono?: TonoEstado;
  }
  const { pantalla, etapa, enviado = false, hubspot, caso, estado, tono = 'curso' }: Props = $props();

  const ticket = $derived(hubspot?.ticket ?? null);
  const codigoPrioridad = $derived((ticket?.properties.hs_ticket_priority ?? '').toUpperCase());
  const prioridad = $derived(codigoPrioridad ? (PRIORIDADES[codigoPrioridad] ?? codigoPrioridad) : '—');
  /** La consultora es la propietaria del ticket en HubSpot; sin ella, la consultora asignada en Bonita. */
  const consultora = $derived.by(() => {
    const nombre = nombreDe(hubspot?.owner ?? null);
    return nombre !== '—' ? nombre : valor(caso?.consultor);
  });
</script>

<section class="cabecera-caso" aria-labelledby="titulo-caso" data-testid="encabezado-diseno">
  <div class="titular">
    <div class="titulos">
      <nav class="migas" aria-label="Ruta">
        <span>Preventa</span> <span aria-hidden="true">/</span> <span class="tarea" aria-current="page">{pantalla}</span>
      </nav>
      <h1 id="titulo-caso">{ticket ? valor(ticket.properties.subject) : 'Cargando el ticket…'}</h1>
    </div>
    <span class="fase" class:enviado data-testid="fase"><span class="punto" aria-hidden="true"></span>{enviado ? 'Enviado' : etapa}</span>
  </div>
  <ul class="resumen" aria-label="Resumen del ticket">
    <li>
      <span class="rotulo">Ticket</span>
      <span class="dato">#{ticket?.id ?? (caso?.ticketId as string | undefined) ?? '—'}</span>
    </li>
    <li data-prioridad={codigoPrioridad}>
      <span class="rotulo">Prioridad</span>
      <span class="dato con-punto"><span class="punto" aria-hidden="true"></span>{prioridad}</span>
    </li>
    <li>
      <span class="rotulo">Consultora</span>
      <span class="dato">{consultora}</span>
    </li>
    <li data-testid="estado-ticket" data-tono={tono}>
      <span class="rotulo">Estado</span>
      <span class="dato con-punto"><span class="punto" aria-hidden="true"></span>{estado}</span>
    </li>
  </ul>
</section>

<style>
  .cabecera-caso {
    display: flex;
    flex-direction: column;
    gap: 16px;
  }
  .titular {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 12px;
    flex-wrap: wrap;
  }
  /* El título se encoge para que la pastilla siga arriba a la derecha; en lo estrecho, la pastilla baja. */
  .titulos {
    flex: 1 1 240px;
    min-width: 0;
  }
  .migas {
    font-family: var(--ds-titulo);
    font-size: 10.5px;
    font-weight: 600;
    line-height: 1.5;
    letter-spacing: 1.1px;
    text-transform: uppercase;
    color: var(--ds-texto-m);
  }
  .migas .tarea {
    color: var(--ds-primario);
  }
  h1 {
    margin: 4px 0 0;
    font-family: var(--ds-titulo);
    font-weight: 700;
    font-size: 24px;
    line-height: 1.25;
    letter-spacing: -0.01em;
    color: var(--ds-tinta);
    overflow-wrap: anywhere;
  }
  .fase {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    height: 28px;
    padding: 0 12px;
    border-radius: 999px;
    border: 1px solid var(--ds-rosa-borde);
    background: var(--ds-rosa);
    color: var(--ds-primario);
    font-family: var(--ds-titulo);
    font-size: 12px;
    font-weight: 600;
    white-space: nowrap;
  }
  .fase.enviado {
    border-color: var(--ds-verde-borde);
    background: var(--ds-verde-fondo);
    color: var(--ds-verde-texto);
  }
  .fase .punto {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: currentColor;
  }
  .resumen {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(130px, 1fr));
    gap: 10px;
  }
  .resumen li {
    min-width: 0;
    padding: 12px 14px;
    display: flex;
    flex-direction: column;
    background: #fff;
    border: 1px solid var(--ds-borde);
    border-radius: 14px;
  }
  .rotulo {
    font-family: var(--ds-titulo);
    font-size: 10.5px;
    font-weight: 600;
    line-height: 1.5;
    letter-spacing: 1.1px;
    text-transform: uppercase;
    color: var(--ds-texto-m);
  }
  .dato {
    margin-top: 6px;
    font-family: var(--ds-titulo);
    font-size: 14.5px;
    font-weight: 600;
    line-height: 1.35;
    color: var(--ds-tinta);
    overflow-wrap: anywhere;
  }
  .con-punto {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .con-punto .punto {
    flex: none;
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: currentColor;
  }
  /* Prioridad: en rojo si es alta (o urgente); el resto en el gris de texto. */
  [data-prioridad] .dato {
    color: var(--ds-texto);
  }
  [data-prioridad='HIGH'] .dato,
  [data-prioridad='URGENT'] .dato {
    color: var(--ds-rojo);
  }
  [data-prioridad=''] .punto {
    display: none;
  }
  /* Estado: el valor en tinta y el punto del tono. */
  [data-tono='pendiente'] .punto {
    background: var(--ds-primario);
  }
  [data-tono='curso'] .punto {
    background: var(--ds-ambar);
  }
  [data-tono='hecho'] .punto {
    background: var(--ds-verde);
  }
  /* Panel estrecho o móvil: 2 × 2 en vez de 3 + 1. */
  @media (max-width: 600px) {
    .resumen {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }
</style>
