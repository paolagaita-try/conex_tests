<script lang="ts">
  /**
   * «Información del caso» (diseño 1.7), en frm10 y frm20: tarjeta con «Solo lectura» y candado, y un acordeón de
   * secciones (Ticket y Negocio abiertas; Empresa, Contactos y Propietario del ticket cerradas), cada una con su icono en
   * un cuadro rosa y una rejilla de 3 columnas de etiqueta y valor (2 o 1 en pantallas estrechas). El Negocio abre con
   * la franja vino del nombre y el monto. Los enlaces se acortan y abren en otra pestaña («↗»). Todo de SOLO LECTURA y
   * con los datos reales que trae `preventa/contexto`: etiquetas y valores legibles de HubSpot.
   *
   * Las secciones son `<details>`: el navegador da el plegado, el teclado y el estado abierto/cerrado accesibles.
   */
  import {
    enlaceCorto,
    esUrl,
    etiquetaPara,
    nombreDe,
    ticketParaMostrar,
    valor,
    valorPara,
    type ContextoPreventa,
    type ObjetoHubspot,
  } from './contexto';

  interface Props {
    hubspot: ContextoPreventa | null;
    fallo?: string | null;
    /** El estado que ya muestra la pantalla (p. ej. tras `enValidacion`): la «Etapa del ticket» dice lo mismo. */
    estadoTicket?: string | null;
  }
  const { hubspot, fallo = null, estadoTicket = null }: Props = $props();

  /** Lo que se dice en una sección sin datos (texto del diseño). */
  const VACIO = 'Sin registros asociados en HubSpot.';

  /** Trazos de los iconos de cada sección (los del diseño). */
  const ICONOS = {
    ticket: 'M3 8a2 2 0 0 0 0 8v2a1 1 0 0 0 1 1h16a1 1 0 0 0 1-1v-2a2 2 0 0 0 0-8V6a1 1 0 0 0-1-1H4a1 1 0 0 0-1 1z',
    negocio:
      'M16 20V4a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16M4 6h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2z',
    empresa: 'M3 21h18M5 21V7l7-4 7 4v14M9 9h1M14 9h1M9 13h1M14 13h1M9 17h1M14 17h1',
    contactos:
      'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8',
    comercial: 'M12 12a5 5 0 1 0 0-10 5 5 0 0 0 0 10M20 21a8 8 0 0 0-16 0',
  } as const;

  type Fila = { clave: string; etiqueta: string; texto: string; url: string | null };
  function filas(o: ObjetoHubspot | null, ocultar: string[] = []): Fila[] {
    if (!o) return [];
    return Object.entries(o.properties)
      .filter(([k, v]) => !ocultar.includes(k) && v !== null && v !== '')
      .map(([k, v]) => {
        const url = esUrl(v) ? (v as string) : null;
        return { clave: k, etiqueta: etiquetaPara(o, k), texto: url ? enlaceCorto(url) : valorPara(o, k, v), url };
      });
  }
  /** Las filas de un contacto: nombre, cargo, correo (enlace `mailto:`) y teléfono, sin las vacías. */
  function filasContacto(c: ObjetoHubspot): Fila[] {
    const q = c.properties;
    const lista: Fila[] = [
      { clave: 'nombre', etiqueta: 'Nombre', texto: nombreDe({ firstName: q.firstname, lastName: q.lastname }), url: null },
    ];
    if (q.jobtitle) lista.push({ clave: 'jobtitle', etiqueta: 'Cargo', texto: q.jobtitle, url: null });
    if (q.email) lista.push({ clave: 'email', etiqueta: 'Correo', texto: q.email, url: `mailto:${q.email}` });
    if (q.phone) lista.push({ clave: 'phone', etiqueta: 'Teléfono', texto: q.phone, url: null });
    return lista;
  }
  function monto(o: ObjetoHubspot | null): string {
    const a = o?.properties.amount;
    if (!a) return '—';
    const n = Number(a);
    const moneda = o?.properties.deal_currency_code ?? 'COP';
    try {
      return Number.isNaN(n)
        ? a
        : n.toLocaleString('es-CO', { style: 'currency', currency: moneda, maximumFractionDigits: 0 }).replace(/\s/g, ' ');
    } catch {
      return a;
    }
  }
</script>

{#snippet rejilla(lista: Fila[])}
  <dl class="rejilla">
    {#each lista as f (f.clave)}
      <div>
        <dt>{f.etiqueta}</dt>
        {#if f.url?.startsWith('mailto:')}
          <dd><a class="enlace" href={f.url}><span class="corto">{f.texto}</span></a></dd>
        {:else if f.url}
          <dd>
            <a class="enlace" href={f.url} target="_blank" rel="noopener noreferrer" title={f.url}
              ><span class="corto">{f.texto}</span><span class="flecha" aria-hidden="true">↗</span><span class="tc-sr"
                >(se abre en otra pestaña)</span
              ></a
            >
          </dd>
        {:else}
          <dd>{f.texto}</dd>
        {/if}
      </div>
    {/each}
  </dl>
{/snippet}

{#snippet cabeza(icono: keyof typeof ICONOS, titulo: string, cuenta: number = 0)}
  <summary>
    <span class="icono" aria-hidden="true"
      ><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"
        ><path d={ICONOS[icono]} /></svg
      ></span
    ><span class="nombre">{titulo}{#if cuenta > 0}&nbsp;<span class="cuenta">{cuenta}</span>{/if}</span><svg
      class="chevron"
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg
    >
  </summary>
{/snippet}

<section class="ds-tarjeta informacion" aria-labelledby="titulo-informacion" aria-busy={!hubspot && !fallo}>
  <div class="cabeza">
    <h2 id="titulo-informacion">Información del caso</h2>
    <span class="lectura"
      ><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"
        ><rect x="4" y="11" width="16" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></svg
      >Solo lectura</span
    >
  </div>
  {#if fallo}
    <p class="ds-aviso ds-aviso--error aviso" role="alert"><strong>No se pudo cargar la información de HubSpot</strong>{fallo}</p>
  {:else if !hubspot}
    <div class="esqueleto" aria-label="Cargando la información del caso"><span></span><span></span><span></span></div>
  {:else}
    <details open data-panel="ticket">
      {@render cabeza('ticket', 'Ticket')}
      <div class="contenido">
        {#if hubspot.ticket.properties.content}<p class="descripcion">{hubspot.ticket.properties.content}</p>{/if}
        {@render rejilla(filas(ticketParaMostrar(hubspot.ticket, estadoTicket), ['subject', 'content']))}
      </div>
    </details>
    <details open data-panel="negocio">
      {@render cabeza('negocio', 'Negocio')}
      <div class="contenido">
        {#if hubspot.deal}
          <div class="banda">
            <span>{valor(hubspot.deal.properties.dealname)}</span><strong>{monto(hubspot.deal)}</strong>
          </div>
          {@render rejilla(filas(hubspot.deal, ['dealname', 'amount', 'deal_currency_code']))}
        {:else}<p class="vacio">{VACIO}</p>{/if}
      </div>
    </details>
    <details data-panel="empresa">
      {@render cabeza('empresa', 'Empresa')}
      <div class="contenido">
        {#if hubspot.company && filas(hubspot.company).length > 0}{@render rejilla(filas(hubspot.company))}{:else}<p class="vacio">{VACIO}</p>{/if}
      </div>
    </details>
    <details data-panel="contactos">
      {@render cabeza('contactos', 'Contactos', hubspot.contacts.length)}
      <div class="contenido">
        {#each hubspot.contacts as c (c.id)}
          <div class="contacto">{@render rejilla(filasContacto(c))}</div>
        {:else}
          <p class="vacio">{VACIO}</p>
        {/each}
      </div>
    </details>
    <details data-panel="comercial">
      {@render cabeza('comercial', 'Propietario del ticket')}
      <div class="contenido">
        {#if hubspot.owner}
          {@render rejilla([
            { clave: 'nombre', etiqueta: 'Nombre', texto: nombreDe(hubspot.owner), url: null },
            { clave: 'correo', etiqueta: 'Correo', texto: valor(hubspot.owner.email), url: null },
          ])}
        {:else}<p class="vacio">{VACIO}</p>{/if}
      </div>
    </details>
  {/if}
</section>

<style>
  .cabeza {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 14px 18px;
    border-bottom: 1px solid var(--ds-borde);
  }
  h2 {
    margin: 0;
    font-family: var(--ds-titulo);
    font-size: 15px;
    font-weight: 600;
    line-height: 1.4;
    color: var(--ds-tinta);
  }
  .lectura {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    font-size: 12.5px;
    color: var(--ds-texto-m);
    white-space: nowrap;
  }
  .aviso {
    margin: 16px 18px;
  }
  details {
    border-bottom: 1px solid var(--ds-borde);
  }
  details:last-child {
    border-bottom: 0;
  }
  summary {
    list-style: none;
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 12px 18px;
    background: #fff;
    cursor: pointer;
    text-align: left;
    transition: background 0.15s var(--ds-ease);
  }
  details[open] > summary {
    background: var(--ds-fondo);
  }
  summary::-webkit-details-marker {
    display: none;
  }
  summary:hover,
  details[open] > summary:hover {
    background: var(--ds-rosa-suave);
  }
  summary:focus-visible {
    outline: 2px solid var(--ds-primario);
    outline-offset: -2px;
  }
  .icono {
    flex: none;
    width: 28px;
    height: 28px;
    border-radius: 8px;
    background: var(--ds-rosa);
    color: var(--ds-primario);
    display: grid;
    place-items: center;
  }
  .nombre {
    flex: 1;
    min-width: 0;
    font-family: var(--ds-titulo);
    font-size: 14px;
    font-weight: 600;
    line-height: 1.4;
    color: var(--ds-tinta);
  }
  .cuenta {
    display: inline-block;
    min-width: 20px;
    padding: 0 6px;
    border-radius: 999px;
    background: var(--ds-rosa);
    color: var(--ds-primario);
    font-size: 11px;
    line-height: 18px;
    text-align: center;
  }
  .chevron {
    flex: none;
    color: var(--ds-texto-m);
    transition: transform 0.2s var(--ds-ease);
  }
  details[open] > summary .chevron {
    transform: rotate(180deg);
  }
  .contenido {
    padding: 4px 18px 18px;
    display: flex;
    flex-direction: column;
    gap: 14px;
  }
  .descripcion {
    margin: 0;
    font-size: 14px;
    line-height: 1.55;
    color: var(--ds-texto);
    overflow-wrap: anywhere;
  }
  .rejilla {
    margin: 0;
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 16px 24px;
  }
  .rejilla > div {
    min-width: 0;
  }
  dt {
    margin-bottom: 3px;
    font-size: 12px;
    font-weight: 400;
    line-height: 1.4;
    color: var(--ds-texto-m);
  }
  dd {
    margin: 0;
    font-size: 14px;
    line-height: 1.45;
    color: var(--ds-tinta);
    overflow-wrap: anywhere;
  }
  .enlace {
    display: flex;
    align-items: baseline;
    gap: 4px;
    max-width: 100%;
    font-size: 14px;
  }
  .corto {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .flecha {
    flex: none;
  }
  .banda {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    flex-wrap: wrap;
    padding: 12px 16px;
    border-radius: 12px;
    background: var(--ds-vino);
    color: #fff;
  }
  .banda span {
    font-size: 14px;
    line-height: 1.4;
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .banda strong {
    font-family: var(--ds-titulo);
    font-size: 17px;
    font-weight: 700;
    color: var(--ds-rosa-claro);
    white-space: nowrap;
  }
  .vacio {
    margin: 0;
    font-size: 13.5px;
    color: var(--ds-texto-m);
  }
  .contacto + .contacto {
    padding-top: 14px;
    border-top: 1px solid var(--ds-borde);
  }
  .esqueleto {
    display: grid;
    gap: 10px;
    padding: 16px 18px;
  }
  .esqueleto span {
    height: 14px;
    border-radius: 6px;
    background: linear-gradient(90deg, #efeff3, #f7f7f9, #efeff3);
  }
  /* Panel estrecho o móvil: la rejilla baja a 2 columnas y, en lo más estrecho, a 1. */
  /* Cuatro columnas en la columna de 1040 px (diseño de la usuaria, 2026-12-01); tres en el panel del portal. */
  @media (max-width: 860px) {
    .rejilla {
      grid-template-columns: repeat(3, minmax(0, 1fr));
    }
  }

  @media (max-width: 600px) {
    .rejilla {
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 14px 18px;
    }
  }
  @media (max-width: 360px) {
    .rejilla {
      grid-template-columns: minmax(0, 1fr);
    }
  }
</style>
