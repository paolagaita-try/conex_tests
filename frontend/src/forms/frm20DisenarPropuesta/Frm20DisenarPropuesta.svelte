<script lang="ts">
  /**
   * Pantalla «Diseñar la propuesta» (`frm_20_disenarPropuesta`). Del proyecto (el esqueleto lo escribió el arnés);
   * el contrato y su esquema viven en `generado/` y se regeneran con `tools/arnes.sh generar`.
   */
  import { leerContexto } from '$lib/bonita/contexto';
  import { ejecutarTarea } from '$lib/bonita/cliente';
  import { subirArchivo, type ArchivoSubido } from '$lib/bonita/archivos';
  import InformacionDelCaso from '$lib/preventa/InformacionDelCaso.svelte';
  import NotaRica from '$lib/preventa/NotaRica.svelte';
  import { esUrl, estadoMostrado, precargar, valor, PRIORIDADES, SinTarea, TareaCompletada, type Precarga } from '$lib/preventa/contexto';
  import EstadoDeEntrada from '$lib/preventa/EstadoDeEntrada.svelte';
  import AcuseFlotante from '$lib/preventa/AcuseFlotante.svelte';
  import { CAMPOS, ENTRADAS, type CuerpoDelContrato } from './generado/contrato';
  import { TEXTOS } from './textos';
  import { erroresDePantalla } from './validacion';

  interface Props {
    enviar?: (cuerpo: CuerpoDelContrato) => Promise<unknown>;
    cargar?: () => Promise<Precarga>;
    /** Sube un archivo a Bonita (`formFileUpload`); las pruebas inyectan un doble. */
    subir?: (archivo: File) => Promise<ArchivoSubido>;
  }

  const contexto = leerContexto();

  async function alMotor(cuerpo: CuerpoDelContrato): Promise<unknown> {
    if (!contexto.idTarea) throw new Error(TEXTOS.sinContexto);
    return ejecutarTarea(contexto.idTarea, { ...cuerpo });
  }
  async function subirABonita(archivo: File): Promise<ArchivoSubido> {
    const bytes = new Uint8Array(await archivo.arrayBuffer());
    let binario = '';
    for (const b of bytes) binario += String.fromCharCode(b);
    return subirArchivo({ nombre: archivo.name, contenido: btoa(binario) } as Parameters<typeof subirArchivo>[0]);
  }

  const { enviar = alMotor, cargar = () => precargar(contexto), subir = subirABonita }: Props = $props();

  let datos = $state<Precarga | null>(null);
  let falloLectura = $state<string | null>(null);
  /** Sin tarea que trabajar (dirección general) o tarea ya enviada: no es un error, se explica y se guía. */
  let entrada = $state<'sinTarea' | 'completada' | null>(null);
  cargar().then(
    (d) => (datos = d),
    (e: unknown) => {
      if (e instanceof SinTarea) entrada = 'sinTarea';
      else if (e instanceof TareaCompletada) entrada = 'completada';
      else falloLectura = e instanceof Error ? e.message : TEXTOS.errorGenerico;
    },
  );

  let valoracionOperaciones = $state('');
  let urlPptaPreventa = $state('');
  let linkRepoPreventa = $state('');
  let notaPropuesta = $state('');
  let archivos = $state<File[]>([]);
  let arrastrando = $state(false);
  let errores = $state<Record<string, string>>({});
  let estado = $state<'ocioso' | 'enviando' | 'enviado' | 'error'>('ocioso');
  let fallo = $state<string | null>(null);
  let selector: HTMLInputElement | undefined = $state();

  const etiqueta = (ruta: string) => CAMPOS.find((c) => c.ruta === ruta)?.etiqueta ?? ruta;
  const ENLACES = [
    { ruta: 'urlPptaPreventa', ayuda: 'Presentación de la propuesta (Google Slides, PowerPoint en línea…).' },
    { ruta: 'linkRepoPreventa', ayuda: 'Carpeta o repositorio con todo el material de la preventa.' },
  ] as const;
  const enlaces: Record<string, string> = $derived({ urlPptaPreventa, linkRepoPreventa });
  /** Contador «N de 3 enlaces» de la cabecera de la tarjeta: cuenta los enlaces ya válidos. */
  const enlacesValidos = $derived([valoracionOperaciones, urlPptaPreventa, linkRepoPreventa].filter((v) => esUrl(v)).length);

  // Cabecera del rediseño (1.5.1): asunto del ticket, prioridad con su color, consultora y validación.
  const ticket = $derived(datos?.hubspot.ticket ?? null);
  const codigoPrioridad = $derived((ticket?.properties.hs_ticket_priority ?? '').toUpperCase());
  const prioridad = $derived(codigoPrioridad ? (PRIORIDADES[codigoPrioridad] ?? codigoPrioridad) : '—');
  const resultadoPrevio = $derived(String(datos?.caso.resultadoValidacion ?? ''));
  const conCondiciones = $derived(datos?.caso.conceptoViabilidad === 'Aprobado con Condiciones');
  const RESULTADOS: Record<string, string> = { viable: 'Viable', bloqueado: 'Bloqueado', no_viable: 'No viable' };

  function agregar(lista: FileList | null | undefined): void {
    if (!lista) return;
    const nuevos = [...lista].filter((f) => !archivos.some((a) => a.name === f.name && a.size === f.size));
    archivos = [...archivos, ...nuevos];
  }
  function quitar(i: number): void {
    archivos = archivos.filter((_, j) => j !== i);
  }
  function tamano(n: number): string {
    return n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`;
  }
  function soltar(e: DragEvent): void {
    e.preventDefault();
    arrastrando = false;
    agregar(e.dataTransfer?.files);
  }

  function cuerpo(adjuntos: ArchivoSubido[] | null): CuerpoDelContrato {
    const t = (v: string) => (v.trim() === '' ? null : v.trim());
    return {
      valoracionOperaciones: t(valoracionOperaciones),
      urlPptaPreventa: t(urlPptaPreventa),
      linkRepoPreventa: t(linkRepoPreventa),
      notaPropuesta: t(notaPropuesta),
      adjuntos,
    };
  }

  async function alEnviar(evento: SubmitEvent): Promise<void> {
    evento.preventDefault();
    if (!datos) return;
    errores = erroresDePantalla(cuerpo([]));
    if (Object.keys(errores).length > 0) {
      document.getElementById(`campo-${Object.keys(errores)[0]}`)?.focus();
      return;
    }
    estado = 'enviando';
    fallo = null;
    try {
      const subidos = await Promise.all(archivos.map((a) => subir(a)));
      await enviar(cuerpo(subidos));
      estado = 'enviado';
    } catch (e) {
      estado = 'error';
      fallo = e instanceof Error ? e.message : TEXTOS.errorGenerico;
    }
  }
</script>

<svelte:head>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link href="https://fonts.googleapis.com/css2?family=Poppins:wght@400;500;600;700&display=swap" rel="stylesheet" />
</svelte:head>

<main class="tc-pagina diseno" data-formulario="tarea" data-entradas={ENTRADAS.join(',')}>
  {#if entrada}
    <EstadoDeEntrada motivo={entrada} />
  {:else}
    <!-- No es `header.cabecera`: tokens.css (arnés) oculta esa cabecera dentro de un marco, y aquí es parte del diseño. -->
    <header class="encabezado-diseno" data-testid="encabezado-diseno">
      <div>
        <nav class="migas" aria-label="Ruta"><span>Preventa</span><span aria-hidden="true">/</span><span aria-current="page">{TEXTOS.titulo}</span></nav>
        <h1>{ticket ? valor(ticket.properties.subject) : 'Cargando el ticket…'}</h1>
      </div>
      <span class="etapa"><span class="punto" aria-hidden="true"></span>Diseño de la propuesta</span>
    </header>

    <ul class="resumen" aria-label="Resumen del ticket">
      <li><span>Ticket</span><strong>#{ticket?.id ?? (datos?.caso.ticketId as string | undefined) ?? '—'}</strong></li>
      <li data-prioridad={codigoPrioridad}><span>Prioridad</span><strong><i class="punto" aria-hidden="true"></i>{prioridad}</strong></li>
      <li><span>Consultora</span><strong>{valor(datos?.caso.consultor)}</strong></li>
      <li class="validada" data-testid="estado-ticket"><span>Estado</span><strong><i class="punto" aria-hidden="true"></i>{estadoMostrado(datos?.hubspot, 'Validada')}</strong></li>
    </ul>

    <div class="rejilla">
      <div class="columna">
        {#if datos?.caso}
          <section class="tarjeta validacion" aria-labelledby="titulo-validacion-previa">
            <header class="cabeza">
              <h2 id="titulo-validacion-previa">Resultado de la validación</h2>
              <span class="sello" data-resultado={resultadoPrevio}
                >{#if resultadoPrevio === 'viable'}<span aria-hidden="true">✓ </span>{/if}{RESULTADOS[resultadoPrevio] ?? valor(resultadoPrevio)}</span
              >
            </header>
            <dl>
              <div><dt>Concepto</dt><dd>{valor(datos.caso.conceptoViabilidad)}</dd></div>
              <div><dt>Nota</dt><dd>{valor(datos.caso.notaValidacion)}</dd></div>
              <div><dt>{conCondiciones ? 'Condiciones' : 'Supuestos'}</dt><dd>{valor(datos.caso.supuestos)}</dd></div>
            </dl>
          </section>
        {/if}
        <InformacionDelCaso hubspot={datos?.hubspot ?? null} fallo={falloLectura} />
      </div>

      <section class="tarjeta artefactos" aria-labelledby="titulo-propuesta">
        <header class="cabeza">
          <div>
            <h2 id="titulo-propuesta">Artefactos de la propuesta</h2>
            <p class="sub">Los campos con * son obligatorios</p>
          </div>
          <span class="contador" aria-live="polite">{enlacesValidos} de 3 enlaces</span>
        </header>
        {#if estado === 'enviado'}
          <AcuseFlotante
            titulo="Propuesta enviada"
            detalle="Los artefactos quedaron en el caso y el ticket pasó a «Entregado a ventas» en HubSpot."
          />
          <div class="cuerpo">
            <div class="tc-aviso tc-aviso--exito">
              <strong>Propuesta enviada</strong>Los artefactos quedaron en el caso y se reflejan en el Negocio de HubSpot.
            </div>
          </div>
        {:else}
          <form onsubmit={alEnviar} novalidate>
            <div class="cuerpo">
              {#if estado === 'error'}
                <div class="tc-aviso tc-aviso--error" role="alert"><strong>{TEXTOS.error}</strong>{fallo}</div>
              {/if}
              {#if falloLectura}
                <p class="tc-aviso tc-aviso--info">{TEXTOS.sinDatosNoSeEnvia}</p>
              {/if}
              <div class="campo" data-testid="campo-valoracionOperaciones">
                <label for="campo-valoracionOperaciones">{etiqueta('valoracionOperaciones')} <span class="req" aria-hidden="true">*</span></label>
                <p class="ayuda" id="ayuda-valoracion">
                  Enlace al documento con el esfuerzo, el equipo y los riesgos operativos estimados para la solución.
                </p>
                <div class="url" class:ok={esUrl(valoracionOperaciones)} class:invalida={!!errores.valoracionOperaciones}>
                  {@render iconoEnlace()}
                  <input
                    id="campo-valoracionOperaciones"
                    type="url"
                    inputmode="url"
                    placeholder="https://"
                    bind:value={valoracionOperaciones}
                    aria-required="true"
                    aria-invalid={!!errores.valoracionOperaciones}
                    aria-describedby={errores.valoracionOperaciones ? 'ayuda-valoracion error-valoracion' : 'ayuda-valoracion'}
                  />
                </div>
                {#if errores.valoracionOperaciones}<p class="tc-error" id="error-valoracion">{errores.valoracionOperaciones}</p>{/if}
              </div>

              {#each ENLACES as e (e.ruta)}
                <div class="campo" data-testid={`campo-${e.ruta}`}>
                  <label for={`campo-${e.ruta}`}>{etiqueta(e.ruta)} <span class="req" aria-hidden="true">*</span></label>
                  <p class="ayuda" id={`ayuda-${e.ruta}`}>{e.ayuda}</p>
                  <div class="url" class:ok={esUrl(enlaces[e.ruta])} class:invalida={!!errores[e.ruta]}>
                    {@render iconoEnlace()}
                    {#if e.ruta === 'urlPptaPreventa'}
                      <input id="campo-urlPptaPreventa" type="url" inputmode="url" placeholder="https://"
                        bind:value={urlPptaPreventa} aria-required="true" aria-invalid={!!errores.urlPptaPreventa}
                        aria-describedby={errores.urlPptaPreventa ? 'ayuda-urlPptaPreventa error-urlPptaPreventa' : 'ayuda-urlPptaPreventa'} />
                    {:else}
                      <input id="campo-linkRepoPreventa" type="url" inputmode="url" placeholder="https://"
                        bind:value={linkRepoPreventa} aria-required="true" aria-invalid={!!errores.linkRepoPreventa}
                        aria-describedby={errores.linkRepoPreventa ? 'ayuda-linkRepoPreventa error-linkRepoPreventa' : 'ayuda-linkRepoPreventa'} />
                    {/if}
                  </div>
                  {#if errores[e.ruta]}<p class="tc-error" id={`error-${e.ruta}`}>{errores[e.ruta]}</p>{/if}
                </div>
              {/each}

              <div class="nota">
                <NotaRica id="campo-notaPropuesta" testid="campo-notaPropuesta" etiqueta={etiqueta('notaPropuesta')} opcional
                  ayuda="Contexto para el comercial: alcance, supuestos, próximos pasos."
                  placeholder="Escribe aquí la nota para el comercial…" bind:valor={notaPropuesta} />
              </div>

              <div class="campo" data-testid="campo-adjuntos">
                <span class="etiqueta" id="etiqueta-adjuntos">{etiqueta('adjuntos')}</span>
                <!-- svelte-ignore a11y_no_static_element_interactions -->
                <div
                  class="zona"
                  class:activa={arrastrando}
                  ondragover={(e) => { e.preventDefault(); arrastrando = true; }}
                  ondragleave={() => (arrastrando = false)}
                  ondrop={soltar}
                >
                  <span class="subir" aria-hidden="true"
                    ><svg viewBox="0 0 20 20"><path d="M10 13V4M6.5 7.5 10 4l3.5 3.5M4 13v2.5h12V13" /></svg></span
                  >
                  <p>
                    Arrastre y suelte los archivos aquí o
                    <button type="button" class="enlace" onclick={() => selector?.click()} aria-describedby="etiqueta-adjuntos">elija archivos</button>
                  </p>
                  <input id="campo-adjuntos" class="tc-sr" type="file" multiple bind:this={selector} tabindex="-1"
                    aria-labelledby="etiqueta-adjuntos" onchange={(e) => agregar((e.currentTarget as HTMLInputElement).files)} />
                </div>
                {#if archivos.length > 0}
                  <ul class="adjuntos" aria-label="Archivos adjuntos">
                    {#each archivos as a, i (a.name + a.size)}
                      <li>
                        <span class="ext" aria-hidden="true">{a.name.split('.').pop()?.slice(0, 4).toUpperCase()}</span>
                        <span class="nombre">{a.name}<small>{tamano(a.size)}</small></span>
                        <button type="button" class="quitar" onclick={() => quitar(i)} aria-label={`Quitar ${a.name}`}>✕</button>
                      </li>
                    {/each}
                  </ul>
                {/if}
              </div>
            </div>

            <footer class="pie">
              <button class="enviar" type="submit" disabled={estado === 'enviando' || !datos}>
                {#if estado === 'enviando'}<span class="tc-giro" aria-hidden="true"></span>Enviando…{:else}{TEXTOS.accion}{/if}
              </button>
            </footer>
          </form>
        {/if}
      </section>
    </div>
  {/if}
</main>

{#snippet iconoEnlace()}
  <svg class="icono-enlace" viewBox="0 0 16 16" aria-hidden="true"
    ><path d="M6.5 9.5a3 3 0 0 0 4.2 0l2.1-2.1a3 3 0 0 0-4.2-4.2l-.9.9M9.5 6.5a3 3 0 0 0-4.2 0L3.2 8.6a3 3 0 0 0 4.2 4.2l.9-.9" /></svg
  >
{/snippet}

<style>
  /* Rediseño 1.5.1 (diseño de la usuaria): Poppins, marino #0C1652, turquesa #00CCC0, fondo gris claro. */
  .diseno {
    --d-marino: #0c1652;
    --d-turquesa: #00ccc0;
    --d-turquesa-texto: #00756e;
    --d-turquesa-suave: #e2f7f5;
    --d-borde: #e4e7ee;
    --d-texto: #1f2537;
    --d-suave: #5b6378;
    --d-rojo: #c62828;
    --d-verde: #1e8e4e;
    font-family: 'Poppins', var(--fuente-base, system-ui), sans-serif;
    color: var(--d-texto);
    background: var(--tc-fondo, #f7f8fa);
    max-inline-size: 56rem;
    margin-inline: auto;
  }
  .encabezado-diseno {
    display: flex;
    justify-content: space-between;
    align-items: flex-end;
    gap: 1rem;
    margin-block-end: 1rem;
  }
  .migas {
    display: flex;
    gap: 0.5rem;
    font-size: 0.68rem;
    font-weight: 600;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--d-suave);
  }
  .migas [aria-current] {
    color: var(--d-turquesa-texto);
  }
  h1 {
    margin: 0.6rem 0 0;
    font-size: 1.6rem;
    font-weight: 700;
    color: var(--d-marino);
  }
  .etapa {
    display: inline-flex;
    align-items: center;
    gap: 0.45rem;
    padding: 0.35rem 0.85rem;
    border-radius: 999px;
    border: 1px solid #bfeeea;
    background: var(--d-turquesa-suave);
    color: var(--d-marino);
    font-size: 0.75rem;
    font-weight: 500;
    white-space: nowrap;
  }
  .etapa .punto {
    inline-size: 0.4rem;
    block-size: 0.4rem;
    border-radius: 50%;
    background: var(--d-turquesa-texto);
  }
  .resumen {
    list-style: none;
    margin: 0 0 1rem;
    padding: 0;
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 0.6rem;
  }
  .resumen li {
    background: #fff;
    border: 1px solid var(--d-borde);
    border-radius: 6px;
    padding: 0.8rem 0.9rem;
    display: grid;
    gap: 0.35rem;
  }
  .resumen span {
    font-size: 0.62rem;
    font-weight: 600;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--d-suave);
  }
  .resumen strong {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    font-size: 0.9rem;
    font-weight: 600;
    color: var(--d-marino);
  }
  .resumen .punto {
    inline-size: 0.4rem;
    block-size: 0.4rem;
    border-radius: 50%;
    background: currentColor;
  }
  .resumen [data-prioridad='URGENT'] strong,
  .resumen [data-prioridad='HIGH'] strong {
    color: var(--d-rojo);
  }
  .resumen [data-prioridad='MEDIUM'] strong {
    color: #b45309;
  }
  .resumen [data-prioridad='LOW'] strong {
    color: var(--d-suave);
  }
  .resumen [data-prioridad=''] .punto {
    display: none;
  }
  .resumen .validada strong {
    color: var(--d-verde);
  }
  .rejilla {
    display: grid;
    grid-template-columns: minmax(0, 0.85fr) minmax(0, 1.15fr);
    gap: 1rem;
    align-items: start;
  }
  .columna {
    display: grid;
    gap: 1rem;
  }
  .tarjeta {
    background: #fff;
    border: 1px solid var(--d-borde);
    border-radius: 6px;
    box-shadow: 0 1px 3px rgb(12 22 82 / 0.08);
    overflow: hidden;
  }
  .cabeza {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 1rem;
    padding: 1.1rem 1rem;
    border-block-end: 1px solid var(--d-borde);
  }
  .cabeza h2 {
    margin: 0;
    font-size: 0.95rem;
    font-weight: 600;
    color: var(--d-marino);
  }
  .sub {
    margin: 0.2rem 0 0;
    font-size: 0.7rem;
    color: var(--d-suave);
  }
  .contador {
    font-size: 0.72rem;
    font-weight: 600;
    color: var(--d-turquesa-texto);
    white-space: nowrap;
  }
  .sello {
    padding: 0.2rem 0.7rem;
    border-radius: 999px;
    font-size: 0.72rem;
    font-weight: 500;
    background: #f1f2f6;
    color: var(--d-texto);
  }
  .sello[data-resultado='viable'] {
    background: #e3f6ea;
    color: var(--d-verde);
    border: 1px solid #bfe7cd;
  }
  .validacion dl {
    margin: 0;
    padding: 1rem;
    display: grid;
    gap: 0.9rem;
  }
  .validacion dl > div {
    display: grid;
    grid-template-columns: 6rem minmax(0, 1fr);
    gap: 1rem;
  }
  .validacion dt {
    font-size: 0.75rem;
    color: var(--d-suave);
  }
  .validacion dd {
    margin: 0;
    font-size: 0.8rem;
    overflow-wrap: anywhere;
  }
  .cuerpo {
    padding: 1.25rem 1rem 0.5rem;
  }
  .campo,
  .nota {
    margin-block-end: 1.4rem;
  }
  .campo label,
  .etiqueta {
    display: block;
    font-size: 0.82rem;
    font-weight: 600;
    color: var(--d-marino);
  }
  .req {
    color: var(--d-rojo);
  }
  .ayuda {
    margin: 0.35rem 0 0.6rem;
    font-size: 0.72rem;
    color: var(--d-suave);
  }
  .url {
    position: relative;
    display: flex;
    align-items: center;
  }
  .icono-enlace {
    position: absolute;
    inset-inline-start: 0.75rem;
    inline-size: 0.95rem;
    block-size: 0.95rem;
    fill: none;
    stroke: #8a91ad;
    stroke-width: 1.4;
    pointer-events: none;
  }
  .url input {
    font: inherit;
    font-size: 0.82rem;
    inline-size: 100%;
    box-sizing: border-box;
    padding: 0.7rem 0.8rem 0.7rem 2.3rem;
    border: 1px solid #cfd4e0;
    border-radius: 4px;
    background: #fff;
    color: var(--d-texto);
  }
  .url input::placeholder {
    color: #6b7286;
  }
  .url input:focus-visible {
    outline: none;
    border-color: var(--d-turquesa);
    box-shadow: 0 0 0 3px rgb(0 204 192 / 0.25);
  }
  .url.ok input {
    border-color: var(--d-turquesa-texto);
  }
  .url.invalida input {
    border-color: var(--d-rojo);
  }
  .nota :global(.marco) {
    border-radius: 4px;
    border-color: #cfd4e0;
  }
  .nota :global(.marco:focus-within) {
    border-color: var(--d-turquesa);
  }
  .nota :global(label) {
    font-size: 0.82rem;
    font-weight: 600;
    color: var(--d-marino);
  }
  .nota :global(.tc-ayuda) {
    font-size: 0.72rem;
  }
  .zona {
    margin-block-start: 0.6rem;
    border: 1.5px dashed #cfd4e0;
    border-radius: 4px;
    padding: 1.5rem 1rem;
    text-align: center;
    background: #fff;
    transition: background 0.15s, border-color 0.15s;
  }
  .zona.activa {
    border-color: var(--d-turquesa);
    background: var(--d-turquesa-suave);
  }
  .subir {
    display: inline-grid;
    place-items: center;
    inline-size: 2.2rem;
    block-size: 2.2rem;
    border-radius: 50%;
    background: var(--d-turquesa-suave);
    color: var(--d-turquesa-texto);
  }
  .subir svg {
    inline-size: 1.1rem;
    block-size: 1.1rem;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.6;
  }
  .zona p {
    margin: 0.6rem 0 0;
    font-size: 0.78rem;
    font-weight: 500;
    color: var(--d-texto);
  }
  .enlace {
    font: inherit;
    padding: 0;
    border: 0;
    background: none;
    color: var(--d-turquesa-texto);
    font-weight: 600;
    text-decoration: underline;
    cursor: pointer;
  }
  .enlace:focus-visible {
    outline: 2px solid var(--d-marino);
    outline-offset: 2px;
  }
  .adjuntos {
    list-style: none;
    padding: 0;
    margin: 0.75rem 0 0;
    display: grid;
    gap: 0.5rem;
  }
  .adjuntos li {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    border: 1px solid var(--d-borde);
    border-radius: 4px;
    padding: 0.5rem 0.75rem;
    background: #fff;
    font-size: 0.8rem;
  }
  .ext {
    font-size: 0.65rem;
    font-weight: 700;
    color: #fff;
    background: var(--d-marino);
    border-radius: 4px;
    padding: 0.3rem 0.4rem;
    min-inline-size: 2.4rem;
    text-align: center;
  }
  .nombre {
    flex: 1;
    display: grid;
    min-inline-size: 0;
    overflow-wrap: anywhere;
  }
  .nombre small {
    color: var(--d-suave);
  }
  .quitar {
    border: 0;
    background: transparent;
    color: #8c1d16;
    cursor: pointer;
    inline-size: 2rem;
    block-size: 2rem;
    border-radius: 50%;
  }
  .quitar:hover {
    background: #fdeceb;
  }
  .pie {
    display: flex;
    justify-content: flex-end;
    padding: 0.9rem 1rem;
    background: #f5f6fa;
    border-block-start: 1px solid var(--d-borde);
  }
  .enviar {
    font: inherit;
    font-size: 0.82rem;
    font-weight: 600;
    color: #fff;
    background: var(--d-marino);
    border: 0;
    border-radius: 4px;
    padding: 0.65rem 1.1rem;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
  }
  .enviar:hover:not(:disabled) {
    background: #1b2a7a;
  }
  .enviar:disabled {
    opacity: 0.6;
    cursor: not-allowed;
  }
  .enviar:focus-visible {
    outline: 3px solid var(--d-turquesa);
    outline-offset: 2px;
  }
  @media (max-width: 52rem) {
    .rejilla {
      grid-template-columns: 1fr;
    }
    .resumen {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }
  @media (max-width: 30rem) {
    .encabezado-diseno {
      flex-direction: column;
      align-items: flex-start;
    }
    .resumen {
      grid-template-columns: 1fr;
    }
  }
</style>
