<script lang="ts">
  /**
   * Pantalla «Diseñar la propuesta» (`frm_20_disenarPropuesta`). Del proyecto (el esqueleto lo escribió el arnés);
   * el contrato y su esquema viven en `generado/` y se regeneran con `tools/arnes.sh generar`.
   *
   * Aspecto del diseño 1.7 (panel del portal): cabecera del caso, resultado de la validación previa, «Información del
   * caso» y la tarjeta «Diseño de la propuesta» en una sola columna. Los campos, textos y reglas son los reales de
   * frm20 (tres enlaces, nota opcional y adjuntos), no las opciones «Propuesta lista / Bloqueado» del diseño; y no hay
   * paso «Iniciar diseño»: el proceso ya deja el ticket en «Asignado / En diseño».
   */
  import PantallaDeCarga from '$lib/preventa/PantallaDeCarga.svelte';
  import { leerContexto } from '$lib/bonita/contexto';
  import { ejecutarTarea } from '$lib/bonita/cliente';
  import { subirArchivo, type ArchivoSubido } from '$lib/bonita/archivos';
  import InformacionDelCaso from '$lib/preventa/InformacionDelCaso.svelte';
  import NotaRica from '$lib/preventa/NotaRica.svelte';
  import CabeceraCaso from '$lib/preventa/CabeceraCaso.svelte';
  import { esUrl, ETAPAS_TICKET, estadoMostrado, precargar, valor, SinTarea, TareaCompletada, type Precarga } from '$lib/preventa/contexto';
  import EstadoDeEntrada from '$lib/preventa/EstadoDeEntrada.svelte';
  import AcuseFlotante from '$lib/preventa/AcuseFlotante.svelte';
  import AvisoEnviado from '$lib/preventa/AvisoEnviado.svelte';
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

  const enviado = $derived(estado === 'enviado');
  /** Stage en que deja el proceso el ticket al enviar la propuesta («Entregado a ventas»). */
  const ESTADO_TRAS_ENVIAR = ETAPAS_TICKET['1425810258'];

  const etiqueta = (ruta: string) => CAMPOS.find((c) => c.ruta === ruta)?.etiqueta ?? ruta;
  const ENLACES = [
    { ruta: 'urlPptaPreventa', ayuda: 'Presentación de la propuesta (Google Slides, PowerPoint en línea…).' },
    { ruta: 'linkRepoPreventa', ayuda: 'Carpeta o repositorio con todo el material de la preventa.' },
  ] as const;
  const enlaces: Record<string, string> = $derived({ urlPptaPreventa, linkRepoPreventa });
  /** Contador «N de 3 enlaces» de la cabecera de la tarjeta: cuenta los enlaces ya válidos. */
  const enlacesValidos = $derived([valoracionOperaciones, urlPptaPreventa, linkRepoPreventa].filter((v) => esUrl(v)).length);

  // Resultado de la validación previa (frm10), leído del caso.
  const resultadoPrevio = $derived(String(datos?.caso.resultadoValidacion ?? ''));
  const conCondiciones = $derived(datos?.caso.conceptoViabilidad === 'Aprobado con Condiciones');
  const RESULTADOS: Record<string, string> = { viable: 'Viable', bloqueado: 'Bloqueado', no_viable: 'No viable' };

  function agregar(lista: FileList | File[] | null | undefined): void {
    if (!lista || enviado) return;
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
    if (!datos || enviado) return;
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

<main class="ds-pagina" data-formulario="tarea" data-entradas={ENTRADAS.join(',')}>
  {#if !datos && !falloLectura && !entrada}
    <PantallaDeCarga />
  {:else if entrada}
    <EstadoDeEntrada motivo={entrada} />
  {:else}
    {#if enviado}<AcuseFlotante mensaje="Propuesta enviada al comercial" />{/if}

    <!-- Enviada: sin la cabecera del caso, solo la vista «enviado» centrada (decisión de la usuaria, 2026-12-01). -->
    {#if !enviado}
      <CabeceraCaso
        pantalla={TEXTOS.titulo}
        etapa="Diseño"
        {enviado}
        hubspot={datos?.hubspot ?? null}
        caso={datos?.caso ?? null}
        estado={enviado ? ESTADO_TRAS_ENVIAR : estadoMostrado(datos?.hubspot, 'Validada')}
        tono={enviado ? 'hecho' : 'curso'}
      />
    {/if}

    {#if enviado}
      <!-- Enviada: la vista «enviado» sustituye a la información y al formulario (decisión de la usuaria, 2026-12-01). -->
      <AvisoEnviado
        titulo="Enviado · Propuesta entregada"
        detalle="Los artefactos quedaron en el caso y en el Negocio de HubSpot, y el ticket pasó a «Entregado a ventas». Ahora te llega la tarea «Registrar el cierre», para registrar el link del video y el de la documentación."
      />
    {:else}
    {#if datos?.caso}
      <section class="ds-tarjeta validacion" aria-labelledby="titulo-validacion-previa">
        <div class="ds-tarjeta__cabeza">
          <h2 id="titulo-validacion-previa">Resultado de la validación</h2>
          <span class="sello" data-resultado={resultadoPrevio}
            >{#if resultadoPrevio === 'viable'}<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5 9-10" /></svg>{/if}{RESULTADOS[resultadoPrevio] ?? valor(resultadoPrevio)}</span
          >
        </div>
        <dl class="previa">
          <div>
            <dt>Concepto</dt>
            <dd>{valor(datos.caso.conceptoViabilidad)}</dd>
          </div>
          <div>
            <dt>{conCondiciones ? 'Condiciones' : 'Supuestos'}</dt>
            {#if (datos.caso.supuestos ?? '').toString().trim()}
              <dd>{valor(datos.caso.supuestos)}</dd>
            {:else}
              <dd class="vacio">Sin {conCondiciones ? 'condiciones' : 'supuestos'} registrados</dd>
            {/if}
          </div>
          <div>
            <dt>Nota</dt>
            <dd>{valor(datos.caso.notaValidacion)}</dd>
          </div>
        </dl>
      </section>
    {/if}

    <InformacionDelCaso hubspot={datos?.hubspot ?? null} fallo={falloLectura} estadoTicket={enviado ? ESTADO_TRAS_ENVIAR : null} />

    <section class="ds-tarjeta" aria-labelledby="titulo-propuesta">
      <form onsubmit={alEnviar} novalidate>
        <div class="ds-tarjeta__cabeza ds-tarjeta__cabeza--formulario">
          <div>
            <h2 id="titulo-propuesta">Diseño de la propuesta</h2>
            <p class="ds-tarjeta__sub">Los campos con * son obligatorios</p>
          </div>
          <span class="contador" aria-live="polite">{enlacesValidos} de 3 enlaces</span>
        </div>

        <div class="ds-tarjeta__cuerpo">
          {#if estado === 'error'}
            <div class="ds-aviso ds-aviso--error" role="alert"><strong>{TEXTOS.error}</strong>{fallo}</div>
          {/if}
          {#if falloLectura}
            <p class="ds-aviso ds-aviso--aviso">{TEXTOS.sinDatosNoSeEnvia}</p>
          {/if}

          <!-- Ya enviada, los campos se ven atenuados y no se pueden usar. -->
          <fieldset class="ds-campos" disabled={enviado}>
            <div class="ds-campo" data-testid="campo-valoracionOperaciones">
              <label class="ds-etiqueta" for="campo-valoracionOperaciones">{etiqueta('valoracionOperaciones')} <span class="ds-requerido" aria-hidden="true">*</span></label>
              <p class="ds-ayuda" id="ayuda-valoracion">
                Enlace al documento con el esfuerzo, el equipo y los riesgos operativos estimados para la solución.
              </p>
              <div class="url" class:lleno={valoracionOperaciones.trim() !== ''} class:invalida={!!errores.valoracionOperaciones}>
                {@render iconoEnlace()}
                <input
                  id="campo-valoracionOperaciones"
                  class="ds-control"
                  type="url"
                  inputmode="url"
                  placeholder="https://"
                  bind:value={valoracionOperaciones}
                  aria-required="true"
                  aria-invalid={!!errores.valoracionOperaciones}
                  aria-describedby={errores.valoracionOperaciones ? 'ayuda-valoracion error-valoracion' : 'ayuda-valoracion'}
                />
              </div>
              {#if errores.valoracionOperaciones}<p class="ds-error" id="error-valoracion">{errores.valoracionOperaciones}</p>{/if}
            </div>

            {#each ENLACES as e (e.ruta)}
              <div class="ds-campo" data-testid={`campo-${e.ruta}`}>
                <label class="ds-etiqueta" for={`campo-${e.ruta}`}>{etiqueta(e.ruta)} <span class="ds-requerido" aria-hidden="true">*</span></label>
                <p class="ds-ayuda" id={`ayuda-${e.ruta}`}>{e.ayuda}</p>
                <div class="url" class:lleno={(enlaces[e.ruta] ?? '').trim() !== ''} class:invalida={!!errores[e.ruta]}>
                  {@render iconoEnlace()}
                  {#if e.ruta === 'urlPptaPreventa'}
                    <input id="campo-urlPptaPreventa" class="ds-control" type="url" inputmode="url" placeholder="https://"
                      bind:value={urlPptaPreventa} aria-required="true" aria-invalid={!!errores.urlPptaPreventa}
                      aria-describedby={errores.urlPptaPreventa ? 'ayuda-urlPptaPreventa error-urlPptaPreventa' : 'ayuda-urlPptaPreventa'} />
                  {:else}
                    <input id="campo-linkRepoPreventa" class="ds-control" type="url" inputmode="url" placeholder="https://"
                      bind:value={linkRepoPreventa} aria-required="true" aria-invalid={!!errores.linkRepoPreventa}
                      aria-describedby={errores.linkRepoPreventa ? 'ayuda-linkRepoPreventa error-linkRepoPreventa' : 'ayuda-linkRepoPreventa'} />
                  {/if}
                </div>
                {#if errores[e.ruta]}<p class="ds-error" id={`error-${e.ruta}`}>{errores[e.ruta]}</p>{/if}
              </div>
            {/each}

            <NotaRica id="campo-notaPropuesta" testid="campo-notaPropuesta" etiqueta={etiqueta('notaPropuesta')} opcional
              ayuda="Contexto para el comercial: alcance, supuestos, próximos pasos."
              placeholder="Escribe aquí la nota para el comercial…" bind:valor={notaPropuesta} />

            <div class="ds-campo" data-testid="campo-adjuntos">
              <span class="ds-etiqueta" id="etiqueta-adjuntos">{etiqueta('adjuntos')} <span class="ds-opcional">· Opcional</span></span>
              <!-- svelte-ignore a11y_no_static_element_interactions, a11y_click_events_have_key_events -->
              <div
                class="zona"
                class:activa={arrastrando}
                onclick={() => selector?.click()}
                ondragover={(e) => { e.preventDefault(); if (!enviado) arrastrando = true; }}
                ondragleave={() => (arrastrando = false)}
                ondrop={soltar}
              >
                <span class="subir" aria-hidden="true"
                  ><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><path d="m17 8-5-5-5 5" /><path d="M12 3v12" /></svg></span
                >
                <p>
                  <span class="fuerte">Arrastre y suelte los archivos aquí</span> o
                  <button type="button" class="enlace" onclick={(e) => { e.stopPropagation(); selector?.click(); }} aria-describedby="etiqueta-adjuntos">elija archivos</button>
                </p>
                <input id="campo-adjuntos" class="tc-sr" type="file" multiple bind:this={selector} tabindex="-1"
                  aria-labelledby="etiqueta-adjuntos" onclick={(e) => e.stopPropagation()} onchange={(e) => agregar((e.currentTarget as HTMLInputElement).files)} />
              </div>
              {#if archivos.length > 0}
                <ul class="adjuntos" aria-label="Archivos adjuntos">
                  {#each archivos as a, i (a.name + a.size)}
                    <li>
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z" /><path d="M14 2v4a2 2 0 0 0 2 2h4" /></svg>
                      <span class="nombre">{a.name}</span>
                      <span class="tamano">{tamano(a.size)}</span>
                      <button type="button" class="quitar" title="Quitar" onclick={() => quitar(i)} aria-label={`Quitar ${a.name}`}
                        ><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12" /></svg></button
                      >
                    </li>
                  {/each}
                </ul>
              {/if}
            </div>
          </fieldset>
        </div>

        <div class="ds-tarjeta__pie">
          <button class="ds-boton" type="submit" disabled={estado === 'enviando' || !datos || enviado}>
            {#if estado === 'enviando'}<span class="tc-giro" aria-hidden="true"></span>Enviando…{:else}{TEXTOS.accion}{/if}
          </button>
        </div>
      </form>
    </section>
    {/if}
  {/if}
</main>

{#snippet iconoEnlace()}
  <svg class="icono-enlace" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"
    ><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" /><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" /></svg
  >
{/snippet}

<style>
  /* Resultado de la validación previa: pastilla del resultado y rejilla como la de «Información del caso». */
  .sello {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 26px;
    padding: 0 11px;
    border-radius: 999px;
    border: 1px solid var(--ds-borde);
    background: var(--ds-fondo);
    color: var(--ds-texto);
    font-family: var(--ds-titulo);
    font-size: 12px;
    font-weight: 600;
    white-space: nowrap;
  }
  .sello[data-resultado='viable'] {
    background: var(--ds-verde-fondo);
    border-color: var(--ds-verde-borde);
    color: var(--ds-verde-texto);
  }
  .sello[data-resultado='bloqueado'] {
    background: var(--ds-ambar-fondo);
    border-color: var(--ds-ambar-borde);
    color: var(--ds-ambar-texto);
  }
  .sello[data-resultado='no_viable'] {
    background: var(--ds-rojo-fondo);
    border-color: var(--ds-rojo-borde);
    color: var(--ds-rojo-texto);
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
  /* Concepto, supuestos y nota en una sola fila (antes la nota iba a todo el ancho y la tarjeta se veía vacía). */
  .previa .vacio {
    color: var(--ds-texto-m);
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
    white-space: pre-line;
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

  /* Adjuntos: zona de arrastre punteada y lista de archivos. */
  .zona {
    border: 1.5px dashed var(--ds-borde-control);
    background: var(--ds-fondo);
    border-radius: 12px;
    padding: 22px 18px;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 10px;
    cursor: pointer;
    text-align: center;
    transition:
      background 0.15s,
      border-color 0.15s;
  }
  .zona:hover {
    border-color: var(--ds-primario);
  }
  .zona.activa {
    border-color: var(--ds-primario);
    background: var(--ds-rosa-suave);
  }
  .ds-campos:disabled .zona {
    cursor: not-allowed;
  }
  .subir {
    width: 40px;
    height: 40px;
    border-radius: 50%;
    background: var(--ds-rosa);
    color: var(--ds-primario);
    display: grid;
    place-items: center;
  }
  .zona p {
    margin: 0;
    font-size: 14px;
    color: var(--ds-tinta);
  }
  .zona .fuerte {
    font-weight: 600;
  }
  .enlace {
    font: inherit;
    margin: 0;
    padding: 0;
    border: 0;
    background: none;
    color: var(--ds-primario);
    font-weight: 600;
    text-decoration: underline;
    cursor: pointer;
  }
  .enlace:focus-visible {
    outline: 2px solid var(--ds-primario);
    outline-offset: 2px;
  }
  .adjuntos {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .adjuntos li {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 8px 10px 8px 12px;
    border: 1px solid var(--ds-borde);
    border-radius: 10px;
    background: #fff;
    color: var(--ds-primario);
  }
  .adjuntos .nombre {
    flex: 1;
    min-width: 0;
    font-size: 13.5px;
    color: var(--ds-tinta);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .adjuntos .tamano {
    font-size: 12px;
    color: var(--ds-texto-m);
  }
  .quitar {
    width: 28px;
    height: 28px;
    margin: 0;
    padding: 0;
    border: 0;
    border-radius: 8px;
    background: transparent;
    color: var(--ds-texto-m);
    cursor: pointer;
    display: grid;
    place-items: center;
  }
  .quitar:hover:not(:disabled) {
    background: var(--ds-rojo-fondo);
    color: var(--ds-rojo-texto);
  }
  .quitar:focus-visible {
    outline: 2px solid var(--ds-primario);
    outline-offset: 1px;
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
