<script lang="ts">
  /**
   * Cabecera de las pantallas de Preventa en el diseño definitivo (1.6.1): migas «Preventa / <pantalla>», el asunto del
   * ticket como título, la píldora de la etapa y las cuatro tarjetas (ticket, prioridad, consultora, estado).
   *
   * No es `header.cabecera`: `tokens.css` (arnés) oculta esa cabecera cuando la pantalla va dentro de un marco, y en
   * la aplicación siempre va dentro del marco del layout.
   */
  import { PRIORIDADES, valor, type ContextoPreventa, type DatosDelCaso } from './contexto';

  interface Props {
    /** La pantalla, en las migas («Validar la solicitud»). */
    pantalla: string;
    /** La etapa, en la píldora («Validación»). */
    etapa: string;
    hubspot: ContextoPreventa | null;
    caso: DatosDelCaso | null;
    /** El estado que se muestra (ya resuelto por la pantalla: real, refrescado o de respaldo). */
    estado: string;
  }
  const { pantalla, etapa, hubspot, caso, estado }: Props = $props();

  const ticket = $derived(hubspot?.ticket ?? null);
  const codigoPrioridad = $derived((ticket?.properties.hs_ticket_priority ?? '').toUpperCase());
  const prioridad = $derived(codigoPrioridad ? (PRIORIDADES[codigoPrioridad] ?? codigoPrioridad) : '—');

  /** Tono del estado como en el diseño: en curso en ámbar, avanzado en verde, cerrado en rojo. */
  function tonoDe(e: string): 'ambar' | 'verde' | 'rojo' | 'neutro' {
    const t = e.toLowerCase();
    if (t.includes('cerrad') || t.includes('closed') || t.includes('no viable')) return 'rojo';
    if (t.includes('validada') || t.includes('diseño') || t.includes('entregado') || t.includes('asignado')) return 'verde';
    if (t.includes('validación') || t.includes('espera')) return 'ambar';
    return 'neutro';
  }
</script>

<section class="cabecera-caso" aria-labelledby="titulo-caso" data-testid="encabezado-diseno">
  <nav class="migas" aria-label="Ruta">
    <span>Preventa</span><span class="barra" aria-hidden="true">/</span><span aria-current="page">{pantalla}</span>
  </nav>
  <div class="titular">
    <h1 id="titulo-caso">{ticket ? valor(ticket.properties.subject) : 'Cargando el ticket…'}</h1>
    <span class="etapa"><span class="punto" aria-hidden="true"></span>{etapa}</span>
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
      <span class="dato">{valor(caso?.consultor)}</span>
    </li>
    <li data-testid="estado-ticket" data-tono={tonoDe(estado)}>
      <span class="rotulo">Estado</span>
      <span class="dato con-punto"><span class="punto" aria-hidden="true"></span>{estado}</span>
    </li>
  </ul>
</section>

<style>
  .cabecera-caso {
    display: flex;
    flex-direction: column;
    gap: 14px;
  }
  .migas {
    display: flex;
    align-items: center;
    gap: 8px;
    font-family: var(--ds-titulo);
    font-size: 11px;
    font-weight: 600;
    letter-spacing: 1.2px;
    text-transform: uppercase;
    color: var(--ds-texto-m);
  }
  .migas .barra {
    color: var(--ds-texto-s);
  }
  .migas [aria-current] {
    color: var(--ds-teal-texto);
  }
  .titular {
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: 16px;
    flex-wrap: wrap;
  }
  h1 {
    margin: 0;
    font-family: var(--ds-titulo);
    font-weight: 700;
    font-size: 30px;
    line-height: 1.15;
    color: var(--ds-navy);
    letter-spacing: -0.01em;
  }
  .etapa {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    padding: 6px 14px;
    border-radius: 999px;
    background: var(--ds-teal-suave);
    border: 1px solid var(--ds-teal-borde);
    font-family: var(--ds-titulo);
    font-size: 12px;
    font-weight: 600;
    line-height: 1.6;
    color: var(--ds-navy);
    white-space: nowrap;
  }
  .etapa .punto {
    width: 7px;
    height: 7px;
    border-radius: 999px;
    background: var(--ds-teal);
  }
  .resumen {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(170px, 1fr));
    gap: 12px;
  }
  .resumen li {
    padding: 14px 18px;
    display: flex;
    flex-direction: column;
    gap: 4px;
    background: #fff;
    border: 1px solid var(--ds-borde);
    border-radius: 6px;
    box-shadow: var(--ds-sombra-chica);
  }
  .rotulo {
    font-family: var(--ds-titulo);
    font-size: 10.5px;
    font-weight: 600;
    letter-spacing: 1px;
    text-transform: uppercase;
    line-height: 1.6;
    color: var(--ds-texto-m);
  }
  .dato {
    font-family: var(--ds-titulo);
    font-size: 15px;
    font-weight: 600;
    line-height: 1.6;
    color: var(--ds-navy);
    overflow-wrap: anywhere;
  }
  .con-punto {
    display: flex;
    align-items: center;
    gap: 7px;
  }
  .con-punto .punto {
    flex: none;
    width: 8px;
    height: 8px;
    border-radius: 999px;
    background: var(--ds-texto-s);
  }
  [data-prioridad='URGENT'] .dato,
  [data-prioridad='HIGH'] .dato {
    color: var(--ds-rojo-texto);
  }
  [data-prioridad='URGENT'] .punto,
  [data-prioridad='HIGH'] .punto {
    background: var(--ds-rojo);
  }
  [data-prioridad='MEDIUM'] .dato {
    color: var(--ds-ambar-texto);
  }
  [data-prioridad='MEDIUM'] .punto {
    background: var(--ds-ambar);
  }
  [data-prioridad='LOW'] .dato {
    color: var(--ds-texto-m);
  }
  [data-prioridad=''] .punto {
    display: none;
  }
  [data-tono='ambar'] .dato {
    color: var(--ds-ambar-texto);
  }
  [data-tono='ambar'] .punto {
    background: var(--ds-ambar);
  }
  [data-tono='verde'] .dato {
    color: var(--ds-verde-texto);
  }
  [data-tono='verde'] .punto {
    background: var(--ds-verde);
  }
  [data-tono='rojo'] .dato {
    color: var(--ds-rojo-texto);
  }
  [data-tono='rojo'] .punto {
    background: var(--ds-rojo);
  }
  [data-tono='neutro'] .punto {
    background: var(--ds-teal);
  }
</style>
