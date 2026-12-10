<script lang="ts">
  /**
   * Pantalla «Validar la solicitud» (`frm_10_validarSolicitud`). Del proyecto (el esqueleto lo escribió el arnés);
   * el contrato y su esquema viven en `generado/` y se regeneran con `tools/arnes.sh generar`.
   *
   * Aspecto del diseño 1.7 (panel del portal): cabecera del caso, «Información del caso» y la tarjeta «Validación de la
   * solicitud» en una sola columna. Tras enviar, la pantalla se queda con la pastilla «Enviado», el estado nuevo del
   * ticket y el aviso verde «Enviado · <resultado>»; los campos quedan atenuados y sin uso.
   */
  import PantallaDeCarga from '$lib/preventa/PantallaDeCarga.svelte';
  import Desplegable from '$lib/ui/Desplegable.svelte';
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
    type TonoEstado,
  } from '$lib/preventa/contexto';
  import EstadoDeEntrada from '$lib/preventa/EstadoDeEntrada.svelte';
  import AcuseFlotante from '$lib/preventa/AcuseFlotante.svelte';
  import AvisoEnviado from '$lib/preventa/AvisoEnviado.svelte';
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

  /** Texto del aviso flotante al enviar, por resultado. */
  const AVISOS: Record<string, string> = {
    viable: 'Solicitud validada · pasa a Diseño de la propuesta',
    bloqueado: 'Ticket en espera de información del lead',
    no_viable: 'Ticket cerrado por viabilidad',
  };

  /** Los tres resultados, con el icono y los colores del diseño (verde, ámbar y rojo). */
  const OPCIONES = [
    { valor: 'viable', titulo: 'Viable', trazo: 'm5 12 5 5 9-10', explica: 'La solicitud pasa a Diseño de la propuesta.' },
    { valor: 'bloqueado', titulo: 'Bloqueado', trazo: 'M10 6v12M14 6v12', explica: 'El ticket queda «En espera información del lead» hasta que llegue lo que falta.' },
    { valor: 'no_viable', titulo: 'No viable', trazo: 'M18 6 6 18M6 6l12 12', explica: 'El ticket se cierra como «cerrado por viabilidad».' },
  ] as const;

  let resultado = $state<string | null>(null);
  let conceptoViabilidad = $state('');
  let notaValidacion = $state('');
  let supuestos = $state('');
  let errores = $state<Record<string, string>>({});
  let estado = $state<'ocioso' | 'enviando' | 'enviado' | 'error'>('ocioso');
  let fallo = $state<string | null>(null);

  const enviado = $derived(estado === 'enviado');
  /** Los campos se usan solo con la validación iniciada y mientras no se haya enviado. */
  const editable = $derived(!porIniciar && !enviado);
  const tono = $derived<TonoEstado>(enviado ? 'hecho' : porIniciar ? 'pendiente' : 'curso');
  const elegida = $derived(OPCIONES.find((o) => o.valor === resultado) ?? null);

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
    if (!datos || !editable) return;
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
  {#if !datos && !falloLectura && !entrada}
    <PantallaDeCarga />
  {:else if entrada}
    <EstadoDeEntrada motivo={entrada} />
  {:else}
    {#if enviado}<AcuseFlotante mensaje={AVISOS[resultado ?? ''] ?? 'Validación enviada'} />{/if}

    <!-- Enviada: sin la cabecera del caso, solo la vista «enviado» centrada (decisión de la usuaria, 2026-12-01). -->
    {#if !enviado}
      <CabeceraCaso
        pantalla={TEXTOS.titulo}
        etapa="Validación"
        {enviado}
        hubspot={datos?.hubspot ?? null}
        caso={datos?.caso ?? null}
        estado={estadoRefrescado ?? estadoMostrado(datos?.hubspot, valor(datos?.caso.estado ?? 'Validación'))}
        {tono}
      />
    {/if}

    {#if enviado}
      <!-- Enviada: la vista «enviado» sustituye a la información y al formulario (decisión de la usuaria, 2026-12-01). -->
      <AvisoEnviado
        titulo={`Enviado · ${elegida?.titulo ?? ''}`}
        detalle={`${elegida?.explica ?? ''} Lo que registraste quedó en el caso y en HubSpot.`}
      />
    {:else}
    <InformacionDelCaso hubspot={datos?.hubspot ?? null} fallo={falloLectura} estadoTicket={estadoRefrescado} />

    <section class="ds-tarjeta" aria-labelledby="titulo-validacion">
      <form onsubmit={alEnviar} novalidate>
        <div class="ds-tarjeta__cabeza ds-tarjeta__cabeza--formulario">
          <div>
            <h2 id="titulo-validacion">Validación de la solicitud</h2>
            <p class="ds-tarjeta__sub">Los campos con * son obligatorios</p>
          </div>
        </div>

        <div class="ds-tarjeta__cuerpo">
          {#if estado === 'error'}
            <div class="ds-aviso ds-aviso--error" role="alert"><strong>{TEXTOS.error}</strong>{fallo}</div>
          {/if}
          {#if falloLectura}
            <p class="ds-aviso ds-aviso--aviso">{TEXTOS.sinDatosNoSeEnvia}</p>
          {/if}

          {#if porIniciar}
            <div class="inicio" data-testid="iniciar-validacion">
              <span class="inicio__icono" aria-hidden="true">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9" /><path d="M12 16v-4M12 8h.01" /></svg>
              </span>
              <div class="inicio__texto">
                <strong>Aún no has iniciado la validación</strong>
                <span>Revisa la información del caso. Al pulsar «Iniciar validación» el ticket pasa a «En validación» en HubSpot.</span>
              </div>
              <button class="ds-boton inicio__boton" type="button" onclick={iniciarValidacion} disabled={iniciando}>
                {#if iniciando}<span class="tc-giro" aria-hidden="true"></span>Iniciando…{:else}Iniciar validación{/if}
              </button>
            </div>
          {:else if marcarPendiente}
            <p class="ds-aviso ds-aviso--aviso" data-testid="validacion-iniciada">
              <strong>Validación iniciada</strong>No se pudo actualizar el estado en HubSpot. Puedes continuar: se
              reintentará al enviar.
            </p>
          {:else if iniciadaA}
            <p class="iniciada" data-testid="validacion-iniciada">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5 9-10" /></svg>
              Validación iniciada hoy a las {iniciadaA}
            </p>
          {/if}

          <!-- Sin «Iniciar validación», o ya enviada, los campos se ven atenuados y no se pueden usar. -->
          <fieldset class="ds-campos" disabled={!editable}>
            <fieldset
              class="ds-campo resultado"
              class:con-error={!!errores.resultado}
              data-testid="campo-resultado"
              role="radiogroup"
              aria-required="true"
              aria-describedby={errores.resultado ? 'error-resultado' : undefined}
            >
              <legend class="ds-etiqueta">{etiqueta('resultado')} <span class="ds-requerido" aria-hidden="true">*</span></legend>
              <div class="opciones">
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
                    <span class="radio" aria-hidden="true"><span></span></span>
                    <span class="icono" aria-hidden="true"
                      ><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"
                        ><path d={o.trazo} /></svg
                      ></span
                    >
                    <span class="texto"><strong>{o.titulo}</strong><span>{o.explica}</span></span>
                  </label>
                {/each}
              </div>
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
                <Desplegable
                  id="campo-conceptoViabilidad"
                  clase="ds-control selector"
                  bind:valor={conceptoViabilidad}
                  vacio="Elija un concepto…"
                  opciones={[{ valor: '', etiqueta: 'Elija un concepto…' }, ...CONCEPTOS_VIABLE.map((c) => ({ valor: c, etiqueta: c }))]}
                  obligatorio
                  invalido={!!errores.conceptoViabilidad}
                  describidoPor={errores.conceptoViabilidad ? 'ayuda-concepto error-concepto' : 'ayuda-concepto'}
                />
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
              ayuda="Lo que el equipo necesita saber."
              placeholder="Escribe aquí la nota…"
              requerido
              bind:valor={notaValidacion}
              error={errores.notaValidacion}
            />

            <div class="ds-campo" data-testid="campo-supuestos">
              <label class="ds-etiqueta" for="campo-supuestos">
                {#if conCondiciones}Condiciones <span class="ds-requerido" aria-hidden="true">*</span>{:else}Supuestos <span class="ds-opcional">· Opcional</span>{/if}
              </label>
              {#if conCondiciones}
                <p class="ds-ayuda" id="ayuda-supuestos">
                  Obligatorio con «Aprobado con Condiciones»: las condiciones quedan en la nota de HubSpot.
                </p>
              {/if}
              <textarea
                id="campo-supuestos"
                class="ds-control"
                rows="3"
                placeholder={conCondiciones ? 'Escribe aquí las condiciones…' : 'Escribe aquí los supuestos…'}
                bind:value={supuestos}
                aria-required={conCondiciones}
                aria-invalid={!!errores.supuestos}
                aria-describedby={[conCondiciones ? 'ayuda-supuestos' : '', errores.supuestos ? 'error-supuestos' : ''].filter(Boolean).join(' ') ||
                  undefined}
              ></textarea>
              {#if errores.supuestos}<p class="ds-error" id="error-supuestos">{errores.supuestos}</p>{/if}
            </div>
          </fieldset>
        </div>

        <div class="ds-tarjeta__pie">
          <button class="ds-boton" type="submit" disabled={estado === 'enviando' || !datos || !editable}>
            {#if estado === 'enviando'}<span class="tc-giro" aria-hidden="true"></span>Enviando…{:else}{TEXTOS.accion}{/if}
          </button>
        </div>
      </form>
    </section>
    {/if}
  {/if}
</main>

<style>
  /* «Iniciar validación»: aviso rosa con el icono en círculo blanco y el botón de acción a la derecha. */
  .inicio {
    display: flex;
    align-items: center;
    gap: 14px;
    flex-wrap: wrap;
    padding: 16px;
    border-radius: 14px;
    background: var(--ds-rosa-suave);
    border: 1px solid var(--ds-rosa-borde);
  }
  .inicio__icono {
    flex: none;
    width: 32px;
    height: 32px;
    border-radius: 50%;
    background: #fff;
    color: var(--ds-primario);
    display: grid;
    place-items: center;
  }
  .inicio__texto {
    flex: 1 1 220px;
    min-width: 0;
    display: flex;
    flex-direction: column;
  }
  .inicio__texto strong {
    font-family: var(--ds-titulo);
    font-size: 14px;
    font-weight: 600;
    line-height: 1.45;
    color: var(--ds-tinta);
  }
  .inicio__texto span {
    font-size: 13px;
    line-height: 1.5;
    color: var(--ds-texto);
  }
  .inicio__boton {
    flex: none;
    padding: 0 18px;
  }
  .iniciada {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    align-self: flex-start;
    margin: 0;
    height: 28px;
    padding: 0 12px;
    border-radius: 999px;
    border: 1px solid var(--ds-rosa-borde);
    background: var(--ds-rosa-suave);
    color: var(--ds-primario);
    font-family: var(--ds-titulo);
    font-size: 12px;
    font-weight: 600;
  }

  /* Resultado: tarjetas-opción con el radio, el icono en círculo de color y título + descripción. */
  .resultado legend {
    margin-bottom: 2px;
  }
  .opciones {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .opcion {
    position: relative;
    display: flex;
    align-items: center;
    gap: 14px;
    width: 100%;
    max-width: 100%;
    margin: 0;
    padding: 12px 14px;
    text-align: left;
    background: #fff;
    border: 1px solid var(--ds-borde);
    border-radius: 12px;
    cursor: pointer;
    font-weight: 400;
    transition:
      border-color 0.15s var(--ds-ease),
      background 0.15s var(--ds-ease);
  }
  .opcion:hover {
    border-color: var(--ds-rosa-hover);
  }
  .con-error .opcion {
    border-color: var(--ds-rojo-borde);
  }
  .opcion:has(input:checked) {
    background: var(--ds-rosa-suave);
    border-color: var(--ds-primario);
  }
  .opcion:has(input:focus-visible) {
    outline: 2px solid var(--ds-primario);
    outline-offset: 2px;
  }
  .ds-campos:disabled .opcion {
    cursor: not-allowed;
  }
  .radio {
    flex: none;
    width: 18px;
    height: 18px;
    border-radius: 50%;
    border: 1.5px solid var(--ds-radio-apagado);
    display: grid;
    place-items: center;
  }
  .radio span {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: transparent;
  }
  .opcion:has(input:checked) .radio {
    border-color: var(--ds-primario);
  }
  .opcion:has(input:checked) .radio span {
    background: var(--ds-primario);
  }
  .icono {
    flex: none;
    width: 30px;
    height: 30px;
    border-radius: 50%;
    display: grid;
    place-items: center;
  }
  .opcion[data-valor='viable'] .icono {
    background: var(--ds-verde-fondo);
    color: var(--ds-verde-texto);
  }
  .opcion[data-valor='bloqueado'] .icono {
    background: var(--ds-ambar-fondo);
    color: var(--ds-ambar-texto);
  }
  .opcion[data-valor='no_viable'] .icono {
    background: var(--ds-rojo-fondo);
    color: var(--ds-rojo-texto);
  }
  .texto {
    display: flex;
    flex-direction: column;
    gap: 1px;
    min-width: 0;
  }
  .texto strong {
    font-family: var(--ds-titulo);
    font-size: 14px;
    font-weight: 600;
    line-height: 1.45;
    color: var(--ds-tinta);
  }
  .texto span {
    font-size: 13px;
    line-height: 1.45;
    color: var(--ds-texto-m);
  }

  .selector {
    appearance: auto;
  }
  .concepto-fijado {
    margin: 0;
    padding: 10px 14px;
    border-radius: 12px;
    background: var(--ds-rosa-suave);
    border: 1px solid var(--ds-rosa-borde);
    font-size: 13.5px;
    color: var(--ds-texto);
  }
  .concepto-fijado strong {
    color: var(--ds-tinta);
  }
  @media (max-width: 480px) {
    .inicio__boton {
      width: 100%;
    }
  }
</style>
