<script lang="ts" module>
  export interface OpcionDesplegable {
    valor: string | null;
    etiqueta: string;
  }
  let siguiente = 0;
</script>

<script lang="ts">
  /**
   * Desplegable propio con el diseño Trycore, en lugar del `<select>` nativo (cuya lista abierta sale con el estilo
   * del sistema: fondo azul de Windows y borde negro). Patrón «select-only combobox» de WAI-ARIA: un botón con
   * `role="combobox"` que conserva el foco y una lista `role="listbox"`; la opción activa se anuncia con
   * `aria-activedescendant`. Teclado: flechas, Inicio/Fin, Enter o Espacio para elegir, Escape para cerrar sin
   * cambiar, Tab cierra. Clic fuera cierra. El valor es el mismo string que llevaba el `<option value>`, así que lo
   * que llega al contrato de Bonita no cambia.
   */
  import { tick } from 'svelte';

  interface Props {
    /** id del botón: un `<label for={id}>` existente lo sigue nombrando. */
    id?: string;
    valor?: string | null;
    opciones: readonly OpcionDesplegable[];
    /** Texto del botón cuando el valor no coincide con ninguna opción. */
    vacio?: string;
    etiquetadoPor?: string;
    etiqueta?: string;
    describidoPor?: string;
    invalido?: boolean;
    obligatorio?: boolean;
    deshabilitado?: boolean;
    prueba?: string;
    clase?: string;
    alCambiar?: (valor: string | null) => void;
  }

  let {
    id = `desplegable-${++siguiente}`,
    valor = $bindable(null),
    opciones,
    vacio = 'Seleccione…',
    etiquetadoPor,
    etiqueta,
    describidoPor,
    invalido = false,
    obligatorio = false,
    deshabilitado = false,
    prueba,
    clase = '',
    alCambiar,
  }: Props = $props();

  const idLista = `${id}-lista`;
  let abierto = $state(false);
  let activa = $state(-1);
  let raiz: HTMLDivElement | undefined = $state();
  let boton: HTMLButtonElement | undefined = $state();
  let lista: HTMLUListElement | undefined = $state();

  const elegida = $derived(opciones.findIndex((o) => o.valor === (valor ?? null) || (o.valor ?? '') === (valor ?? '')));
  const texto = $derived(elegida >= 0 ? opciones[elegida].etiqueta : vacio);

  async function abrir(indice = elegida >= 0 ? elegida : 0): Promise<void> {
    if (deshabilitado || opciones.length === 0) return;
    abierto = true;
    activa = Math.max(0, Math.min(indice, opciones.length - 1));
    await tick();
    lista?.querySelector<HTMLElement>(`[data-indice="${activa}"]`)?.scrollIntoView?.({ block: 'nearest' });
  }

  function cerrar(): void {
    abierto = false;
    activa = -1;
  }

  function elegir(indice: number): void {
    const opcion = opciones[indice];
    if (!opcion) return;
    const cambia = opcion.valor !== valor;
    valor = opcion.valor;
    cerrar();
    boton?.focus();
    if (cambia) alCambiar?.(opcion.valor);
  }

  async function mover(indice: number): Promise<void> {
    activa = Math.max(0, Math.min(indice, opciones.length - 1));
    await tick();
    lista?.querySelector<HTMLElement>(`[data-indice="${activa}"]`)?.scrollIntoView?.({ block: 'nearest' });
  }

  function alTeclado(e: KeyboardEvent): void {
    if (deshabilitado) return;
    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        if (!abierto) void abrir();
        else void mover(activa + 1);
        break;
      case 'ArrowUp':
        e.preventDefault();
        if (!abierto) void abrir();
        else void mover(activa - 1);
        break;
      case 'Home':
        if (abierto) {
          e.preventDefault();
          void mover(0);
        }
        break;
      case 'End':
        if (abierto) {
          e.preventDefault();
          void mover(opciones.length - 1);
        }
        break;
      case 'Enter':
      case ' ':
        e.preventDefault();
        if (abierto) elegir(activa);
        else void abrir();
        break;
      case 'Escape':
        if (abierto) {
          e.preventDefault();
          e.stopPropagation();
          cerrar();
        }
        break;
      case 'Tab':
        if (abierto) cerrar();
        break;
    }
  }

  function alClicFuera(e: PointerEvent): void {
    if (abierto && raiz && !raiz.contains(e.target as Node)) cerrar();
  }
</script>

<svelte:window onpointerdown={alClicFuera} />

<div class="desplegable {clase}" class:abierto bind:this={raiz}>
  <button
    bind:this={boton}
    {id}
    type="button"
    class="desplegable-boton"
    class:vacio={elegida < 0}
    role="combobox"
    aria-haspopup="listbox"
    aria-expanded={abierto}
    aria-controls={idLista}
    aria-activedescendant={abierto && activa >= 0 ? `${id}-op-${activa}` : undefined}
    aria-labelledby={etiquetadoPor ? `${etiquetadoPor} ${id}` : undefined}
    aria-label={etiquetadoPor ? undefined : etiqueta}
    aria-describedby={describidoPor}
    aria-invalid={invalido || undefined}
    aria-required={obligatorio || undefined}
    disabled={deshabilitado}
    data-testid={prueba}
    onclick={() => (abierto ? cerrar() : void abrir())}
    onkeydown={alTeclado}
  >
    <span class="desplegable-texto">{texto}</span>
    <svg class="desplegable-flecha" width="14" height="14" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
    </svg>
  </button>
  <ul bind:this={lista} id={idLista} class="desplegable-lista" role="listbox" tabindex="-1" hidden={!abierto}>
    {#each opciones as opcion, i (`${i}:${opcion.valor}`)}
      <li
        id={`${id}-op-${i}`}
        data-indice={i}
        role="option"
        aria-selected={i === elegida}
        class:activa={i === activa}
        onpointerdown={(e) => e.preventDefault()}
        onclick={() => elegir(i)}
        onpointermove={() => (activa = i)}
      >
        <span>{opcion.etiqueta}</span>
        {#if i === elegida}
          <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M5 12l5 5 9-10" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
        {/if}
      </li>
    {/each}
  </ul>
</div>

<style>
  .desplegable {
    position: relative;
    width: 100%;
    font-family: inherit;
  }
  .desplegable-boton {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    width: 100%;
    min-height: 40px;
    margin: 0;
    padding: 0 12px;
    font: inherit;
    font-size: 14px;
    line-height: 1.3;
    text-align: left;
    color: #14161f;
    background: var(--tc-tarjeta, #fff);
    box-shadow: none;
    border: 1px solid #dcdce2;
    border-radius: 10px;
    cursor: pointer;
    transition: border-color 0.15s, box-shadow 0.15s;
  }
  .desplegable-boton:hover:not(:disabled) {
    border-color: #b9bccb;
  }
  .desplegable-boton:focus-visible,
  .abierto .desplegable-boton {
    outline: none;
    outline-offset: 0;
    border-color: var(--tc-marino, #000c4c);
    box-shadow: 0 0 0 3px rgba(0, 12, 76, 0.15);
  }
  .desplegable-boton[aria-invalid='true'] {
    border-color: #b3261e;
  }
  .desplegable-boton:disabled {
    cursor: not-allowed;
    color: #8a8d99;
    background: #f4f6f9;
  }
  .desplegable-boton.vacio .desplegable-texto {
    color: #6b6e7a;
  }
  .desplegable-texto {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .desplegable-flecha {
    flex: none;
    color: #6b6e7a;
    transition: transform 0.15s;
  }
  .abierto .desplegable-flecha {
    transform: rotate(180deg);
  }
  .desplegable-lista {
    position: absolute;
    z-index: 50;
    top: calc(100% + 6px);
    left: 0;
    right: 0;
    max-height: 260px;
    overflow-y: auto;
    margin: 0;
    padding: 6px;
    list-style: none;
    background: var(--tc-tarjeta, #fff);
    border: 1px solid var(--tc-borde, #e2e6f0);
    border-radius: 12px;
    box-shadow: var(--tc-sombra, 0 1px 2px rgb(0 12 76 / 0.06), 0 8px 24px rgb(0 12 76 / 0.07));
  }
  .desplegable-lista[hidden] {
    display: none;
  }
  .desplegable-lista li {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 8px 10px;
    font-size: 14px;
    color: var(--tc-texto, #141a33);
    background: transparent;
    border-radius: 8px;
    cursor: pointer;
  }
  /* Elegida: ya en reposo, relleno turquesa suave con texto marino y ✓ (sin aro ni doble borde). */
  .desplegable-lista li[aria-selected='true'] {
    font-weight: 600;
    color: var(--tc-marino, #000c4c);
    background: #cdf4f0;
  }
  .desplegable-lista li[aria-selected='true'] svg {
    color: var(--tc-turquesa-texto, #006b65);
  }
  /* Activa (ratón encima o teclado): gris azulado, distinto del elegido; sobre la elegida, el turquesa se intensifica. */
  .desplegable-lista li.activa {
    background: #e9ecf4;
  }
  .desplegable-lista li[aria-selected='true'].activa {
    background: #b5ede7;
  }
  @media (prefers-reduced-motion: reduce) {
    .desplegable-boton,
    .desplegable-flecha {
      transition: none;
    }
  }
</style>
