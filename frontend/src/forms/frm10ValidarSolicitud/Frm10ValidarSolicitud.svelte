<script lang="ts">
  /**
   * Pantalla «Validar la solicitud» (`frm_10_validarSolicitud`). Del proyecto (el esqueleto lo escribió el arnés);
   * el contrato y su esquema viven en `generado/` y se regeneran con `tools/arnes.sh generar`.
   */
  import { leerContexto } from '$lib/bonita/contexto';
  import { ejecutarTarea } from '$lib/bonita/cliente';
  import Encabezado from '$lib/preventa/Encabezado.svelte';
  import PanelesContexto from '$lib/preventa/PanelesContexto.svelte';
  import NotaRica from '$lib/preventa/NotaRica.svelte';
  import {
    ETAPAS_TICKET,
    marcarEnValidacion,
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
    /** Pasa el ticket a «En validación» al abrir la tarea (1.6); las pruebas inyectan un doble. */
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
   * Una sola vez, al abrir la tarea pendiente: el ticket pasa a «En validación». Si falla, la pantalla sigue (la
   * consultora puede validar igual) y se queda el estado que trajo HubSpot.
   */
  function alAbrirTarea(d: Precarga): void {
    const ticketId = d.hubspot.ticket.id;
    if (!ticketId) return;
    marcar(ticketId).then(
      (r) => {
        const actual = d.hubspot.ticket.estado;
        estadoRefrescado = actual && actual.id === r.stage ? actual.etiqueta : (ETAPAS_TICKET[r.stage] ?? null);
      },
      () => undefined,
    );
  }

  cargar().then(
    (d) => {
      datos = d;
      alAbrirTarea(d);
    },
    (e: unknown) => {
      if (e instanceof SinTarea) entrada = 'sinTarea';
      else if (e instanceof TareaCompletada) entrada = 'completada';
      else falloLectura = e instanceof Error ? e.message : TEXTOS.errorGenerico;
    },
  );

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

<main class="tc-pagina" data-formulario="tarea" data-entradas={ENTRADAS.join(',')}>
  {#if entrada}
    <EstadoDeEntrada motivo={entrada} />
  {:else}
  <Encabezado titulo={TEXTOS.titulo} etapa="Validación" hubspot={datos?.hubspot ?? null} caso={datos?.caso ?? null} estado={estadoRefrescado} />

  <div class="tc-rejilla">
    <PanelesContexto hubspot={datos?.hubspot ?? null} fallo={falloLectura} />

    <section class="tc-tarjeta" aria-labelledby="titulo-validacion">
      <h2 id="titulo-validacion">Validación de la solicitud</h2>
      {#if estado === 'enviado'}
        <AcuseFlotante titulo="Validación enviada" detalle={OPCIONES.find((o) => o.valor === resultado)?.explica} />
        <div class="tc-aviso tc-aviso--exito">
          <strong>Validación enviada</strong>
          {OPCIONES.find((o) => o.valor === resultado)?.explica}
        </div>
      {:else}
        {#if estado === 'error'}
          <div class="tc-aviso tc-aviso--error" role="alert"><strong>{TEXTOS.error}</strong>{fallo}</div>
        {/if}
        {#if falloLectura}
          <p class="tc-aviso tc-aviso--info">{TEXTOS.sinDatosNoSeEnvia}</p>
        {/if}
        <form onsubmit={alEnviar} novalidate>
          <fieldset class="resultado" data-testid="campo-resultado" aria-describedby={errores.resultado ? 'error-resultado' : undefined}>
            <legend class="tc-leyenda">{etiqueta('resultado')}<span class="tc-requerido" aria-hidden="true">*</span></legend>
            <div class="opciones">
              {#each OPCIONES as o, i (o.valor)}
                <label class="opcion" data-valor={o.valor}>
                  <input
                    type="radio"
                    name="resultado"
                    value={o.valor}
                    id={i === 0 ? 'campo-resultado' : undefined}
                    bind:group={resultado}
                    onchange={alCambiarResultado}
                    required
                  />
                  <span class="icono" aria-hidden="true">{o.icono}</span>
                  <span class="texto"><strong>{o.titulo}</strong><span>{o.explica}</span></span>
                </label>
              {/each}
            </div>
            {#if errores.resultado}<p class="tc-error" id="error-resultado">{errores.resultado}</p>{/if}
          </fieldset>

          {#if resultado === 'viable'}
            <div class="tc-campo" data-testid="campo-conceptoViabilidad">
              <label for="campo-conceptoViabilidad">
                {ETIQUETA_CONCEPTO}<span class="tc-requerido" aria-hidden="true">*</span>
              </label>
              <p class="tc-ayuda" id="ayuda-concepto">
                Se escribe en el Negocio de HubSpot. «Aprobado con Condiciones» pide las condiciones más abajo.
              </p>
              <select
                id="campo-conceptoViabilidad"
                class="tc-control"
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
              {#if errores.conceptoViabilidad}<p class="tc-error" id="error-concepto">{errores.conceptoViabilidad}</p>{/if}
            </div>
          {:else if conceptoFijado}
            <div class="tc-campo" data-testid="campo-conceptoViabilidad">
              <p class="tc-leyenda">{ETIQUETA_CONCEPTO}</p>
              <p class="concepto-fijado" data-testid="concepto-fijado">
                Bonita escribirá en el Negocio de HubSpot: <strong>{conceptoFijado}</strong>
              </p>
            </div>
          {/if}

          <NotaRica
            id="campo-notaValidacion"
            testid="campo-notaValidacion"
            etiqueta={etiqueta('notaValidacion')}
            ayuda="Lo que el equipo necesita saber de esta validación. Admite **negrita** y listas."
            requerido
            bind:valor={notaValidacion}
            error={errores.notaValidacion}
          />

          <div class="tc-campo" data-testid="campo-supuestos">
            <label for="campo-supuestos">
              {#if conCondiciones}Condiciones<span class="tc-requerido" aria-hidden="true">*</span>{:else}Supuestos{/if}
            </label>
            <p class="tc-ayuda" id="ayuda-supuestos">
              {#if conCondiciones}
                Obligatorio con «Aprobado con Condiciones»: las condiciones quedan en la nota de HubSpot.
              {:else}
                Opcional. Supuestos sobre los que se apoya la validación.
              {/if}
            </p>
            <textarea
              id="campo-supuestos"
              class="tc-control"
              rows="3"
              bind:value={supuestos}
              aria-required={conCondiciones}
              aria-invalid={!!errores.supuestos}
              aria-describedby={errores.supuestos ? 'ayuda-supuestos error-supuestos' : 'ayuda-supuestos'}
            ></textarea>
            {#if errores.supuestos}<p class="tc-error" id="error-supuestos">{errores.supuestos}</p>{/if}
          </div>

          <div class="tc-acciones">
            <button class="tc-boton" type="submit" disabled={estado === 'enviando' || !datos}>
              {#if estado === 'enviando'}<span class="tc-giro" aria-hidden="true"></span>Enviando…{:else}{TEXTOS.accion}{/if}
            </button>
          </div>
        </form>
      {/if}
    </section>
  </div>
  {/if}
</main>

<style>
  .concepto-fijado {
    margin: 0.25rem 0 0;
    padding: 0.6rem 0.8rem;
    border-radius: 8px;
    background: var(--tc-turquesa-suave);
  }
  .resultado {
    border: 0;
    padding: 0;
    margin: 0 0 1.25rem;
  }
  .resultado legend {
    margin-block-end: 0.5rem;
  }
  .opciones {
    display: grid;
    gap: 0.6rem;
  }
  .opcion {
    display: flex;
    gap: 0.8rem;
    align-items: flex-start;
    border: 1.5px solid var(--tc-borde);
    border-radius: 12px;
    padding: 0.8rem 1rem;
    cursor: pointer;
    background: #fff;
    transition: border-color 0.15s, background 0.15s, box-shadow 0.15s;
  }
  .opcion:hover {
    border-color: #8a91ad;
  }
  .opcion:has(input:checked) {
    border-color: var(--tc-turquesa);
    background: var(--tc-turquesa-suave);
    box-shadow: 0 0 0 3px rgb(0 204 192 / 0.2);
  }
  .opcion:has(input:focus-visible) {
    outline: 3px solid var(--tc-marino);
    outline-offset: 2px;
  }
  .opcion input {
    margin-block-start: 0.35rem;
    accent-color: var(--tc-marino);
  }
  .icono {
    flex: none;
    inline-size: 2rem;
    block-size: 2rem;
    border-radius: 50%;
    display: grid;
    place-items: center;
    font-weight: 700;
    color: #fff;
    background: var(--tc-marino);
  }
  .opcion[data-valor='bloqueado'] .icono {
    background: #8a5a00;
  }
  .opcion[data-valor='no_viable'] .icono {
    background: #a3221b;
  }
  .texto {
    display: grid;
    gap: 0.1rem;
  }
  .texto span {
    font-size: 0.85rem;
    color: var(--tc-texto-suave);
  }
</style>
