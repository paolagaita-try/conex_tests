<script lang="ts">
  /**
   * Pantalla «Validar la solicitud» (`frm_10_validarSolicitud`). Del proyecto (el esqueleto lo escribió el arnés);
   * el contrato y su esquema viven en `generado/` y se regeneran con `tools/arnes.sh generar`.
   */
  import { leerContexto } from '$lib/bonita/contexto';
  import { ejecutarTarea } from '$lib/bonita/cliente';
  import CabeceraCaso from '$lib/preventa/CabeceraCaso.svelte';
  import InformacionDelCaso from '$lib/preventa/InformacionDelCaso.svelte';
  import NotaRica from '$lib/preventa/NotaRica.svelte';
  import {
    ETAPAS_TICKET,
    estadoMostrado,
    marcarEnValidacion,
    valor,
    precargar,
    SinTarea,
    TareaCompletada,
    type Precarga,
    type RespuestaEnValidacion,
  } from '$lib/preventa/contexto';
  import EstadoDeEntrada from '$lib/preventa/EstadoDeEntrada.svelte';
  import AcuseFlotante from '$lib/preventa/AcuseFlotante.svelte';
  import { CAMPOS, ENTRADAS, type CuerpoDelContrato } from './generado/contrato';
  import { TEXTOS } from './textos';
  import { CONCEPTOS_VIABLE, CONCEPTO_CON_CONDICIONES, CONCEPTO_FIJADO, erroresDePantalla } from './validacion';

  interface Props {
    /** Envía el cuerpo del contrato al motor; las pruebas inyectan un doble. */
    enviar?: (cuerpo: CuerpoDelContrato) => Promise<unknown>;
    /** Carga el caso y la precarga de HubSpot; las pruebas inyectan un doble. */
    cargar?: () => Promise<Precarga>;
    /** Pasa el ticket a «En validación» al pulsar «Iniciar validación» (1.7); las pruebas inyectan un doble. */
    marcar?: (ticketId: string) => Promise<RespuestaEnValidacion>;
  }

  const contexto = leerContexto();

  async function alMotor(cuerpo: CuerpoDelContrato): Promise<unknown> {
    if (!contexto.idTarea) throw new Error(TEXTOS.sinContexto);
    return ejecutarTarea(contexto.idTarea, { ...cuerpo });
  }

  const { enviar = alMotor, cargar = () => precargar(contexto), marcar = marcarEnValidacion }: Props = $props();

  let datos = $state<Precarga | null>(null);
  let falloLectura = $state<string | null>(null);
  /** Sin tarea que trabajar (dirección general) o tarea ya enviada: no es un error, se explica y se guía. */
  let entrada = $state<'sinTarea' | 'completada' | null>(null);
  /** Stage al que lleva el proceso el ticket tras enviar cada resultado (bpmn.md: 11, 12 y 13). */
  const ETAPA_TRAS_ENVIAR: Record<string, string> = { viable: '3', bloqueado: '1425810257', no_viable: '4' };
  /** Estado refrescado tras `enValidacion`; `null` mientras tanto (se muestra el real del ticket). */
  let estadoRefrescado = $state<string | null>(null);

  /**
   * «Iniciar validación» (1.7, decisión de la usuaria del 2026-11-30): abrir la tarea solo sirve para mirar; el ticket
   * pasa a «En validación» cuando la consultora pulsa el botón. Mientras el ticket siga en «Solicitud recibida» los
   * campos se ven pero están desactivados. Con el ticket en otro stage (ya iniciada, o de vuelta tras «bloqueado») o
   * sin stage conocido, se trabaja directamente.
   */
  const STAGE_RECIBIDO = '1';
  let porIniciar = $state(false);
  let iniciando = $state(false);
  /** Hora local en que se pulsó el botón en esta pantalla; `null` si la validación ya venía iniciada. */
  let iniciadaA = $state<string | null>(null);
  /** El paso a «En validación» falló: se avisa, se deja trabajar y se reintenta justo antes de enviar. */
  let marcarPendiente = $state(false);

  function stageDe(d: Precarga): string | null {
    const s = d.hubspot.ticket.estado?.id ?? d.hubspot.ticket.properties?.hs_pipeline_stage;
    return typeof s === 'string' && s !== '' ? s : null;
  }

  async function pasarAEnValidacion(d: Precarga): Promise<void> {
    const ticketId = d.hubspot.ticket.id;
    if (!ticketId) return;
    const r = await marcar(ticketId);
    const actual = d.hubspot.ticket.estado;
    estadoRefrescado = actual && actual.id === r.stage ? actual.etiqueta : (ETAPAS_TICKET[r.stage] ?? null);
  }

  async function iniciarValidacion(): Promise<void> {
    if (!datos || iniciando) return;
    iniciando = true;
    try {
      await pasarAEnValidacion(datos);
      marcarPendiente = false;
    } catch {
      marcarPendiente = true;
    } finally {
      iniciando = false;
      porIniciar = false;
      iniciadaA = new Date().toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' });
      // El foco pasa al primer campo que ahora se puede llenar.
      queueMicrotask(() => document.getElementById('campo-resultado')?.focus());
    }
  }

  cargar().then(
    (d) => {
      datos = d;
      porIniciar = stageDe(d) === STAGE_RECIBIDO && !!d.hubspot.ticket.id;
    },
    (e: unknown) => {
      if (e instanceof SinTarea) entrada = 'sinTarea';
      else if (e instanceof TareaCompletada) entrada = 'completada';
      else falloLectura = e instanceof Error ? e.message : TEXTOS.errorGenerico;
    },
  );

  /** Texto del aviso flotante al enviar, por resultado (diseño definitivo). */
  const AVISOS: Record<string, string> = {
    viable: 'Solicitud validada · pasa a Diseño de la propuesta',
    bloqueado: 'Ticket en espera de información del lead',
    no_viable: 'Ticket cerrado por viabilidad',
  };

  const OPCIONES = [
    { valor: 'viable', titulo: 'Viable', icono: '✓', explica: 'La solicitud pasa a Diseño de la propuesta.' },
    { valor: 'bloqueado', titulo: 'Bloqueado', icono: '⏸', explica: 'El ticket queda «En espera información del lead» hasta que llegue lo que falta.' },
    { valor: 'no_viable', titulo: 'No viable', icono: '✕', explica: 'El ticket se cierra como «cerrado por viabilidad».' },
  ] as const;

  let resultado = $state<string | null>(null);
  let conceptoViabilidad = $state('');
  let notaValidacion = $state('');
  let supuestos = $state('');
  let errores = $state<Record<string, string>>({});
  let estado = $state<'ocioso' | 'enviando' | 'enviado' | 'error'>('ocioso');
  let fallo = $state<string | null>(null);

  /** Con «bloqueado» o «no viable» el concepto lo fija el proceso: no hay selector y el input va vacío. */
  const conceptoFijado = $derived(resultado !== null ? (CONCEPTO_FIJADO[resultado] ?? null) : null);
  const conCondiciones = $derived(resultado === 'viable' && conceptoViabilidad === CONCEPTO_CON_CONDICIONES);

  /** Al cambiar de resultado se limpia el concepto: solo «viable» lo elige la consultora. */
  function alCambiarResultado(): void {
    if (resultado !== 'viable') conceptoViabilidad = '';
  }
  const etiqueta = (ruta: string) => CAMPOS.find((c) => c.ruta === ruta)?.etiqueta ?? ruta;
  /**
   * Desde la 1.4 el input `conceptoViabilidad` no tiene destino directo (lo lee la operación
   * `op_10_validarSolicitud.conceptoViabilidad`) y el generador no lo pone en `CAMPOS`: la etiqueta va aquí.
   */
  const ETIQUETA_CONCEPTO = 'Concepto de viabilidad';

  function cuerpo(): CuerpoDelContrato {
    const t = (v: string) => (v.trim() === '' ? null : v.trim());
    return {
      resultado,
      conceptoViabilidad: resultado === 'viable' ? t(conceptoViabilidad) : null,
      notaValidacion: t(notaValidacion),
      supuestos: t(supuestos),
    };
  }

  async function alEnviar(evento: SubmitEvent): Promise<void> {
    evento.preventDefault();
    if (!datos) return;
    const c = cuerpo();
    errores = erroresDePantalla(c);
    if (Object.keys(errores).length > 0) {
      document.getElementById(`campo-${Object.keys(errores)[0]}`)?.focus();
      return;
    }
    estado = 'enviando';
    fallo = null;
    // Si «Iniciar validación» no pudo mover el ticket, se reintenta ahora para que pase por «En validación».
    if (marcarPendiente) await pasarAEnValidacion(datos).then(() => (marcarPendiente = false), () => undefined);
    try {
      await enviar(c);
      estado = 'enviado';
      // El proceso mueve el ticket según el resultado: ESTADO no se queda en «En validación».
      estadoRefrescado = ETAPAS_TICKET[ETAPA_TRAS_ENVIAR[c.resultado ?? ''] ?? ''] ?? estadoRefrescado;
    } catch (e) {
      estado = 'error';
      fallo = e instanceof Error ? e.message : TEXTOS.errorGenerico;
    }
  }
</script>

<main class="ds-pagina" data-formulario="tarea" data-entradas={ENTRADAS.join(',')}>
  {#if entrada}
    <EstadoDeEntrada motivo={entrada} />
  {:else if estado === 'enviado'}
    <AcuseFlotante mensaje={AVISOS[resultado ?? ''] ?? 'Validación enviada'} />
    <EstadoDeEntrada
      motivo="enviada"
      titulo="Validación enviada"
      detalle={`${OPCIONES.find((o) => o.valor === resultado)?.explica ?? ''} Lo que registraste quedó en el caso y en HubSpot.`}
      estado={estadoRefrescado}
    />
  {:else}
    <CabeceraCaso
      pantalla={TEXTOS.titulo}
      etapa="Validación"
      hubspot={datos?.hubspot ?? null}
      caso={datos?.caso ?? null}
      estado={estadoRefrescado ?? estadoMostrado(datos?.hubspot, valor(datos?.caso.estado ?? 'Validación'))}
    />

    <div class="ds-columnas">
      <div class="ds-lateral">
        <InformacionDelCaso hubspot={datos?.hubspot ?? null} fallo={falloLectura} estadoTicket={estadoRefrescado} />
      </div>

      <section class="ds-principal ds-tarjeta" aria-labelledby="titulo-validacion">
        <form onsubmit={alEnviar} novalidate>
          <div class="ds-tarjeta__cabeza ds-tarjeta__cabeza--formulario">
            <div>
              <h2 id="titulo-validacion">Validación de la solicitud</h2>
              <span class="ds-tarjeta__sub">Los campos con <span class="ds-requerido">*</span> son obligatorios</span>
            </div>
          </div>

          <div class="ds-tarjeta__cuerpo">
            {#if estado === 'error'}
              <div class="ds-aviso ds-aviso--error" role="alert"><strong>{TEXTOS.error}</strong>{fallo}</div>
            {/if}
            {#if falloLectura}
              <p class="ds-aviso ds-aviso--info">{TEXTOS.sinDatosNoSeEnvia}</p>
            {/if}

            {#if porIniciar}
              <div class="inicio" data-testid="iniciar-validacion">
                <span class="inicio__icono" aria-hidden="true">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10" /><path d="M12 16v-4" /><path d="M12 8h.01" /></svg>
                </span>
                <div class="inicio__texto">
                  <strong>Aún no has iniciado la validación</strong>
                  <span>
                    Revisa con calma la información del caso. Cuando empieces a gestionarla, pulsa «Iniciar validación»:
                    el ticket pasará a «En validación» en HubSpot y se habilitarán los campos.
                  </span>
                </div>
                <button class="ds-boton inicio__boton" type="button" onclick={iniciarValidacion} disabled={iniciando}>
                  {#if iniciando}<span class="tc-giro" aria-hidden="true"></span>Iniciando…{:else}Iniciar validación{/if}
                </button>
              </div>
            {:else if marcarPendiente}
              <p class="ds-aviso ds-aviso--info" data-testid="validacion-iniciada">
                <strong>Validación iniciada</strong>No se pudo actualizar el estado en HubSpot. Puedes continuar: se
                reintentará al enviar.
              </p>
            {:else if iniciadaA}
              <p class="iniciada" data-testid="validacion-iniciada">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5" /></svg>
                Validación iniciada hoy a las {iniciadaA}
              </p>
            {/if}

            <!-- Sin «Iniciar validación» los campos se ven pero no se pueden usar (el aviso de arriba lo explica). -->
            <fieldset class="campos" disabled={porIniciar}>
            <fieldset
              class="ds-campo resultado"
              class:con-error={!!errores.resultado}
              data-testid="campo-resultado"
              aria-describedby={errores.resultado ? 'error-resultado' : undefined}
            >
              <legend class="ds-etiqueta">{etiqueta('resultado')} <span class="ds-requerido" aria-hidden="true">*</span></legend>
              {#each OPCIONES as o, i (o.valor)}
                <label class="opcion" data-valor={o.valor}>
                  <input
                    class="tc-sr"
                    type="radio"
                    name="resultado"
                    value={o.valor}
                    id={i === 0 ? 'campo-resultado' : undefined}
                    bind:group={resultado}
                    onchange={alCambiarResultado}
                    required
                  />
                  <span class="punto" aria-hidden="true"><span></span></span>
                  <span class="icono" aria-hidden="true">
                    {#if o.valor === 'viable'}
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5" /></svg>
                    {:else if o.valor === 'bloqueado'}
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M9 5v14" /><path d="M15 5v14" /></svg>
                    {:else}
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M18 6 6 18" /><path d="m6 6 12 12" /></svg>
                    {/if}
                  </span>
                  <span class="texto"><strong>{o.titulo}</strong><span>{o.explica}</span></span>
                </label>
              {/each}
              {#if errores.resultado}<p class="ds-error" id="error-resultado">{errores.resultado}</p>{/if}
            </fieldset>

            {#if resultado === 'viable'}
              <div class="ds-campo" data-testid="campo-conceptoViabilidad">
                <label class="ds-etiqueta" for="campo-conceptoViabilidad">
                  {ETIQUETA_CONCEPTO} <span class="ds-requerido" aria-hidden="true">*</span>
                </label>
                <p class="ds-ayuda" id="ayuda-concepto">
                  Se escribe en el Negocio de HubSpot. «Aprobado con Condiciones» pide las condiciones más abajo.
                </p>
                <select
                  id="campo-conceptoViabilidad"
                  class="ds-control selector"
                  bind:value={conceptoViabilidad}
                  aria-required="true"
                  aria-invalid={!!errores.conceptoViabilidad}
                  aria-describedby={errores.conceptoViabilidad ? 'ayuda-concepto error-concepto' : 'ayuda-concepto'}
                >
                  <option value="">Elija un concepto…</option>
                  {#each CONCEPTOS_VIABLE as c (c)}
                    <option value={c}>{c}</option>
                  {/each}
                </select>
                {#if errores.conceptoViabilidad}<p class="ds-error" id="error-concepto">{errores.conceptoViabilidad}</p>{/if}
              </div>
            {:else if conceptoFijado}
              <div class="ds-campo" data-testid="campo-conceptoViabilidad">
                <p class="ds-etiqueta">{ETIQUETA_CONCEPTO}</p>
                <p class="concepto-fijado" data-testid="concepto-fijado">
                  Bonita escribirá en el Negocio de HubSpot: <strong>{conceptoFijado}</strong>
                </p>
              </div>
            {/if}

            <NotaRica
              id="campo-notaValidacion"
              testid="campo-notaValidacion"
              etiqueta={etiqueta('notaValidacion')}
              ayuda="Lo que el equipo necesita saber de esta validación."
              placeholder="Escribe aquí la nota de validación…"
              requerido
              bind:valor={notaValidacion}
              error={errores.notaValidacion}
            />

            <div class="ds-campo" data-testid="campo-supuestos">
              <label class="ds-etiqueta" for="campo-supuestos">
                {#if conCondiciones}Condiciones <span class="ds-requerido" aria-hidden="true">*</span>{:else}Supuestos <span class="ds-opcional">· Opcional</span>{/if}
              </label>
              <p class="ds-ayuda" id="ayuda-supuestos">
                {#if conCondiciones}
                  Obligatorio con «Aprobado con Condiciones»: las condiciones quedan en la nota de HubSpot.
                {:else}
                  Supuestos sobre los que se apoya la validación.
                {/if}
              </p>
              <textarea
                id="campo-supuestos"
                class="ds-control"
                rows="3"
                placeholder={conCondiciones ? 'Escribe aquí las condiciones…' : 'Escribe aquí los supuestos…'}
                bind:value={supuestos}
                aria-required={conCondiciones}
                aria-invalid={!!errores.supuestos}
                aria-describedby={errores.supuestos ? 'ayuda-supuestos error-supuestos' : 'ayuda-supuestos'}
              ></textarea>
              {#if errores.supuestos}<p class="ds-error" id="error-supuestos">{errores.supuestos}</p>{/if}
            </div>
            </fieldset>
          </div>

          <div class="ds-tarjeta__pie">
            <button class="ds-boton" type="submit" disabled={estado === 'enviando' || !datos || porIniciar}>
              {#if estado === 'enviando'}<span class="tc-giro" aria-hidden="true"></span>Enviando…{:else}{TEXTOS.accion}{/if}
            </button>
          </div>
        </form>
      </section>
    </div>
  {/if}
</main>

<style>
  /* «Iniciar validación» (1.7): aviso con la paleta teal del formulario y el botón primario de siempre. */
  .inicio {
    display: flex;
    align-items: center;
    gap: 14px;
    padding: 16px 18px;
    background: var(--ds-teal-suave);
    border: 1px solid var(--ds-teal-borde);
    border-radius: 6px;
  }
  .inicio__icono {
    flex: none;
    width: 36px;
    height: 36px;
    border-radius: 999px;
    background: #fff;
    color: var(--ds-teal-texto);
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .inicio__texto {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 3px;
  }
  .inicio__texto strong {
    font-family: var(--ds-titulo);
    font-size: 14px;
    font-weight: 600;
    color: var(--ds-navy);
  }
  .inicio__texto span {
    font-size: 13.5px;
    line-height: 1.45;
    color: var(--ds-texto-m);
  }
  .inicio__boton {
    flex: none;
    white-space: nowrap;
  }
  @media (max-width: 640px) {
    .inicio {
      flex-wrap: wrap;
    }
    .inicio__boton {
      width: 100%;
    }
  }
  .iniciada {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    align-self: flex-start;
    margin: 0;
    padding: 4px 10px;
    border-radius: 999px;
    background: var(--ds-teal-suave);
    color: var(--ds-teal-texto);
    font-family: var(--ds-titulo);
    font-size: 12.5px;
    font-weight: 600;
  }
  /* Contenedor de los campos: sin marco propio; desactivado, los campos se ven atenuados. */
  .campos {
    margin: 0;
    padding: 0;
    border: 0;
    min-width: 0;
    display: contents;
  }
  .campos:disabled :global(.ds-campo),
  .campos:disabled .resultado {
    opacity: 0.55;
  }
  .campos:disabled .opcion {
    cursor: not-allowed;
  }

  .resultado {
    gap: 8px;
  }
  .resultado legend {
    margin-bottom: 8px;
    border: 0;
  }
  .opcion {
    font-weight: 400;
    margin: 0;
    display: flex;
    align-items: flex-start;
    gap: 14px;
    width: 100%;
    box-sizing: border-box;
    text-align: left;
    padding: 14px 16px;
    background: #fff;
    border: 1px solid var(--ds-borde);
    border-radius: 6px;
    cursor: pointer;
    transition:
      border-color 0.15s,
      background 0.15s,
      box-shadow 0.15s;
  }
  .opcion:hover {
    border-color: var(--ds-teal);
  }
  .con-error .opcion {
    border-color: var(--ds-rojo-borde);
  }
  .punto {
    flex: none;
    margin-top: 2px;
    width: 18px;
    height: 18px;
    border-radius: 999px;
    border: 2px solid var(--ds-borde-control);
    display: flex;
    align-items: center;
    justify-content: center;
    box-sizing: border-box;
  }
  .punto span {
    width: 8px;
    height: 8px;
    border-radius: 999px;
    background: transparent;
  }
  .icono {
    flex: none;
    width: 34px;
    height: 34px;
    border-radius: 999px;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .opcion[data-valor='viable'] .icono {
    background: var(--ds-navy);
    color: #fff;
  }
  .opcion[data-valor='bloqueado'] .icono {
    background: #fef3c7;
    color: var(--ds-ambar-texto);
  }
  .opcion[data-valor='no_viable'] .icono {
    background: #fee2e2;
    color: var(--ds-rojo-texto);
  }
  .texto {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }
  .texto strong {
    font-family: var(--ds-titulo);
    font-size: 14px;
    font-weight: 600;
    line-height: 1.5; /* en el diseño la opción es un <button>: line-height normal */
    color: var(--ds-navy);
  }
  .texto span {
    font-weight: 400;
    font-size: 13.5px;
    line-height: 1.45;
    color: var(--ds-texto-m);
  }
  /* Seleccionada: fondo, borde, anillo y punto del color de la opción (como el diseño). */
  .opcion[data-valor='viable']:has(input:checked) {
    background: var(--ds-teal-suave);
    border-color: var(--ds-teal);
    box-shadow: 0 0 0 3px rgba(0, 161, 154, 0.15);
  }
  .opcion[data-valor='viable']:has(input:checked) .punto {
    border-color: var(--ds-teal);
  }
  .opcion[data-valor='viable']:has(input:checked) .punto span {
    background: var(--ds-teal);
  }
  .opcion[data-valor='bloqueado']:has(input:checked) {
    background: #fffbeb;
    border-color: var(--ds-ambar);
    box-shadow: 0 0 0 3px rgba(245, 158, 11, 0.15);
  }
  .opcion[data-valor='bloqueado']:has(input:checked) .punto {
    border-color: var(--ds-ambar);
  }
  .opcion[data-valor='bloqueado']:has(input:checked) .punto span {
    background: var(--ds-ambar);
  }
  .opcion[data-valor='no_viable']:has(input:checked) {
    background: #fef2f2;
    border-color: var(--ds-rojo);
    box-shadow: 0 0 0 3px rgba(220, 38, 38, 0.12);
  }
  .opcion[data-valor='no_viable']:has(input:checked) .punto {
    border-color: var(--ds-rojo);
  }
  .opcion[data-valor='no_viable']:has(input:checked) .punto span {
    background: var(--ds-rojo);
  }
  .opcion:has(input:focus-visible) {
    outline: 3px solid var(--ds-navy);
    outline-offset: 2px;
  }
  .selector {
    appearance: auto;
  }
  .concepto-fijado {
    margin: 0;
    padding: 10px 14px;
    border-radius: 4px;
    background: var(--ds-teal-suave);
    border: 1px solid var(--ds-teal-borde);
    font-size: 14px;
    color: var(--ds-navy);
  }
</style>
