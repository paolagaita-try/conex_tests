<script lang="ts">
  /**
   * Área de texto con barra ligera (negrita, cursiva, viñetas, numerada) que escribe Markdown sencillo, y contador.
   * Aspecto del diseño definitivo (1.6.1): barra gris con iconos de línea, separador, placeholder y «N / 4000».
   * El diseño usa un editor enriquecido (HTML); aquí sigue siendo texto (el contrato recibe texto y la nota de HubSpot
   * lo convierte), con la misma apariencia.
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
      <button type="button" title="Negrita" onclick={() => envolver('**')} aria-label="Negrita"
        ><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 12h9a4 4 0 0 1 0 8H7a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h7a4 4 0 0 1 0 8" /></svg></button
      >
      <button type="button" title="Cursiva" onclick={() => envolver('_')} aria-label="Cursiva"
        ><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M19 4h-9" /><path d="M14 20H5" /><path d="M15 4 9 20" /></svg></button
      >
      <span class="separador" aria-hidden="true"></span>
      <button type="button" title="Lista" onclick={() => prefijo('- ')} aria-label="Lista con viñetas"
        ><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M8 6h13" /><path d="M8 12h13" /><path d="M8 18h13" /><path d="M3 6h.01" /><path d="M3 12h.01" /><path d="M3 18h.01" /></svg></button
      >
      <button type="button" title="Lista numerada" onclick={() => prefijo('1. ')} aria-label="Lista numerada"
        ><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M10 6h11" /><path d="M10 12h11" /><path d="M10 18h11" /><path d="M4 6h1v4" /><path d="M4 10h2" /><path d="M6 18H4c0-1 2-2 2-3s-1-1.5-2-1" /></svg></button
      >
    </div>
    <textarea
      {id}
      bind:this={area}
      bind:value={valor}
      rows="4"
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
    border: 1px solid var(--ds-borde-fuerte, #d1d5db);
    border-radius: 4px;
    overflow: hidden;
    background: #fff;
    transition:
      border-color 0.15s,
      box-shadow 0.15s;
  }
  .marco:focus-within {
    border-color: var(--ds-teal, #00a19a);
    box-shadow: 0 0 0 3px rgba(0, 161, 154, 0.15);
  }
  .marco.invalido {
    border-color: var(--ds-rojo, #dc2626);
  }
  .barra {
    display: flex;
    gap: 2px;
    padding: 6px;
    background: var(--ds-gris, #f9fafb);
    border-bottom: 1px solid var(--ds-borde, #e5e7eb);
  }
  .barra button {
    width: 30px;
    height: 30px;
    border: 0;
    border-radius: 4px;
    background: transparent;
    color: var(--ds-navy, #1d2751);
    cursor: pointer;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 0;
  }
  .barra button:hover {
    background: var(--ds-teal-suave, #e8f6f7);
  }
  .barra button:focus-visible {
    outline: 2px solid var(--ds-teal, #00a19a);
    outline-offset: 1px;
  }
  .separador {
    width: 1px;
    margin: 5px 4px;
    background: var(--ds-borde, #e5e7eb);
  }
  textarea {
    display: block;
    width: 100%;
    box-sizing: border-box;
    min-height: 130px;
    max-height: 320px;
    border: 0;
    padding: 12px 14px;
    font-family: var(--ds-cuerpo, inherit);
    font-size: 14px;
    line-height: 1.6;
    color: var(--ds-texto, #424242);
    outline: none;
    resize: none;
    overflow: auto;
    background: transparent;
  }
  textarea::placeholder {
    color: var(--ds-texto-s, #9ca3af);
  }
  .pie {
    display: flex;
    justify-content: flex-end;
    padding: 6px 12px;
    border-top: 1px solid #f3f4f6;
    font-size: 12px;
    color: var(--ds-texto-s, #9ca3af);
  }
  .pie.cerca {
    color: var(--ds-ambar-texto, #b45309);
  }
</style>
