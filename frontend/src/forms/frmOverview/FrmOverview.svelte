<script lang="ts">
  /**
   * Vista del caso (`frm_overview`): resumen, línea de tiempo y la información de HubSpot, todo de solo lectura.
   * Desde la versión 1.7 la línea de tiempo sigue tras el diseño con la entrega a ventas y el registro del cierre (con
   * sus enlaces de video y de documentación). Un caso de la 1.6 terminaba en «Entregado a ventas»: si el caso ya no está
   * abierto en el motor (`casoAbierto`), no se le pinta un cierre pendiente.
   */
  import { leerContexto } from '$lib/bonita/contexto';
  import Encabezado from '$lib/preventa/Encabezado.svelte';
  import PanelesContexto from '$lib/preventa/PanelesContexto.svelte';
  import { casoAbierto, contextoDeResumen, esUrl, fecha, precargar, valor, type Precarga } from '$lib/preventa/contexto';
  import { TEXTOS } from './textos';

  interface Enlace {
    rotulo: string;
    url: string;
  }
  interface Hito {
    titulo: string;
    detalle: string;
    fecha: string | null;
    estado: 'hecho' | 'actual' | 'pendiente';
    enlaces?: Enlace[];
  }
  interface Props {
    cargar?: () => Promise<Precarga>;
    /** ¿El caso sigue abierto en el motor? (`true` vivo, `false` terminado, `null` no se sabe); las pruebas lo inyectan. */
    abierto?: () => Promise<boolean | null>;
  }

  // La vista del caso se abre con el id del CASO, no de una tarea (ver `contextoDeResumen`).
  const contexto = contextoDeResumen(leerContexto());
  const {
    cargar = () => precargar(contexto),
    abierto = () => (contexto.idCaso ? casoAbierto(contexto.idCaso) : Promise.resolve(null)),
  }: Props = $props();

  let datos = $state<Precarga | null>(null);
  let falloLectura = $state<string | null>(null);
  /** Solo se pregunta con el caso en «Entregado a ventas»: es el único estado que cambia de sentido con la 1.7. */
  let vivo = $state<boolean | null>(null);
  cargar().then(
    (d) => {
      datos = d;
      if (d.caso.estado === 'entregadaAVentas') abierto().then((v) => (vivo = v), () => (vivo = null));
    },
    (e: unknown) => (falloLectura = e instanceof Error ? e.message : TEXTOS.errorGenerico),
  );

  const RESULTADOS: Record<string, string> = {
    viable: 'Viable: pasa a diseño',
    bloqueado: 'Bloqueado: en espera información del lead',
    no_viable: 'No viable: cerrado por viabilidad',
  };

  const texto = (v: unknown): string | null => (typeof v === 'string' && v.trim() !== '' ? v.trim() : null);

  /** Los enlaces del cierre que tiene el caso (`Preventa.linkVideo`, `Preventa.linkDocumentacion`). */
  function enlacesDelCierre(c: Precarga['caso']): Enlace[] {
    return [
      { rotulo: 'Video', url: texto(c.linkVideo) },
      { rotulo: 'Documentación', url: texto(c.linkDocumentacion) },
    ].filter((e): e is Enlace => e.url !== null && esUrl(e.url));
  }

  /** Los hitos del caso, deducidos del objeto Preventa y del ticket. */
  function hitos(d: Precarga, abiertoEnMotor: boolean | null): Hito[] {
    const c = d.caso;
    const r = typeof c.resultadoValidacion === 'string' ? c.resultadoValidacion : null;
    const propuesta = texto(c.fechaPropuesta);
    const lista: Hito[] = [
      { titulo: 'Ticket creado en HubSpot', detalle: valor(d.hubspot.ticket.properties.source_type), fecha: d.hubspot.ticket.properties.createdate ?? null, estado: 'hecho' },
      { titulo: 'Caso asignado', detalle: `Consultora: ${valor(c.consultor)}`, fecha: (c.fechaAsignacion as string) ?? null, estado: c.consultor ? 'hecho' : 'actual' },
      { titulo: 'Validación de la solicitud', detalle: r ? (RESULTADOS[r] ?? r) : 'Pendiente', fecha: (c.fechaValidacion as string) ?? null, estado: r ? 'hecho' : c.consultor ? 'actual' : 'pendiente' },
    ];
    if (r === 'no_viable') return lista;
    lista.push({ titulo: 'Diseño de la propuesta', detalle: propuesta ? 'Artefactos entregados' : r === 'viable' ? 'En curso' : 'Pendiente', fecha: propuesta, estado: propuesta ? 'hecho' : r === 'viable' ? 'actual' : 'pendiente' });

    const cerrada = c.estado === 'cerrada';
    const entregada = cerrada || c.estado === 'entregadaAVentas';
    // Un caso que terminó en «Entregado a ventas» (ya no está abierto en el motor) es de la 1.6: sin tarea de cierre.
    const sinCierre = c.estado === 'entregadaAVentas' && abiertoEnMotor === false;
    lista.push({
      titulo: 'Entrega a ventas',
      detalle: sinCierre
        ? 'Ticket en «Entregado a ventas»; el caso terminó aquí (versión anterior a la 1.7: el cierre se hace en HubSpot)'
        : entregada
          ? 'Ticket en «Entregado a ventas»'
          : 'Pendiente',
      fecha: texto(c.fechaEntrega),
      estado: entregada ? 'hecho' : 'pendiente',
    });
    if (sinCierre) return lista;
    lista.push({
      titulo: 'Registro del cierre',
      detalle: cerrada ? 'Ticket cerrado en HubSpot' : c.estado === 'entregadaAVentas' ? 'En curso: falta registrar los enlaces' : 'Pendiente',
      fecha: cerrada ? texto(c.fechaCierre) : null,
      estado: cerrada ? 'hecho' : c.estado === 'entregadaAVentas' ? 'actual' : 'pendiente',
      enlaces: enlacesDelCierre(c),
    });
    return lista;
  }
</script>

<main class="tc-pagina" data-formulario="caso">
  <Encabezado titulo={TEXTOS.titulo} etapa="Vista del caso" hubspot={datos?.hubspot ?? null} caso={datos?.caso ?? null} />
  <div class="tc-rejilla">
    <section class="tc-tarjeta" aria-labelledby="titulo-linea">
      <h2 id="titulo-linea">Línea de tiempo del caso</h2>
      {#if datos}
        <ol class="linea">
          {#each hitos(datos, vivo) as h (h.titulo)}
            <li data-estado={h.estado}>
              <span class="punto" aria-hidden="true"></span>
              <div>
                <strong>{h.titulo}</strong>
                <span class="tc-sr">({h.estado === 'hecho' ? 'completado' : h.estado === 'actual' ? 'en curso' : 'pendiente'})</span>
                <p>{h.detalle}</p>
                {#if h.enlaces?.length}
                  <ul class="enlaces" aria-label={`Enlaces · ${h.titulo}`} data-testid="enlaces-cierre">
                    {#each h.enlaces as e (e.rotulo)}
                      <li><span>{e.rotulo}:</span> <a href={e.url} target="_blank" rel="noopener noreferrer">{e.url}</a></li>
                    {/each}
                  </ul>
                {/if}
                {#if h.fecha}<time datetime={h.fecha}>{fecha(h.fecha)}</time>{/if}
              </div>
            </li>
          {/each}
        </ol>
      {:else if !falloLectura}
        <p aria-busy="true">{TEXTOS.cargando}</p>
      {/if}
    </section>
    <PanelesContexto hubspot={datos?.hubspot ?? null} fallo={falloLectura} />
  </div>
</main>

<style>
  .linea {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .linea li {
    display: flex;
    gap: 1rem;
    position: relative;
    padding-block-end: 1.25rem;
  }
  .linea li:not(:last-child)::before {
    content: '';
    position: absolute;
    inset-inline-start: 0.55rem;
    inset-block: 1.4rem 0;
    inline-size: 2px;
    background: var(--tc-borde);
  }
  .linea li[data-estado='hecho']:not(:last-child)::before {
    background: var(--tc-turquesa);
  }
  .punto {
    flex: none;
    inline-size: 1.15rem;
    block-size: 1.15rem;
    border-radius: 50%;
    margin-block-start: 0.15rem;
    border: 3px solid var(--tc-borde);
    background: #fff;
  }
  [data-estado='hecho'] .punto {
    background: var(--tc-turquesa);
    border-color: var(--tc-turquesa);
  }
  [data-estado='actual'] .punto {
    border-color: var(--tc-marino);
    box-shadow: 0 0 0 4px rgb(0 204 192 / 0.35);
  }
  .linea p {
    margin: 0.1rem 0;
    color: var(--tc-texto-suave);
    font-size: 0.9rem;
  }
  /* Enlaces del cierre dentro de su hito: no heredan la línea vertical ni el punto de la lista de hitos. */
  .linea .enlaces {
    list-style: none;
    margin: 0.2rem 0 0.3rem;
    padding: 0;
    font-size: 0.9rem;
  }
  .linea .enlaces li {
    display: block;
    padding: 0;
    overflow-wrap: anywhere;
  }
  .linea .enlaces li::before {
    content: none;
  }
  .linea .enlaces span {
    color: var(--tc-texto-suave);
  }
  time {
    font-size: 0.8rem;
    color: var(--tc-turquesa-texto);
    font-weight: 600;
  }
  [data-estado='pendiente'] strong {
    color: var(--tc-texto-suave);
  }
</style>
