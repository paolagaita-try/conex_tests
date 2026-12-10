import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// Se lee del disco: Vitest no entrega el CSS de los imports (llega vacío).
const css = readFileSync(resolve(process.cwd(), 'src/forms/portalTareas/portal.css'), 'utf-8');

/**
 * El buscador de «Mis tareas» enseña un solo indicador de foco: el anillo del contenedor redondeado
 * (`:focus-within`). La regla global de foco de `.ofelia` pesa 0,4,0 (por `:is([tabindex]:not(...))`) y
 * pintaba además un contorno rectangular en el `<input>` de dentro: un doble borde.
 */

function bloque(selector: string): string {
  const i = css.indexOf(`${selector} {`);
  expect(i, `falta la regla ${selector}`).toBeGreaterThanOrEqual(0);
  return css.slice(i, css.indexOf('}', i));
}

describe('el buscador de Mis tareas con el foco puesto', () => {
  it('el contenedor lleva el anillo de foco (borde marino y halo fino)', () => {
    const regla = bloque('.ofelia .buscador:focus-within');
    expect(regla).toMatch(/border-color:\s*#000c4c/);
    expect(regla).toMatch(/box-shadow:\s*0 0 0 3px/);
  });

  it('el input de dentro no pinta su propio contorno, ni con la regla global ni con el tema', () => {
    const regla = bloque('.ofelia .buscador input:is(:focus, :focus-visible)');
    expect(regla).toMatch(/outline:\s*none\s*!important/);
  });
});
