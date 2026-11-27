<script lang="ts">
  /**
   * «Información del caso» del rediseño de `frm20DisenarPropuesta` (1.5.1): secciones plegables con icono, rejilla
   * etiqueta/valor de dos columnas, enlaces cortos con icono de enlace externo y, en el Negocio, la banda marino con el
   * nombre y el monto. Todo de SOLO LECTURA: la consultora no edita HubSpot aquí.
   */
  import {
    enlaceCorto,
    esUrl,
    etiquetaDe,
    nombreDe,
    ticketParaMostrar,
    valor,
    valorDe,
    type ContextoPreventa,
    type ObjetoHubspot,
  } from './contexto';

  interface Props {
    hubspot: ContextoPreventa | null;
    fallo?: string | null;
  }
  const { hubspot, fallo = null }: Props = $props();

  type Fila = { clave: string; etiqueta: string; texto: string; url: string | null };
  function filas(o: ObjetoHubspot | null, ocultar: string[] = []): Fila[] {
    if (!o) return [];
    return Object.entries(o.properties)
      .filter(([k, v]) => !ocultar.includes(k) && v !== null && v !== '')
      .map(([k, v]) => {
        const url = esUrl(v) ? (v as string) : null;
        return { clave: k, etiqueta: etiquetaDe(k), texto: url ? enlaceCorto(url) : valorDe(k, v), url };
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
        <dd>
          {#if f.url}
            <a href={f.url} target="_blank" rel="noopener noreferrer" title={f.url}>
              {f.texto}<svg class="externo" viewBox="0 0 16 16" aria-hidden="true"><path d="M9 2h5v5M14 2 7 9M12 9v4a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h4" /></svg>
              <span class="tc-sr">(se abre en otra pestaña)</span>
            </a>
          {:else}{f.texto}{/if}
        </dd>
      </div>
    {/each}
  </dl>
{/snippet}

<section class="tarjeta" aria-labelledby="titulo-informacion" aria-busy={!hubspot && !fallo}>
  <header class="cabeza">
    <h2 id="titulo-informacion">Información del caso</h2>
    <span class="lectura"
      ><svg viewBox="0 0 16 16" aria-hidden="true"><rect x="3" y="7" width="10" height="7" rx="1.5" /><path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" /></svg>Solo
      lectura</span
    >
  </header>
  {#if fallo}
    <p class="tc-aviso tc-aviso--error aviso" role="alert"><strong>No se pudo cargar la información de HubSpot</strong>{fallo}</p>
  {:else if !hubspot}
    <div class="esqueleto" aria-label="Cargando la información del caso"><span></span><span></span><span></span></div>
  {:else}
    <details open data-panel="ticket">
      <summary>
        <span class="icono" aria-hidden="true"
          ><svg viewBox="0 0 16 16"><path d="M2 5V3.5h12V5a1.5 1.5 0 0 0 0 3v0a1.5 1.5 0 0 0 0 3v1.5H2V11a1.5 1.5 0 0 0 0-3 1.5 1.5 0 0 0 0-3Z" /></svg></span
        >Ticket
      </summary>
      <div class="contenido">
        {#if hubspot.ticket.properties.content}<p class="descripcion">{hubspot.ticket.properties.content}</p>{/if}
        {@render rejilla(filas(ticketParaMostrar(hubspot.ticket), ['subject', 'content']))}
      </div>
    </details>
    <details open data-panel="negocio">
      <summary>
        <span class="icono" aria-hidden="true"
          ><svg viewBox="0 0 16 16"><rect x="2" y="5" width="12" height="9" rx="1" /><path d="M6 5V3h4v2M6 8v3M10 8v3" /></svg></span
        >Negocio
      </summary>
      <div class="contenido">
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
          ><svg viewBox="0 0 16 16"><path d="M3 14V3h6v11M9 7h4v7M5 5h2M5 8h2M5 11h2" /></svg></span
        >Empresa
      </summary>
      <div class="contenido">
        {#if hubspot.company}{@render rejilla(filas(hubspot.company))}{:else}<p class="vacio">Sin empresa asociada.</p>{/if}
      </div>
    </details>
    <details data-panel="contactos">
      <summary>
        <span class="icono" aria-hidden="true"
          ><svg viewBox="0 0 16 16"><circle cx="8" cy="5.5" r="2.5" /><path d="M3 14a5 5 0 0 1 10 0" /></svg></span
        >Contactos <span class="cuenta">{hubspot.contacts.length}</span>
      </summary>
      <div class="contenido">
        {#if hubspot.contacts.length === 0}<p class="vacio">Sin contactos asociados.</p>{/if}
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
          ><svg viewBox="0 0 16 16"><circle cx="8" cy="5.5" r="2.5" /><path d="M3 14a5 5 0 0 1 10 0M11.5 3.5l1.5-1.5" /></svg></span
        >Comercial (owner)
      </summary>
      <div class="contenido">
        <dl class="rejilla">
          <div><dt>Nombre</dt><dd>{nombreDe(hubspot.owner)}</dd></div>
          <div><dt>Correo</dt><dd>{valor(hubspot.owner?.email)}</dd></div>
        </dl>
      </div>
    </details>
  {/if}
</section>

<style>
  .tarjeta {
    background: #fff;
    border: 1px solid var(--d-borde);
    border-radius: 6px;
    box-shadow: 0 1px 3px rgb(12 22 82 / 0.08);
    overflow: hidden;
  }
  .cabeza {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 1.1rem 1rem;
    border-block-end: 1px solid var(--d-borde);
  }
  h2 {
    margin: 0;
    font-size: 0.95rem;
    font-weight: 600;
    color: var(--d-marino);
  }
  .lectura {
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
    font-size: 0.72rem;
    color: var(--d-suave);
  }
  .lectura svg {
    inline-size: 0.8rem;
    block-size: 0.8rem;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.4;
  }
  .aviso {
    margin: 1rem;
  }
  details {
    border-block-end: 1px solid var(--d-borde);
  }
  details:last-child {
    border-block-end: 0;
  }
  summary {
    cursor: pointer;
    list-style: none;
    display: flex;
    align-items: center;
    gap: 0.6rem;
    padding: 0.85rem 1rem;
    font-weight: 600;
    font-size: 0.88rem;
    color: var(--d-marino);
    background: #fafbfd;
  }
  details[open] > summary {
    border-block-end: 1px solid var(--d-borde);
  }
  summary::-webkit-details-marker {
    display: none;
  }
  summary::after {
    content: '';
    margin-inline-start: auto;
    inline-size: 0.45rem;
    block-size: 0.45rem;
    border-inline-end: 1.5px solid var(--d-suave);
    border-block-end: 1.5px solid var(--d-suave);
    transform: rotate(45deg);
    transition: transform 0.15s;
  }
  details[open] > summary::after {
    transform: rotate(-135deg);
  }
  summary:focus-visible {
    outline: 3px solid var(--d-marino);
    outline-offset: -3px;
  }
  .icono {
    inline-size: 1.6rem;
    block-size: 1.6rem;
    border-radius: 5px;
    display: grid;
    place-items: center;
    background: var(--d-turquesa-suave);
    color: var(--d-turquesa-texto);
  }
  .icono svg {
    inline-size: 0.95rem;
    block-size: 0.95rem;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.3;
  }
  .cuenta {
    font-size: 0.72rem;
    font-weight: 600;
    color: var(--d-turquesa-texto);
    background: var(--d-turquesa-suave);
    border-radius: 999px;
    padding: 0 0.5rem;
  }
  .contenido {
    padding: 1rem;
  }
  .descripcion {
    margin: 0 0 1rem;
    font-size: 0.82rem;
    color: var(--d-texto);
  }
  .rejilla {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 1.1rem 1.5rem;
    margin: 0;
  }
  .rejilla dt {
    font-size: 0.75rem;
    color: var(--d-suave);
    margin-block-end: 0.35rem;
  }
  .rejilla dd {
    margin: 0;
    font-size: 0.82rem;
    color: var(--d-texto);
    overflow-wrap: anywhere;
  }
  .rejilla a {
    color: var(--d-turquesa-texto);
    font-weight: 500;
    text-decoration: none;
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
  }
  .rejilla a:hover {
    text-decoration: underline;
  }
  .externo {
    inline-size: 0.75rem;
    block-size: 0.75rem;
    flex: none;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.5;
  }
  .banda {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 1rem;
    padding: 0.85rem 0.75rem;
    margin-block-end: 1.1rem;
    border-radius: 3px;
    background: #1b2040;
    color: #fff;
    font-size: 0.8rem;
  }
  .banda strong {
    color: var(--d-turquesa);
    font-size: 0.95rem;
    white-space: nowrap;
  }
  .vacio {
    margin: 0;
    color: var(--d-suave);
    font-size: 0.82rem;
  }
  .contacto {
    display: grid;
    gap: 0.15rem;
    margin: 0 0 0.75rem;
    font-size: 0.82rem;
  }
  .contacto a {
    color: var(--d-turquesa-texto);
  }
  .esqueleto {
    display: grid;
    gap: 0.6rem;
    padding: 1rem;
  }
  .esqueleto span {
    block-size: 0.9rem;
    border-radius: 4px;
    background: linear-gradient(90deg, #eef0f6, #f8f9fc, #eef0f6);
  }
  @media (max-width: 30rem) {
    .rejilla {
      grid-template-columns: 1fr;
    }
  }
</style>
