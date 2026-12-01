/**
 * Lo que el diseño definitivo necesita para verse igual DENTRO de la aplicación de Bonita (revisión en vivo, 1.6.1).
 *
 * Allí la página enlaza también el tema del portal (Bootstrap 3) DESPUÉS de sus estilos, y el arnés recorta el relleno
 * de `main` dentro de un marco. Para ganarles sin `!important`, las reglas del diseño tienen más especificidad que las
 * que pisaban. jsdom no ordena la cascada por especificidad, así que aquí se mide la especificidad de los selectores
 * (lo que decide el navegador); el resultado visual se comprobó en Bonita real.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const CSS = readFileSync(resolve(process.cwd(), 'src/lib/preventa/disenio.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

/** Especificidad simple [ids, clases/atributos/pseudoclases, elementos]; `:is(a, b)` cuenta como su argumento mayor. */
function especificidad(selector: string): [number, number, number] {
  let s = selector.replace(/:is\(([^)]*)\)/g, (_, lista: string) => {
    const mayor = lista
      .split(',')
      .map((x) => x.trim())
      .sort((a, b) => comparar(especificidad(b), especificidad(a)))[0];
    return ` ${mayor} `;
  });
  const ids = (s.match(/#[\w-]+/g) ?? []).length;
  s = s.replace(/#[\w-]+/g, ' ');
  const clases = (s.match(/\.[\w-]+|\[[^\]]+\]|:(?!:)[\w-]+/g) ?? []).length;
  s = s.replace(/\.[\w-]+|\[[^\]]+\]|:{1,2}[\w-]+/g, ' ');
  const elementos = (s.match(/[a-zA-Z][\w-]*/g) ?? []).length;
  return [ids, clases, elementos];
}
function comparar(a: [number, number, number], b: [number, number, number]): number {
  return a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
}

/** Las declaraciones de todas las reglas que incluyen ese selector exacto. */
function regla(selector: string): string {
  const re = /([^{}]+)\{([^{}]*)\}/g;
  const todas: string[] = [];
  for (let m = re.exec(CSS); m; m = re.exec(CSS)) {
    if (m[1].split(',').some((x) => x.trim() === selector)) todas.push(m[2]);
  }
  if (todas.length === 0) throw new Error(`no hay regla para ${selector}`);
  return todas.join('\n');
}

describe('diseño definitivo dentro del marco de Bonita: gana a Bootstrap (tema) y al arnés', () => {
  it('fondo #FAFAFB (diseño 1.7): `html body` gana al `body { background-color: #fff }` de Bootstrap', () => {
    expect(regla('html body')).toMatch(/background:\s*var\(--ds-fondo\)/);
    expect(CSS).toMatch(/--ds-fondo:\s*#fafafb;/);
    expect(regla('.ds-pagina')).toMatch(/background:\s*var\(--ds-fondo\)/);
    expect(comparar(especificidad('html body'), especificidad('body'))).toBeGreaterThan(0);
  });

  it('descripciones en peso regular: `.ds-pagina label` gana al `label { font-weight: 700 }` de Bootstrap', () => {
    expect(regla('.ds-pagina label')).toMatch(/font-weight:\s*400/);
    expect(comparar(especificidad('.ds-pagina label'), especificidad('label'))).toBeGreaterThan(0);
  });

  it('las etiquetas siguen en 600 y 13,5 px: `.ds-pagina .ds-etiqueta` gana a `.ds-pagina label` y `.ds-pagina legend`', () => {
    const r = regla('.ds-pagina .ds-etiqueta');
    expect(r).toMatch(/font-weight:\s*600/);
    expect(r).toMatch(/font-size:\s*13\.5px/);
    expect(comparar(especificidad('.ds-pagina .ds-etiqueta'), especificidad('.ds-pagina legend'))).toBeGreaterThan(0);
    expect(regla('.ds-pagina legend')).toMatch(/border:\s*0/);
  });

  it('relleno de 20 px (diseño 1.7): `html .ds-pagina.ds-pagina` gana a `[data-en-marco] :is(main, .marco)` del arnés', () => {
    expect(regla('html .ds-pagina.ds-pagina')).toMatch(/padding:\s*20px;/);
    expect(comparar(especificidad('html .ds-pagina.ds-pagina'), especificidad('[data-en-marco] :is(main, .marco)'))).toBeGreaterThan(0);
  });

  it('dentro del panel del portal la columna ocupa todo el marco: `[data-en-marco] .ds-pagina` gana a `.ds-pagina`', () => {
    expect(regla('.ds-pagina')).toMatch(/max-width:\s*1040px/);
    expect(regla('[data-en-marco] .ds-pagina')).toMatch(/max-width:\s*none/);
    expect(comparar(especificidad('[data-en-marco] .ds-pagina'), especificidad('.ds-pagina'))).toBeGreaterThan(0);
  });
});
