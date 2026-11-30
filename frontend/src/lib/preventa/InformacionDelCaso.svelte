<script lang="ts">
  /**
   * «Información del caso» del diseño definitivo (1.6.1), en frm10 y frm20: secciones plegables con icono (Ticket y
   * Negocio abiertas, como el diseño), rejilla de etiquetas y valores, enlaces cortos que abren en otra pestaña y, en el
   * Negocio, la banda navy con el nombre y el monto. Todo de SOLO LECTURA.
   *
   * El diseño solo muestra Ticket y Negocio; Empresa, Contactos y Comercial (que también trae `preventa/contexto`) van
   * debajo con el mismo estilo, cerradas, para no perder información del CRM.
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
        {#if f.url}
          <dd>
            <a href={f.url} target="_blank" rel="noopener noreferrer" title={f.url}>
              <span class="corto">{f.texto}</span><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M15 3h6v6" /><path d="M10 14 21 3" /><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" /></svg>
              <span class="tc-sr">(se abre en otra pestaña)</span>
            </a>
          </dd>
        {:else}
          <dd class="texto">{f.texto}</dd>
        {/if}
      </div>
    {/each}
  </dl>
{/snippet}

{#snippet chevron()}
  <svg class="chevron" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#4A5568" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
{/snippet}

<section class="ds-tarjeta ds-tarjeta--recorte informacion" aria-labelledby="titulo-informacion" aria-busy={!hubspot && !fallo}>
  <div class="ds-tarjeta__cabeza">
    <h2 id="titulo-informacion">Información del caso</h2>
    <span class="lectura"
      ><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="3" y="11" width="18" height="11" rx="2" /><path d="M7 11V7a5 5 0 0 1 10 0v4" /></svg>Solo lectura</span
    >
  </div>
  {#if fallo}
    <p class="ds-aviso ds-aviso--error aviso" role="alert"><strong>No se pudo cargar la información de HubSpot</strong>{fallo}</p>
  {:else if !hubspot}
    <div class="esqueleto" aria-label="Cargando la información del caso"><span></span><span></span><span></span></div>
  {:else}
    <details open data-panel="ticket">
      <summary>
        <span class="icono" aria-hidden="true"
          ><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z" /></svg></span
        ><span class="nombre">Ticket</span>{@render chevron()}
      </summary>
      <div class="contenido">
        {#if hubspot.ticket.properties.content}<p class="descripcion">{hubspot.ticket.properties.content}</p>{/if}
        {@render rejilla(filas(ticketParaMostrar(hubspot.ticket, estadoTicket), ['subject', 'content']))}
      </div>
    </details>
    <details open data-panel="negocio">
      <summary>
        <span class="icono" aria-hidden="true"
          ><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="7" width="20" height="14" rx="2" /><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16" /></svg></span
        ><span class="nombre">Negocio</span>{@render chevron()}
      </summary>
      <div class="contenido negocio">
        {#if hubspot.deal}
          <div class="banda">
            <span>{valor(hubspot.deal.properties.dealname)}</span><strong>{monto(hubspot.deal)}</strong>
          </div>
          {@render rejilla(filas(hubspot.deal, ['dealname', 'amount', 'deal_currency_code']))}
        {:else}<p class="vacio">El ticket no tiene un negocio asociado.</p>{/if}
      </div>
    </details>
    <details data-panel="empresa">
      <summary>
        <span class="icono" aria-hidden="true"
          ><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 22V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v18Z" /><path d="M6 12H4a2 2 0 0 0-2 2v8h4" /><path d="M18 9h2a2 2 0 0 1 2 2v11h-4" /><path d="M10 6h4M10 10h4M10 14h4M10 18h4" /></svg></span
        ><span class="nombre">Empresa</span>{@render chevron()}
      </summary>
      <div class="contenido">
        {#if hubspot.company}{@render rejilla(filas(hubspot.company))}{:else}<p class="vacio">Sin empresa asociada en HubSpot.</p>{/if}
      </div>
    </details>
    <details data-panel="contactos">
      <summary>
        <span class="icono" aria-hidden="true"
          ><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" /></svg></span
        ><span class="nombre">Contactos{#if hubspot.contacts.length > 0}&nbsp;<span class="cuenta">{hubspot.contacts.length}</span>{/if}</span>{@render chevron()}
      </summary>
      <div class="contenido">
        {#if hubspot.contacts.length === 0}<p class="vacio">Sin contactos asociados en HubSpot.</p>{/if}
        {#each hubspot.contacts as c (c.id)}
          {@const q = c.properties}
          <p class="contacto">
            <strong>{nombreDe({ firstName: q.firstname, lastName: q.lastname })}</strong>
            <span>{valor(q.jobtitle)}</span>
            {#if q.email}<a href={`mailto:${q.email}`}>{q.email}</a>{/if}
            {#if q.phone}<span>{q.phone}</span>{/if}
          </p>
        {/each}
      </div>
    </details>
    <details data-panel="comercial">
      <summary>
        <span class="icono" aria-hidden="true"
          ><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" /><circle cx="12" cy="7" r="4" /></svg></span
        ><span class="nombre">Propietario del ticket</span>{@render chevron()}
      </summary>
      <div class="contenido">
        {#if hubspot.owner}
          <dl class="rejilla">
            <div><dt>Nombre</dt><dd class="texto">{nombreDe(hubspot.owner)}</dd></div>
            <div><dt>Correo</dt><dd class="texto">{valor(hubspot.owner.email)}</dd></div>
          </dl>
        {:else}<p class="vacio">Sin propietario en HubSpot.</p>{/if}
      </div>
    </details>
  {/if}
</section>

<style>
  .lectura {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    font-family: var(--ds-titulo);
    font-size: 11px;
    font-weight: 500;
    color: var(--ds-texto-m);
  }
  .aviso {
    margin: 16px 20px;
  }
  details {
    border-bottom: 1px solid var(--ds-borde);
  }
  details:last-child {
    border-bottom: 0;
  }
  summary {
    list-style: none;
    width: 100%;
    box-sizing: border-box;
    background: var(--ds-gris);
    padding: 12px 20px;
    display: flex;
    align-items: center;
    gap: 10px;
    cursor: pointer;
    text-align: left;
  }
  details[open] > summary {
    border-bottom: 1px solid var(--ds-borde);
  }
  summary::-webkit-details-marker {
    display: none;
  }
  summary:hover {
    background: #f3f4f6;
  }
  summary:focus-visible {
    outline: 3px solid var(--ds-teal);
    outline-offset: -3px;
  }
  .icono {
    width: 26px;
    height: 26px;
    border-radius: 4px;
    background: var(--ds-teal-suave);
    color: var(--ds-teal-texto);
    display: flex;
    align-items: center;
    justify-content: center;
    flex: none;
  }
  .nombre {
    flex: 1;
    font-family: var(--ds-titulo);
    font-size: 13.5px;
    font-weight: 600;
    color: var(--ds-navy);
  }
  .chevron {
    flex: none;
    transition: transform 0.2s var(--ds-ease);
  }
  details[open] > summary .chevron {
    transform: rotate(180deg);
  }
  .cuenta {
    font-size: 11px;
    font-weight: 600;
    color: var(--ds-teal-texto);
    background: var(--ds-teal-suave);
    border-radius: 999px;
    padding: 1px 7px;
    margin-left: 4px;
  }
  .contenido {
    padding: 16px 20px;
  }
  .negocio {
    display: flex;
    flex-direction: column;
    gap: 16px;
  }
  .descripcion {
    margin: 0 0 14px;
    font-size: 14px;
    color: var(--ds-texto);
  }
  .rejilla {
    margin: 0;
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
    gap: 14px 20px;
  }
  .rejilla > div {
    display: flex;
    flex-direction: column;
    gap: 3px;
    min-width: 0;
  }
  dt {
    font-family: var(--ds-titulo);
    font-size: 11.5px;
    font-weight: 500;
    line-height: 1.6;
    color: var(--ds-texto-m);
  }
  dd {
    margin: 0;
    min-width: 0;
  }
  .texto {
    font-size: 14px;
    line-height: 1.6;
    color: var(--ds-navy);
    overflow-wrap: anywhere;
  }
  dd a {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    max-width: 100%;
    font-size: 13.5px;
    font-weight: 500;
    line-height: 1.6;
  }
  .corto {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  dd a svg {
    flex: none;
  }
  .banda {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 12px 14px;
    border-radius: 4px;
    background: var(--ds-navy);
    color: #fff;
  }
  .banda span {
    font-size: 14px;
    line-height: 1.35;
  }
  .banda strong {
    font-family: var(--ds-titulo);
    font-size: 16px;
    font-weight: 700;
    color: #80fff4;
    white-space: nowrap;
  }
  .vacio {
    margin: 0;
    font-size: 14px;
    color: var(--ds-texto-m);
  }
  .contacto {
    display: grid;
    gap: 2px;
    margin: 0 0 12px;
    font-size: 14px;
  }
  .contacto strong {
    font-family: var(--ds-titulo);
    font-weight: 600;
    color: var(--ds-navy);
  }
  .esqueleto {
    display: grid;
    gap: 10px;
    padding: 16px 20px;
  }
  .esqueleto span {
    height: 14px;
    border-radius: 4px;
    background: linear-gradient(90deg, #eef0f4, #f7f8fa, #eef0f4);
  }
</style>
