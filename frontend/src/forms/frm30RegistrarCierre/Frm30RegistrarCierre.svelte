<script lang="ts">
  /**
   * Pantalla «Registrar el cierre» (`frm_30_registrarCierre`, versión 1.7 del pool). Del proyecto (el esqueleto lo
   * escribió el arnés); el contrato y su esquema viven en `generado/` y se regeneran con `tools/arnes.sh generar`.
   *
   * Mismo diseño que «Validar la solicitud» y «Diseñar la propuesta» (panel del portal, columna de 1040 px): cabecera
   * del caso, la propuesta entregada, «Información del caso» y la tarjeta «Registro del cierre» con los dos enlaces.
   * Reglas del contrato `ctr_30_registrarCierre`: al menos uno de los dos enlaces (`alMenosUnEnlace`) y cada uno, si se
   * escribe, una URL http(s) sin espacios (`linkVideo_valido`, `linkDocumentacion_valido`). Los valores iniciales salen
   * del Negocio (`ctx.deal`, mapeo provisional `PROPIEDADES_DEL_NEGOCIO`). Si el ticket ya está cerrado en HubSpot, se
   * avisa y se deja enviar. Al enviar, la cabecera y el formulario se van y queda solo la vista «Enviado · …».
   */
  import PantallaDeCarga from '$lib/preventa/PantallaDeCarga.svelte';
  import { leerContexto } from '$lib/bonita/contexto';
  import { ejecutarTarea } from '$lib/bonita/cliente';
  import InformacionDelCaso from '$lib/preventa/InformacionDelCaso.svelte';
  import CabeceraCaso from '$lib/preventa/CabeceraCaso.svelte';
  import {
    enlaceCorto,
    ETAPAS_TICKET,
    esUrl,
    estadoMostrado,
    fecha,
    precargar,
    SinTarea,
    STAGE_CERRADO,
    TareaCompletada,
    ticketCerrado,
    type Precarga,
  } from '$lib/preventa/contexto';
  import EstadoDeEntrada from '$lib/preventa/EstadoDeEntrada.svelte';
  import AcuseFlotante from '$lib/preventa/AcuseFlotante.svelte';
  import AvisoEnviado from '$lib/preventa/AvisoEnviado.svelte';
  import { CAMPOS, ENTRADAS, type CuerpoDelContrato } from './generado/contrato';
  import { PROPIEDADES_DEL_NEGOCIO, TEXTOS } from './textos';
  import { ERROR_DE_GRUPO, esEnlaceValido, erroresDePantalla } from './validacion';

  interface Props {
    enviar?: (cuerpo: CuerpoDelContrato) => Promise<unknown>;
    cargar?: () => Promise<Precarga>;
  }

  const contexto = leerContexto();

  async function alMotor(cuerpo: CuerpoDelContrato): Promise<unknown> {
    if (!contexto.idTarea) throw new Error(TEXTOS.sinContexto);
    return ejecutarTarea(contexto.idTarea, { ...cuerpo });
  }

  const { enviar = alMotor, cargar = () => precargar(contexto) }: Props = $props();

  let datos = $state<Precarga | null>(null);
  let falloLectura = $state<string | null>(null);
  /** Sin tarea que trabajar (dirección general) o tarea ya enviada: no es un error, se explica y se guía. */
  let entrada = $state<'sinTarea' | 'completada' | null>(null);

  let linkVideo = $state('');
  let linkDocumentacion = $state('');
  let errores = $state<Record<string, string>>({});
  let estado = $state<'ocioso' | 'enviando' | 'enviado' | 'error'>('ocioso');
  let fallo = $state<string | null>(null);

  /** El valor inicial de un enlace: lo que ya tiene el Negocio en su propiedad (mapeo provisional). */
  function inicial(d: Precarga, ruta: keyof typeof PROPIEDADES_DEL_NEGOCIO): string {
    const v = d.hubspot.deal?.properties[PROPIEDADES_DEL_NEGOCIO[ruta]];
    return typeof v === 'string' ? v.trim() : '';
  }

  cargar().then(
    (d) => {
      datos = d;
      // Precarga desde el Negocio, sin pisar lo que la consultora ya haya escrito.
      if (linkVideo === '') linkVideo = inicial(d, 'linkVideo');
      if (linkDocumentacion === '') linkDocumentacion = inicial(d, 'linkDocumentacion');
    },
    (e: unknown) => {
      if (e instanceof SinTarea) entrada = 'sinTarea';
      else if (e instanceof TareaCompletada) entrada = 'completada';
      else falloLectura = e instanceof Error ? e.message : TEXTOS.errorGenerico;
    },
  );

  const enviado = $derived(estado === 'enviado');
  /** Stage en que deja el proceso el ticket al registrar el cierre («Cerrado», `param_stageCerrado`). */
  const ESTADO_TRAS_ENVIAR = ETAPAS_TICKET[STAGE_CERRADO];
  /** El ticket ya está cerrado en HubSpot al abrir la tarea: se avisa y se deja enviar igual. */
  const yaCerrado = $derived(ticketCerrado(datos?.hubspot));

  const etiqueta = (ruta: string) => CAMPOS.find((c) => c.ruta === ruta)?.etiqueta ?? ruta;
  const ENLACES = [
    { ruta: 'linkVideo', ayuda: 'Grabación de la sesión de cierre o de la demo (YouTube, Drive, Stream…).' },
    { ruta: 'linkDocumentacion', ayuda: 'Carpeta o documento con la documentación entregada al cliente.' },
  ] as const;
  const enlaces: Record<string, string> = $derived({ linkVideo, linkDocumentacion });
  /** Contador «N de 2 enlaces» de la cabecera de la tarjeta: cuenta los enlaces ya válidos. */
  const enlacesValidos = $derived([linkVideo, linkDocumentacion].filter((v) => esEnlaceValido(v)).length);

  /** Los artefactos que dejó «Diseñar la propuesta», leídos del caso (solo lectura). */
  const ARTEFACTOS = [
    { atributo: 'valoracionOperaciones', rotulo: 'Valoración de operaciones' },
    { atributo: 'urlPptaPreventa', rotulo: 'Propuesta' },
    { atributo: 'linkRepoPreventa', rotulo: 'Repositorio' },
  ] as const;
  const fechaPropuesta = $derived(typeof datos?.caso.fechaPropuesta === 'string' ? datos.caso.fechaPropuesta : null);

  function descritoPor(ruta: string): string {
    return [`ayuda-${ruta}`, errores[ERROR_DE_GRUPO] ? 'error-enlaces' : null, errores[ruta] ? `error-${ruta}` : null]
      .filter(Boolean)
      .join(' ');
  }

  function cuerpo(): CuerpoDelContrato {
    const t = (v: string) => (v.trim() === '' ? null : v.trim());
    return { linkVideo: t(linkVideo), linkDocumentacion: t(linkDocumentacion) };
  }

  async function alEnviar(evento: SubmitEvent): Promise<void> {
    evento.preventDefault();
    if (!datos || enviado) return;
    errores = erroresDePantalla(cuerpo());
    if (Object.keys(errores).length > 0) {
      const primero = errores.linkVideo || errores[ERROR_DE_GRUPO] ? 'linkVideo' : 'linkDocumentacion';
      document.getElementById(`campo-${primero}`)?.focus();
      return;
    }
    estado = 'enviando';
    fallo = null;
    try {
      await enviar(cuerpo());
      estado = 'enviado';
    } catch (e) {
      estado = 'error';
      fallo = e instanceof Error ? e.message : TEXTOS.errorGenerico;
    }
  }
</script>

<main class="ds-pagina" data-formulario="tarea" data-entradas={ENTRADAS.join(',')}>
  {#if !datos && !falloLectura && !entrada}
    <PantallaDeCarga />
  {:else if entrada}
    <EstadoDeEntrada motivo={entrada} />
  {:else}
    {#if enviado}<AcuseFlotante mensaje="Cierre registrado · el ticket pasó a «Cerrado»" />{/if}

    <!-- Enviado: sin la cabecera del caso, solo la vista «enviado» centrada (decisión de la usuaria, 2026-12-01). -->
    {#if !enviado}
      <CabeceraCaso
        pantalla={TEXTOS.titulo}
        etapa="Cierre"
        {enviado}
        hubspot={datos?.hubspot ?? null}
        caso={datos?.caso ?? null}
        estado={estadoMostrado(datos?.hubspot, ETAPAS_TICKET['1425810258'])}
        tono="curso"
      />
    {/if}

    {#if enviado}
      <!-- Enviado: la vista «enviado» sustituye a la información y al formulario (decisión de la usuaria, 2026-12-01). -->
      <AvisoEnviado
        titulo="Enviado · Cierre registrado"
        detalle={`Los enlaces quedaron en el caso y en el Negocio de HubSpot, y el ticket pasó a «${ESTADO_TRAS_ENVIAR}». El caso terminó.`}
      />
    {:else}
    <!-- Primero lo que hay que hacer: el registro del cierre; debajo, lo entregado y la información del caso (la usuaria lo confundía con el formulario de diseño, 2026-12-01). -->
    <section class="ds-tarjeta" aria-labelledby="titulo-cierre">
      <form onsubmit={alEnviar} novalidate>
        <div class="ds-tarjeta__cabeza ds-tarjeta__cabeza--formulario">
          <div>
            <h2 id="titulo-cierre">Registro del cierre</h2>
            <p class="ds-tarjeta__sub">Escribe al menos uno de los dos enlaces</p>
          </div>
          <span class="contador" aria-live="polite">{enlacesValidos} de 2 enlaces</span>
        </div>

        <div class="ds-tarjeta__cuerpo">
          {#if estado === 'error'}
            <div class="ds-aviso ds-aviso--error" role="alert"><strong>{TEXTOS.error}</strong>{fallo}</div>
          {/if}
          {#if falloLectura}
            <p class="ds-aviso ds-aviso--aviso">{TEXTOS.sinDatosNoSeEnvia}</p>
          {/if}
          {#if yaCerrado}
            <p class="ds-aviso ds-aviso--aviso" data-testid="ticket-cerrado">
              <strong>Ticket ya cerrado</strong>{TEXTOS.ticketCerrado}
            </p>
          {/if}

          <!-- Ya enviado, los campos se ven atenuados y no se pueden usar. -->
          <fieldset class="ds-campos" disabled={enviado}>
            {#if errores[ERROR_DE_GRUPO]}
              <p class="ds-error" id="error-enlaces" data-testid="error-enlaces">{errores[ERROR_DE_GRUPO]}</p>
            {/if}
            {#each ENLACES as e (e.ruta)}
              <div class="ds-campo" data-testid={`campo-${e.ruta}`}>
                <label class="ds-etiqueta" for={`campo-${e.ruta}`}>{etiqueta(e.ruta)}</label>
                <p class="ds-ayuda" id={`ayuda-${e.ruta}`}>{e.ayuda}</p>
                <div class="url" class:lleno={(enlaces[e.ruta] ?? '').trim() !== ''} class:invalida={!!errores[e.ruta] || !!errores[ERROR_DE_GRUPO]}>
                  {@render iconoEnlace()}
                  {#if e.ruta === 'linkVideo'}
                    <input id="campo-linkVideo" class="ds-control" type="url" inputmode="url" placeholder="https://"
                      bind:value={linkVideo} aria-invalid={!!errores.linkVideo || !!errores[ERROR_DE_GRUPO]}
                      aria-describedby={descritoPor('linkVideo')} />
                  {:else}
                    <input id="campo-linkDocumentacion" class="ds-control" type="url" inputmode="url" placeholder="https://"
                      bind:value={linkDocumentacion} aria-invalid={!!errores.linkDocumentacion || !!errores[ERROR_DE_GRUPO]}
                      aria-describedby={descritoPor('linkDocumentacion')} />
                  {/if}
                </div>
                {#if errores[e.ruta]}<p class="ds-error" id={`error-${e.ruta}`}>{errores[e.ruta]}</p>{/if}
              </div>
            {/each}
          </fieldset>
        </div>

        <div class="ds-tarjeta__pie">
          <button class="ds-boton" type="submit" disabled={estado === 'enviando' || !datos || enviado}>
            {#if estado === 'enviando'}<span class="tc-giro" aria-hidden="true"></span>Enviando…{:else}{TEXTOS.accion}{/if}
          </button>
        </div>
      </form>
    </section>

    {#if datos?.caso}
      <section class="ds-tarjeta propuesta" aria-labelledby="titulo-propuesta-entregada">
        <div class="ds-tarjeta__cabeza">
          <h2 id="titulo-propuesta-entregada">Propuesta entregada</h2>
          <span class="sello"
            ><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5 9-10" /></svg>{fechaPropuesta ? `Entregada · ${fecha(fechaPropuesta)}` : 'Entregada'}</span
          >
        </div>
        <dl class="previa">
          {#each ARTEFACTOS as a (a.atributo)}
            {@const v = String(datos.caso[a.atributo] ?? '').trim()}
            <div>
              <dt>{a.rotulo}</dt>
              {#if esUrl(v)}
                <dd><a href={v} target="_blank" rel="noopener noreferrer">{enlaceCorto(v)}</a></dd>
              {:else if v}
                <dd>{v}</dd>
              {:else}
                <dd class="vacio">Sin dato en el caso</dd>
              {/if}
            </div>
          {/each}
        </dl>
      </section>
    {/if}

    <InformacionDelCaso hubspot={datos?.hubspot ?? null} fallo={falloLectura} />
    {/if}
  {/if}
</main>

{#snippet iconoEnlace()}
  <svg class="icono-enlace" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"
    ><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" /><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" /></svg
  >
{/snippet}

<style>
  /* Propuesta entregada: pastilla verde y rejilla como la del resultado de la validación en «Diseñar la propuesta». */
  .sello {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 26px;
    padding: 0 11px;
    border-radius: 999px;
    border: 1px solid var(--ds-verde-borde);
    background: var(--ds-verde-fondo);
    color: var(--ds-verde-texto);
    font-family: var(--ds-titulo);
    font-size: 12px;
    font-weight: 600;
    white-space: nowrap;
  }
  .previa {
    margin: 0;
    padding: 14px 18px 18px;
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 16px 24px;
  }
  .previa > div {
    min-width: 0;
  }
  .previa dt {
    margin-bottom: 3px;
    font-size: 12px;
    font-weight: 400;
    line-height: 1.4;
    color: var(--ds-texto-m);
  }
  .previa dd {
    margin: 0;
    font-size: 14px;
    line-height: 1.5;
    color: var(--ds-tinta);
    overflow-wrap: anywhere;
  }
  .previa .vacio {
    color: var(--ds-texto-m);
  }
  .previa a {
    color: var(--ds-primario);
    font-weight: 600;
    text-decoration: none;
  }
  .previa a:hover {
    text-decoration: underline;
  }
  .previa a:focus-visible {
    outline: 2px solid var(--ds-primario);
    outline-offset: 2px;
  }

  .contador {
    display: inline-flex;
    align-items: center;
    height: 26px;
    padding: 0 11px;
    border-radius: 999px;
    background: var(--ds-rosa);
    color: var(--ds-primario);
    font-family: var(--ds-titulo);
    font-size: 12px;
    font-weight: 600;
    white-space: nowrap;
  }

  /* Enlaces: el icono dentro del campo, magenta cuando hay algo escrito y rojo si no es válido. */
  .url {
    position: relative;
    display: flex;
    align-items: center;
  }
  .icono-enlace {
    position: absolute;
    left: 14px;
    pointer-events: none;
    color: var(--ds-texto-s);
  }
  .url.lleno .icono-enlace {
    color: var(--ds-primario);
  }
  .url.invalida .icono-enlace {
    color: var(--ds-rojo);
  }
  .url .ds-control {
    padding-left: 40px;
  }
  @media (max-width: 600px) {
    .previa {
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 14px 18px;
    }
  }
  @media (max-width: 360px) {
    .previa {
      grid-template-columns: minmax(0, 1fr);
    }
  }
</style>
