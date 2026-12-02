import { describe, expect, it } from 'vitest';
import { marcarPestana, TITULO_PESTANA } from './pestana';

describe('pestaña del navegador con la marca Trycore', () => {
  it('pone «Trycore» como título y lo repone si el layout lo cambia', async () => {
    document.head.innerHTML = '<title>hubspot-bonita</title>';
    marcarPestana();
    expect(document.title).toBe(TITULO_PESTANA);
    document.title = 'hubspot-bonita';
    await new Promise((r) => setTimeout(r, 0));
    expect(document.title).toBe('Trycore');
  });
});
