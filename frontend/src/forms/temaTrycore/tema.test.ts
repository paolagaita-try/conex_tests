/**
 * Barra superior del portal (tema `custompage_temaTrycore`, 1.6.1) contra el diseño de la usuaria.
 *
 * jsdom no aplica media queries ni pinta pseudo-elementos, así que se mide en dos partes:
 *  1. que las reglas están (altura compacta, línea fina, logo en caja blanca, nombre e iniciales de cada consultora,
 *     rol en segunda línea, franja de menú vacía oculta en escritorio, fondo casi blanco) y que el tema no toca
 *     `body` ni `:root` (lo enlazan también las páginas Svelte);
 *  2. que sus selectores encuentran los nodos en el DOM del layout-bonita 11.1.0 (2026.2-u0), reproducido aquí con la
 *     forma medida en su `index.html` (`userName` = firstName + " " + lastName, que la organización generada da como
 *     «Viviana.velasquez Consultora»).
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const CSS = readFileSync(resolve(process.cwd(), 'src/forms/temaTrycore/tema.css'), 'utf8');
const TOKENS = readFileSync(resolve(process.cwd(), 'src/lib/preventa/tema.css'), 'utf8');

/** Las declaraciones de todos los bloques cuyo selector incluye `selector` (sin comentarios). */
function bloque(selector: string): string {
  const limpio = CSS.replace(/\/\*[\s\S]*?\*\//g, '');
  const re = /([^{}]+)\{([^{}]*)\}/g;
  const encontrados: string[] = [];
  for (let m = re.exec(limpio); m; m = re.exec(limpio)) {
    if (m[1].split(',').some((s) => s.trim() === selector)) encontrados.push(m[2]);
  }
  if (encontrados.length === 0) throw new Error(`no hay regla para ${selector}`);
  return encontrados.join('\n');
}

/** El DOM de la cabecera del layout 11.1.0 para un usuario sin icono propio. */
function cabeceraDelLayout(nombre: string): HTMLElement {
  const raiz = document.createElement('div');
  raiz.innerHTML = `
    <div class="layout-header"><div class="row-centered"><div class="row">
      <div><div class="resized-image"><img src="../theme/images/logo.png"></div></div>
      <div><div class="remove-padding-and-margin app-title"><a href="../frm10ValidarSolicitud/">hubspot-bonita</a></div></div>
      <div><div class="user-info"><div class="row">
        <div><div class="remove-padding-and-margin user-menu user-menu-name"><button class="btn btn-link"><span title="${nombre}">${nombre}</span></button></div></div>
        <div><div class="remove-padding-and-margin user-menu image-circle"><button class="btn btn-link"><i title="${nombre}" class="fa fa-user-circle"></i></button></div></div>
        <div><div class="remove-padding-and-margin user-menu"><button class="btn btn-link"><span class="glyphicon glyphicon-th"></span></button></div></div>
      </div></div></div>
    </div></div></div>
    <div class="navbar navbar-inverse"><a class="navbar-brand visible-xs">hubspot-bonita</a></div>`;
  return raiz;
}

describe('tema Trycore: barra superior como el diseño (1.6.1)', () => {
  it('barra de 60 px con el degradado navy de Trycore y la línea teal, alineada con la columna de 1040 px', () => {
    expect(bloque('.layout-header')).toMatch(/background:\s*linear-gradient\(175deg, #1d2751 0%, #0d1835 100%\)/);
    expect(bloque('.layout-header')).toMatch(/border-bottom:\s*2px solid #00a19a/);
    expect(bloque('.layout-header .row-centered')).toMatch(/max-width:\s*1040px/);
    expect(bloque('.layout-header .row-centered > .row')).toMatch(/min-height:\s*60px/);
    expect(bloque('.layout-header .row-centered > .row')).toMatch(/margin-top:\s*0/);
  });

  it('la franja de menú vacía se oculta en escritorio y se conserva en móvil', () => {
    expect(CSS).toMatch(/@media \(min-width: 768px\)\s*\{\s*\.navbar-inverse\s*\{\s*display:\s*none;/);
  });

  it('logo de Trycore en una caja blanca redondeada, separador tenue y «Gestión de Preventa»', () => {
    const logo = bloque('.layout-header .resized-image img');
    expect(logo).toMatch(/height:\s*26px/);
    expect(logo).toMatch(/background:\s*#ffffff/);
    expect(logo).toMatch(/border-radius:\s*6px/);
    expect(bloque('.layout-header .app-title')).toMatch(/border-left:\s*1px solid rgba\(255, 255, 255, 0\.22\)/);
    expect(bloque('.layout-header .app-title a::after')).toMatch(/content:\s*'Gestión de Preventa'/);
  });

  it('nombre legible, rol en segunda línea e iniciales azul marino en el círculo blanco de cada consultora', () => {
    expect(bloque(".layout-header .user-menu-name span[title='Viviana.velasquez Consultora']::before")).toMatch(
      /content:\s*'Viviana Velasquez'/,
    );
    expect(bloque(".layout-header .user-menu-name span[title='Linda.lozano Consultora']::before")).toMatch(
      /content:\s*'Linda Lozano'/,
    );
    expect(bloque(".layout-header .user-menu-name span[title$=' Consultora']::after")).toMatch(/content:\s*'Consultora'/);
    expect(bloque('.layout-header .image-circle i.fa-user-circle')).toMatch(/background:\s*#ffffff/);
    expect(bloque('.layout-header .image-circle i.fa-user-circle')).toMatch(/color:\s*#000c4c/);
    expect(bloque('.layout-header .image-circle i.fa-user-circle')).toMatch(/width:\s*34px/);
    expect(bloque(".layout-header .image-circle i[title='Viviana.velasquez Consultora']::before")).toMatch(/content:\s*'VV'/);
    expect(bloque(".layout-header .image-circle i[title='Linda.lozano Consultora']::before")).toMatch(/content:\s*'LL'/);
  });

  it('los selectores encuentran los nodos del layout 11.1.0 para cada consultora, y no los de otra persona', () => {
    for (const nombre of ['Viviana.velasquez Consultora', 'Linda.lozano Consultora']) {
      const dom = cabeceraDelLayout(nombre);
      const corto = nombre.startsWith('Viviana') ? 'Viviana.velasquez Consultora' : 'Linda.lozano Consultora';
      expect(dom.querySelector(`.layout-header .user-menu-name span[title='${corto}']`)).not.toBeNull();
      expect(dom.querySelector(`.layout-header .image-circle i[title='${corto}']`)).not.toBeNull();
      expect(dom.querySelector(".layout-header .user-menu-name span[title$=' Consultora']")).not.toBeNull();
      expect(dom.querySelector('.layout-header .resized-image img')).not.toBeNull();
      expect(dom.querySelector('.layout-header .app-title a')).not.toBeNull();
      expect(dom.querySelector('.layout-header .user-menu button .glyphicon-th')).not.toBeNull();
    }
    const otro = cabeceraDelLayout('Walter.bates');
    expect(otro.querySelector(".layout-header .user-menu-name span[title$=' Consultora']")).toBeNull();
    expect(otro.querySelector(".layout-header .image-circle i[title='Viviana.velasquez Consultora']")).toBeNull();
  });

  it('el fondo del contenido del layout es el de los formularios (#FAFAFB)', () => {
    expect(bloque('.layout-content')).toMatch(/background-color:\s*#fafafb/);
    expect(TOKENS).toMatch(/--tc-fondo:\s*#f4f6f9;/);
  });

  it('el tema no toca body ni :root (las páginas Svelte también lo enlazan)', () => {
    const limpio = CSS.replace(/\/\*[\s\S]*?\*\//g, '');
    expect(limpio).not.toMatch(/(^|[},]\s*)(body|:root)\s*[{,]/m);
  });
});

describe('tema Trycore: barra alineada con el contenido (revisión en Bonita real, 1.6.1)', () => {
  it('el contenedor de la barra deja de flotar y se centra con la columna: logo sobre su borde izquierdo, persona sobre el derecho', () => {
    const c = bloque('.layout-header .row-centered');
    expect(c).toMatch(/float:\s*none/);
    expect(c).toMatch(/width:\s*100%/);
    expect(c).toMatch(/margin:\s*0 auto/);
    expect(c).toMatch(/padding:\s*0 20px/);
    expect(bloque('.layout-header .row-centered > .row')).toMatch(/margin-left:\s*0/);
  });

  it('la columna del logo se ajusta al logo (sin relleno ni márgenes de Bootstrap) y el nombre queda a 10 px del círculo', () => {
    const col = bloque(".layout-header .row-centered > .row > div:nth-child(1) [class*='col-']");
    expect(col).toMatch(/width:\s*auto/);
    expect(col).toMatch(/padding-left:\s*0/);
    expect(col).toMatch(/padding-right:\s*0/);
    expect(bloque('.layout-header .row-centered > .row > div:nth-child(1) .row')).toMatch(/margin-left:\s*0/);
    expect(bloque('.layout-header .user-menu-name button')).toMatch(/padding-right:\s*0/);
    expect(bloque('.layout-header .image-circle button')).toMatch(/padding:\s*0 0 0 10px/);
  });
});

describe('tema Trycore: bloque de usuario al borde derecho a cualquier ancho (revisión en vivo, 1.6.1)', () => {
  it('el título absorbe el espacio libre y el usuario y las aplicaciones no se estiran', () => {
    expect(bloque('.layout-header .row-centered > .row > div:nth-child(2)')).toMatch(/flex:\s*1 1 auto/);
    expect(bloque('.layout-header .row-centered > .row > div:nth-child(3)')).toMatch(/flex:\s*0 0 auto/);
    expect(bloque('.layout-header .row-centered > .row > div:nth-child(4)')).toMatch(/flex:\s*0 0 auto/);
    expect(bloque('.layout-header .user-info > .row')).toMatch(/justify-content:\s*flex-end/);
  });
});

describe('tema Trycore: ventana «Detalles del usuario» como el perfil del portal (2026-12-01)', () => {
  it('centrada en la pantalla y sin el bloque «Idioma»', () => {
    expect(bloque('.modal.in .modal-dialog')).toMatch(/align-items:\s*center/);
    expect(bloque('.modal.in .modal-dialog')).toMatch(/min-height:\s*calc\(100% - 60px\)/);
    expect(bloque('.bonita-modal div:has(> .row pb-select):not(:has(h3)):not(:has(.form-control-static))')).toMatch(
      /display:\s*none/,
    );
  });
});

describe('tema Trycore: el portal de tareas va sin la barra de Bonita (1.7)', () => {
  const PORTAL = "body:has(.living-application-iframe iframe[src*='/portalTareas/content'])";

  it('oculta la barra superior y la franja de menú solo cuando el layout muestra el portal', () => {
    expect(bloque(`${PORTAL} .layout-header`)).toMatch(/display:\s*none\s*!important/);
    expect(bloque(`${PORTAL} .navbar-inverse`)).toMatch(/display:\s*none\s*!important/);
  });

  it('con un formulario en el layout (p. ej. desde el enlace del correo) la barra sigue', () => {
    const estilo = document.createElement('style');
    estilo.textContent = `${PORTAL} .layout-header { display: none !important; }`;
    document.head.appendChild(estilo);
    const montar = (pagina: string) => {
      document.body.innerHTML = `<div class="layout-header">barra</div>
        <div class="living-application-iframe"><iframe src="../../../portal/resource/app/hubspotBonita/${pagina}/content/?app=hubspotBonita"></iframe></div>`;
      return document.querySelector('.layout-header') as HTMLElement;
    };
    try {
      // jsdom no evalúa :has() en getComputedStyle; se comprueba la condición con matches().
      expect(document.body.matches(PORTAL)).toBe(false);
      montar('portalTareas');
      expect(document.body.matches(PORTAL)).toBe(true);
      montar('frm10ValidarSolicitud');
      expect(document.body.matches(PORTAL)).toBe(false);
    } finally {
      estilo.remove();
      document.body.innerHTML = '';
    }
  });
});

describe('tema Trycore: el anillo de carga no queda pegado en las páginas (2026-12-10)', () => {
  // El tema se carga también DENTRO del iframe de cada página (portal, vista del caso). Allí el body nunca tiene
  // el iframe del layout, así que un anillo condicionado solo a «no hay iframe» giraba para siempre en el centro.
  function selectorDelAnillo(): string {
    const m = CSS.match(/([^{}]*)::after\s*\{[^}]*tema-carga-girar/);
    if (!m) throw new Error('no hay anillo de carga en tema.css');
    return m[1].replace(/\/\*[\s\S]*?\*\//g, '').trim();
  }

  it('no aplica al body de una página dentro del iframe (sin barra del layout)', () => {
    try {
      document.body.innerHTML = '<div class="portal"><main>Mis tareas</main></div>';
      expect(document.body.matches(selectorDelAnillo())).toBe(false);
    } finally {
      document.body.innerHTML = '';
    }
  });

  it('sí aplica al layout mientras aún no creó el iframe, y se apaga al crearlo', () => {
    try {
      document.body.innerHTML = '<div class="layout-header">barra</div><div class="living-application-iframe"></div>';
      expect(document.body.matches(selectorDelAnillo())).toBe(true);
      document.body.innerHTML =
        '<div class="layout-header">barra</div><div class="living-application-iframe"><iframe src="x/portalTareas/content/"></iframe></div>';
      expect(document.body.matches(selectorDelAnillo())).toBe(false);
    } finally {
      document.body.innerHTML = '';
    }
  });
});

describe('tema Trycore: al entrar no se ve la barra antes de saber qué página abre (2026-12-02)', () => {
  const SIN_PAGINA = 'body:not(:has(.living-application-iframe iframe[src]))';

  it('reserva la barra y la franja de menú y muestra un anillo de carga mientras no hay iframe', () => {
    expect(bloque(`${SIN_PAGINA} .layout-header`)).toMatch(/visibility:\s*hidden/);
    expect(bloque(`${SIN_PAGINA} .navbar-inverse`)).toMatch(/visibility:\s*hidden/);
    expect(bloque(`body:has(.layout-header):not(:has(.living-application-iframe iframe[src]))::after`)).toMatch(
      /animation:\s*tema-carga-girar/,
    );
  });

  it('la condición deja de cumplirse en cuanto el layout crea el iframe de la página', () => {
    try {
      document.body.innerHTML = '<div class="layout-header">barra</div><div class="living-application-iframe"></div>';
      expect(document.body.matches(SIN_PAGINA)).toBe(true);
      document.body.innerHTML = `<div class="layout-header">barra</div>
        <div class="living-application-iframe"><iframe src="../../../portal/resource/app/hubspotBonita/frm10ValidarSolicitud/content/"></iframe></div>`;
      expect(document.body.matches(SIN_PAGINA)).toBe(false);
    } finally {
      document.body.innerHTML = '';
    }
  });
});
