<script lang="ts">
  /**
   * Área de texto con barra ligera (negrita, cursiva, viñetas, numerada) que escribe Markdown sencillo, y contador.
   * Aspecto del diseño 1.7: marco de 12 px de radio y borde #DCDCE2, barra gris clara con «B», «I» (Georgia), separador
   * y los iconos de lista, y el contador «n / máximo» abajo a la derecha. El diseño usa un editor enriquecido (HTML);
   * aquí sigue siendo texto (el contrato recibe texto y la nota de HubSpot lo convierte), con la misma apariencia.
   */
  interface Props {
    id: string;
    testid: string;
    etiqueta: string;
    ayuda?: string;
    requerido?: boolean;
    valor: string;
    error?: string;
    maximo?: number;
    /** Texto de ejemplo dentro del área. */
    placeholder?: string;
    /** Marca «· Opcional» junto a la etiqueta. */
    opcional?: boolean;
  }
  let {
    id,
    testid,
    etiqueta,
    ayuda = '',
    requerido = false,
    valor = $bindable(''),
    error,
    maximo = 4000,
    placeholder = undefined,
    opcional = false,
  }: Props = $props();
  let area: HTMLTextAreaElement | undefined = $state();

  function envolver(antes: string, despues = antes): void {
    if (!area) return;
    const { selectionStart: a, selectionEnd: b } = area;
    valor = valor.slice(0, a) + antes + valor.slice(a, b) + despues + valor.slice(b);
    queueMicrotask(() => area?.focus());
  }
  function prefijo(p: string): void {
    if (!area) return;
    const a = area.selectionStart;
    const inicio = valor.lastIndexOf('\n', a - 1) + 1;
    valor = valor.slice(0, inicio) + p + valor.slice(inicio);
    queueMicrotask(() => area?.focus());
  }
</script>

<div class="ds-campo" data-testid={testid}>
  <label class="ds-etiqueta" for={id}
    >{etiqueta}{#if requerido}&nbsp;<span class="ds-requerido" aria-hidden="true">*</span>{/if}{#if opcional}&nbsp;<span class="ds-opcional">· Opcional</span>{/if}</label
  >
  {#if ayuda}<p class="ds-ayuda" id={`${id}-ayuda`}>{ayuda}</p>{/if}
  <div class="marco" class:invalido={!!error}>
    <div class="barra" role="toolbar" aria-label={`Formato de ${etiqueta}`}>
      <button type="button" class="letra negrita" title="Negrita" onclick={() => envolver('**')} aria-label="Negrita">B</button>
      <button type="button" class="letra cursiva" title="Cursiva" onclick={() => envolver('_')} aria-label="Cursiva">I</button>
      <span class="separador" aria-hidden="true"></span>
      <button type="button" title="Lista" onclick={() => prefijo('- ')} aria-label="Lista con viñetas"
        ><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"
          ><path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01" /></svg
        ></button
      >
      <button type="button" title="Lista numerada" onclick={() => prefijo('1. ')} aria-label="Lista numerada"
        ><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"
          ><path d="M10 6h10M10 12h10M10 18h10M4 4v4M3 18h3l-3 2h3" /></svg
        ></button
      >
    </div>
    <textarea
      {id}
      bind:this={area}
      bind:value={valor}
      rows="5"
      maxlength={maximo}
      {placeholder}
      aria-required={requerido}
      aria-invalid={!!error}
      aria-describedby={[ayuda ? `${id}-ayuda` : '', error ? `${id}-error` : ''].filter(Boolean).join(' ') || undefined}
    ></textarea>
    <div class="pie" class:cerca={valor.length >= maximo - 200} aria-live="polite">{valor.length} / {maximo}</div>
  </div>
  {#if error}<p class="ds-error" id={`${id}-error`}>{error}</p>{/if}
</div>

<style>
  .marco {
    border: 1px solid var(--ds-borde-control, #dcdce2);
    border-radius: 12px;
    overflow: hidden;
    background: #fff;
    transition:
      border-color 0.15s,
      box-shadow 0.15s;
  }
  .marco:focus-within {
    border-color: var(--ds-primario, #9a1446);
    box-shadow: var(--ds-anillo, 0 0 0 3px rgba(154, 20, 70, 0.14));
  }
  .marco.invalido {
    border-color: var(--ds-rojo, #c0262d);
  }
  .barra {
    display: flex;
    gap: 2px;
    padding: 6px 8px;
    background: var(--ds-fondo, #fafafb);
    border-bottom: 1px solid var(--ds-borde, #ececf0);
  }
  .barra button {
    width: 30px;
    height: 28px;
    margin: 0;
    padding: 0;
    border: 0;
    border-radius: 6px;
    background: transparent;
    color: var(--ds-texto, #3a3a40);
    cursor: pointer;
    display: grid;
    place-items: center;
    font-size: 14px;
    line-height: 1;
  }
  .barra button:hover:not(:disabled) {
    background: var(--ds-borde, #ececf0);
  }
  .barra button:focus-visible {
    outline: 2px solid var(--ds-primario, #9a1446);
    outline-offset: 1px;
  }
  .barra button:disabled {
    cursor: not-allowed;
  }
  .negrita {
    font-family: var(--ds-cuerpo, inherit);
    font-weight: 700;
  }
  .cursiva {
    font-family: Georgia, 'Times New Roman', serif;
    font-style: italic;
  }
  .separador {
    width: 1px;
    margin: 4px;
    background: var(--ds-separador, #e3e3e8);
  }
  textarea {
    display: block;
    width: 100%;
    box-sizing: border-box;
    min-height: 120px;
    max-height: 320px;
    margin: 0;
    border: 0;
    padding: 12px 14px;
    font-family: var(--ds-cuerpo, inherit);
    font-size: 14px;
    line-height: 1.55;
    color: var(--ds-tinta, #14161f);
    outline: none;
    resize: vertical;
    overflow: auto;
    background: transparent;
  }
  textarea::placeholder {
    color: var(--ds-texto-s, #8a8c96);
  }
  textarea:disabled {
    cursor: not-allowed;
  }
  .pie {
    padding: 6px 12px;
    text-align: right;
    font-size: 12px;
    color: var(--ds-texto-m, #6b6e7a);
  }
  .pie.cerca {
    color: var(--ds-ambar-texto, #92400e);
  }
</style>
