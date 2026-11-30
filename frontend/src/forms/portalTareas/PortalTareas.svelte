<script lang="ts" module>
  import {
    asignar,
    cargarAbiertas,
    cargarComentarios,
    cargarIdiomas,
    cargarRealizadas,
    cargarUsuaria,
    completarConHubspot,
    type Tarea as TareaDelPortal,
  } from './datos';

  /** Lo que la página pide fuera (Bonita y la extensión de HubSpot). Las pruebas lo sustituyen por dobles. */
  export interface Servicios {
    usuaria: typeof cargarUsuaria;
    abiertas: typeof cargarAbiertas;
    realizadas: typeof cargarRealizadas;
    completar: (t: TareaDelPortal[]) => Promise<TareaDelPortal[]>;
    comentarios: typeof cargarComentarios;
    idiomas: typeof cargarIdiomas;
    asignar: typeof asignar;
    /** Navega la ventana de arriba (el layout de la aplicación) o la recarga (`null`). */
    navegar: (url: string | null) => void;
    /** Escribe una cookie (el idioma). */
    cookie: (valor: string) => void;
    ahora: () => Date;
  }

  function ventanaDeArriba(): Window {
    try {
      return window.top ?? window;
    } catch {
      return window;
    }
  }

  export const SERVICIOS_REALES: Servicios = {
    usuaria: cargarUsuaria,
    abiertas: cargarAbiertas,
    realizadas: cargarRealizadas,
    completar: (t) => completarConHubspot(t),
    comentarios: cargarComentarios,
    idiomas: cargarIdiomas,
    asignar,
    navegar: (url) => {
      const arriba = ventanaDeArriba();
      if (url === null) arriba.location.reload();
      else arriba.location.assign(url);
    },
    cookie: (valor) => {
      document.cookie = valor;
    },
    ahora: () => new Date(),
  };
</script>

<script lang="ts">
  /**
   * Página propia `portalTareas` (recurso `custompage_portalTareas`): la página de inicio de la aplicación
   * hubspotBonita. Reproduce el diseño «Bonita User Application - Tareas» de la usuaria (menú lateral plegable,
   * cabecera con la persona, Inicio con indicadores, alertas y próximas tareas, vista de tareas con su formulario y el
   * diálogo de la persona) con datos reales: ver `datos.ts` para de dónde sale cada uno.
   *
   * El formulario de la tarea y la vista global del caso se abren en un marco propio por la dirección corta que
   * resuelve el motor (`$lib/bonita/marco`); el marco se llama `bonitaframe…` para que la pantalla embebida avise al
   * enviar (`escucharAlMarco`) y la lista se vuelva a consultar.
   *
   * La barra superior del layout de Bonita la oculta el tema (`temaTrycore/tema.css`) solo cuando la página del
   * layout es esta, así que el menú lateral ocupa toda la altura como en el diseño.
   */
  import { onMount } from 'svelte';
  import { escucharAlMarco, urlDelFormularioDeTarea, urlDelResumenDeCaso } from '$lib/bonita/marco';
  import Iconos from './Iconos.svelte';
  import DialogoUsuario from './DialogoUsuario.svelte';
  import logoOfelia from './imagenes/logo-ofelia.png';
  import simboloOfelia from './imagenes/symbol-ofelia.png';
  import {
    COLOR_VENCIMIENTO,
    ROTULO_VENCIMIENTO,
    URL_SALIR,
    alertas as calcularAlertas,
    cookieDeIdioma,
    estaSinAsignar,
    etapas as calcularEtapas,
    fechaCorta,
    fechaDelMotor,
    fechaLarga,
    idiomaActual,
    inicioDeSemana,
    nombreCorto,
    prioridadDe,
    proximas as calcularProximas,
    vencimientoDe,
    venceDe,
    type Comentario,
    type Idioma,
    type Tarea,
    type Usuaria,
  } from './datos';

  interface Props {
    servicios?: Partial<Servicios>;
  }
  const { servicios = {} }: Props = $props();
  // svelte-ignore state_referenced_locally
  const s: Servicios = { ...SERVICIOS_REALES, ...servicios };

  type Seccion = 'inicio' | 'mis' | 'porvencer' | 'realizadas';
  type Pestana = 'form' | 'comments' | 'global';
  const ROTULOS: Record<Seccion, string> = {
    inicio: 'Inicio',
    mis: 'Mis tareas',
    porvencer: 'Por vencer',
    realizadas: 'Tareas realizadas',
  };
  const SECCIONES_DE_TAREAS = ['mis', 'porvencer', 'realizadas'] as const;
  const PESTANAS = [
    ['form', 'Formulario'],
    ['comments', 'Comentarios'],
    ['global', 'Vista global'],
  ] as const;

  let seccion = $state<Seccion>('inicio');
  let navAbierto = $state(typeof window === 'undefined' || window.innerWidth > 768);
  let panelAbierto = $state(true);
  let pestana = $state<Pestana>('form');
  let seleccionId = $state<string | null>(null);
  let busqueda = $state('');
  let proceso = $state('todos');
  let caso = $state('');
  let giros = $state(0);
  let usuariaAbierta = $state(false);
  let botonUsuaria: HTMLButtonElement | undefined = $state();

  let usuaria = $state<Usuaria | null>(null);
  let abiertas = $state<Tarea[]>([]);
  let realizadas = $state<Tarea[]>([]);
  let totalRealizadas = $state(0);
  let cargando = $state(true);
  let errorDeCarga = $state(false);
  let completando = $state(false);
  let ahora = $state(s.ahora());
  let aviso = $state('');
  let idiomas = $state<Idioma[]>([]);
  let comentarios = $state<Comentario[] | null>(null);
  let errorComentarios = $state(false);

  let turno = 0;
  async function cargar(): Promise<void> {
    const mio = ++turno;
    errorDeCarga = false;
    try {
      if (!usuaria) usuaria = await s.usuaria();
      const [a, r] = await Promise.all([s.abiertas(usuaria.id), s.realizadas(usuaria.id)]);
      if (mio !== turno) return;
      abiertas = a;
      realizadas = r.tareas;
      totalRealizadas = r.total;
      ahora = s.ahora();
      cargando = false;
      completando = true;
      const completas = await s.completar([...a, ...r.tareas]);
      if (mio !== turno) return;
      abiertas = completas.slice(0, a.length);
      realizadas = completas.slice(a.length);
    } catch {
      if (mio !== turno) return;
      errorDeCarga = true;
      cargando = false;
    } finally {
      if (mio === turno) completando = false;
    }
  }

  onMount(() => {
    void cargar();
    s.idiomas().then(
      (l) => (idiomas = l),
      () => (idiomas = []),
    );
    const dejar = escucharAlMarco((m) => {
      if (m.message === 'success') {
        seleccionId = null;
        void cargar();
      }
    });
    const reloj = setInterval(() => (ahora = s.ahora()), 60_000);
    return () => {
      dejar();
      clearInterval(reloj);
    };
  });

  // -------------------------------------------------------------------------------------------- derivados
  const venc = (t: Tarea) => vencimientoDe(venceDe(t), ahora);
  const porVencer = $derived(abiertas.filter((t) => venc(t) === 'porVencer'));
  const vencidas = $derived(abiertas.filter((t) => venc(t) === 'vencida').length);
  const semana = $derived(inicioDeSemana(ahora));
  const estaSemana = $derived(
    realizadas.filter((t) => (fechaDelMotor(t.fecha)?.getTime() ?? 0) >= semana.getTime()).length,
  );
  const etapas = $derived(calcularEtapas(abiertas, realizadas));
  const maxEtapa = $derived(Math.max(1, ...etapas.map((e) => e.cuenta)));
  const alertas = $derived(calcularAlertas(abiertas, ahora));
  const proximas = $derived(calcularProximas(abiertas));

  const datosDe = (k: Seccion): Tarea[] =>
    k === 'mis' ? abiertas : k === 'porvencer' ? porVencer : k === 'realizadas' ? realizadas : [];
  const cuentaDe = (k: Seccion): number => (k === 'realizadas' ? totalRealizadas : datosDe(k).length);
  const datos = $derived(datosDe(seccion));
  const procesos = $derived([...new Set(datos.map((t) => t.proceso).filter(Boolean))].sort());
  const lista = $derived.by(() => {
    const q = busqueda.trim().toLowerCase();
    const c = caso.trim();
    return datos.filter(
      (t) =>
        (!q || t.nombre.toLowerCase().includes(q)) &&
        (proceso === 'todos' || t.proceso === proceso) &&
        (!c || t.caseId.includes(c)),
    );
  });
  const sel = $derived(lista.find((t) => t.id === seleccionId) ?? lista[0] ?? null);
  const conPanel = $derived(seccion !== 'realizadas');
  const verPanel = $derived(panelAbierto && conPanel);
  const sinFiltros = $derived(!busqueda.trim() && proceso === 'todos' && !caso.trim());
  const total = $derived(seccion === 'realizadas' && sinFiltros ? totalRealizadas : lista.length);
  const rango = $derived(lista.length ? `1 - ${lista.length} / ${total}` : '0 / 0');
  const puedeLiberar = $derived(!!sel && conPanel && !!usuaria && sel.asignadaA === usuaria.id);
  const puedeAsignarme = $derived(!!sel && conPanel && estaSinAsignar(sel));
  const urlPanel = $derived(
    !sel ? null : pestana === 'global' ? urlDelResumenDeCaso(sel.caseId) : urlDelFormularioDeTarea(sel.id),
  );

  const VACIO: Record<Exclude<Seccion, 'inicio'>, string> = {
    mis: 'No tienes tareas pendientes.',
    porvencer: 'Ninguna tarea vence en las próximas 24 horas.',
    realizadas: 'Cuando completes una tarea aparecerá en esta lista.',
  };

  // Comentarios del caso de la tarea elegida, al abrir su pestaña.
  const casoDeComentarios = $derived(pestana === 'comments' && verPanel ? (sel?.caseId ?? null) : null);
  $effect(() => {
    const id = casoDeComentarios;
    comentarios = null;
    errorComentarios = false;
    if (!id) return;
    let vivo = true;
    s.comentarios(id).then(
      (l) => {
        if (vivo) comentarios = l;
      },
      () => {
        if (vivo) errorComentarios = true;
      },
    );
    return () => {
      vivo = false;
    };
  });

  // -------------------------------------------------------------------------------------------- acciones
  function ir(k: Seccion, tarea: Tarea | null = null): void {
    seccion = k;
    seleccionId = tarea?.id ?? null;
    busqueda = '';
    proceso = 'todos';
    caso = '';
    aviso = '';
    if (tarea) {
      panelAbierto = true;
      pestana = 'form';
    }
  }

  function actualizar(): void {
    giros += 1;
    aviso = '';
    void cargar();
  }

  async function cambiarAsignacion(a: string, exito: string, fallo: string): Promise<void> {
    if (!sel) return;
    seleccionId = sel.id;
    try {
      await s.asignar(sel.id, a);
      aviso = exito;
      await cargar();
    } catch {
      aviso = fallo;
    }
  }

  function asignarme(): void {
    if (usuaria)
      void cambiarAsignacion(usuaria.id, 'Tarea asignada a ti.', 'No se pudo asignar la tarea. Actualiza e inténtalo de nuevo.');
  }
  function liberar(): void {
    void cambiarAsignacion('', 'Tarea liberada.', 'No se pudo liberar la tarea. Actualiza e inténtalo de nuevo.');
  }

  function cerrarUsuaria(): void {
    usuariaAbierta = false;
    botonUsuaria?.focus();
  }

  function aplicarIdioma(locale: string): void {
    s.cookie(cookieDeIdioma(locale));
    s.navegar(null);
  }

  const fechaPost = (v: string) => fechaLarga(fechaDelMotor(v));
</script>

<div class="portal" style:grid-template-columns={navAbierto ? '240px minmax(0,1fr)' : '68px minmax(0,1fr)'}>
  <aside class="lateral" aria-label="Menú">
    {#if navAbierto}
      <div class="marca">
        <div class="logo"><img src={logoOfelia} alt="Ofelia" /></div>
        <button
          type="button"
          class="plegar"
          title="Contraer menú"
          aria-label="Contraer menú"
          onclick={() => (navAbierto = false)}
        >
          <Iconos nombre="panel" />
        </button>
      </div>
    {:else}
      <div class="marca plegada">
        <button
          type="button"
          class="simbolo"
          title="Expandir menú"
          aria-label="Expandir menú"
          onclick={() => (navAbierto = true)}
        >
          <img src={simboloOfelia} alt="" />
        </button>
      </div>
    {/if}
    <nav class:plegada={!navAbierto}>
      {#if navAbierto}<span class="grupo">Operación</span>{/if}
      <button
        type="button"
        class="item"
        class:activo={seccion === 'inicio'}
        title="Inicio"
        aria-current={seccion === 'inicio' ? 'page' : undefined}
        onclick={() => ir('inicio')}
      >
        <Iconos nombre="inicio" grosor={1.6} />
        {#if navAbierto}<span>Inicio</span>{:else}<span class="oculto">Inicio</span>{/if}
      </button>
      {#if navAbierto}
        <span class="grupo tareas">Tareas</span>
      {:else}
        <div class="separador"></div>
      {/if}
      {#each SECCIONES_DE_TAREAS as k (k)}
        {@const n = cuentaDe(k)}
        <button
          type="button"
          class="item"
          class:activo={seccion === k}
          title={ROTULOS[k]}
          aria-current={seccion === k ? 'page' : undefined}
          onclick={() => ir(k)}
          data-testid={`menu-${k}`}
        >
          <Iconos nombre={k} grosor={1.6} />
          {#if navAbierto}
            <span class="crece">{ROTULOS[k]}</span>
            {#if n > 0}<span class="pastilla" data-testid={`cuenta-${k}`}>{n}</span>{/if}
          {:else}
            <span class="oculto">{ROTULOS[k]}{n > 0 ? ` (${n})` : ''}</span>
            {#if n > 0}<span class="punto" aria-hidden="true"></span>{/if}
          {/if}
        </button>
      {/each}
    </nav>
  </aside>

  <div class="principal">
    <header class="cabecera">
      <div class="titulos">
        <span class="miga">
          {seccion === 'inicio'
            ? 'Bonita User Application / Inicio'
            : `Bonita User Application / Tareas / ${ROTULOS[seccion]}`}
        </span>
        <h1>{ROTULOS[seccion]}</h1>
      </div>
      <div class="acciones-cabecera">
        {#if usuaria}
          <button
            type="button"
            class="usuaria"
            title="Detalles del usuario"
            bind:this={botonUsuaria}
            aria-haspopup="dialog"
            onclick={() => (usuariaAbierta = true)}
            data-testid="boton-usuaria"
          >
            <span class="quien">
              <span class="nombre">{usuaria.nombre}</span>
              {#if usuaria.rol}<span class="rol">{usuaria.rol}</span>{/if}
            </span>
            <span class="avatar" aria-hidden="true">{usuaria.iniciales}</span>
          </button>
        {/if}
        <!-- Sin «Aplicaciones» (1.7): la consultora solo usa esta aplicación; el directorio de Bonita mostraba la bandeja
             genérica y la administración de parámetros, que no son para ella. -->
      </div>
    </header>

    {#if errorDeCarga}
      <div class="error" role="alert">
        <span>No pudimos consultar tus tareas en Bonita.</span>
        <button type="button" onclick={actualizar}>Reintentar</button>
      </div>
    {/if}

    {#if seccion === 'inicio'}
      <main class="inicio">
        <div class="kpis">
          <button type="button" class="tarjeta kpi" onclick={() => ir('mis')} data-testid="kpi-mis">
            <span class="kpi-titulo">Mis tareas abiertas</span>
            <span class="kpi-valor">{cargando ? '…' : abiertas.length}</span>
            <span class="kpi-nota">
              {vencidas === 0 ? 'Ninguna con vencimiento atrasado' : `${vencidas} con vencimiento atrasado`}
            </span>
          </button>
          <button type="button" class="tarjeta kpi" onclick={() => ir('porvencer')} data-testid="kpi-porvencer">
            <span class="kpi-titulo">Por vencer hoy</span>
            <span class="kpi-valor">{cargando ? '…' : porVencer.length}</span>
            <span class="kpi-nota">Tareas con vencimiento &lt; 24 h</span>
          </button>
          <button type="button" class="tarjeta kpi" onclick={() => ir('realizadas')} data-testid="kpi-realizadas">
            <span class="kpi-titulo">Realizadas esta semana</span>
            <span class="kpi-valor">{cargando ? '…' : estaSemana}</span>
            <span class="kpi-nota">Tareas completadas</span>
          </button>
        </div>
        <div class="dos">
          <section class="tarjeta" aria-labelledby="t-etapas">
            <div class="cab"><h2 id="t-etapas">Mis tareas por etapa</h2></div>
            <div class="etapas">
              {#each etapas as e (e.nombre)}
                <div class="etapa" data-testid="etapa">
                  <span>{e.nombre}</span>
                  <div class="barra"><div style:width={`${(e.cuenta / maxEtapa) * 100}%`}></div></div>
                  <span class="cuenta">{e.cuenta}</span>
                </div>
              {:else}
                <p class="nada">{cargando ? 'Cargando…' : 'Todavía no tienes tareas.'}</p>
              {/each}
            </div>
          </section>
          <section class="tarjeta" aria-labelledby="t-alertas">
            <div class="cab"><h2 id="t-alertas">Alertas operativas</h2></div>
            <div class="alertas">
              {#each alertas as a (a.tarea.id)}
                <button type="button" class="alerta" onclick={() => ir('mis', a.tarea)} data-testid="alerta">
                  <span class="punto-alerta" style:background={a.color}></span>
                  <span class="alerta-texto">
                    <span class="alerta-titulo">{a.motivo} · {a.tarea.nombre}</span>
                    <span class="alerta-meta"
                      >#{a.tarea.caseId}{a.tarea.ticket?.cliente ? ` · ${a.tarea.ticket.cliente}` : ''}{usuaria
                        ? ` · ${nombreCorto(usuaria.nombre)}`
                        : ''}</span
                    >
                  </span>
                </button>
              {:else}
                <div class="vacio">
                  <div class="circulo"><Iconos nombre="realizadas" tam={20} /></div>
                  <span class="vacio-titulo">{completando || cargando ? 'Revisando…' : 'Sin alertas'}</span>
                  <span class="vacio-texto">No hay tareas vencidas, por vencer ni de prioridad alta.</span>
                </div>
              {/each}
            </div>
          </section>
        </div>
        <section class="tarjeta tabla-tarjeta" aria-labelledby="t-proximas">
          <div class="cab"><h2 id="t-proximas">Próximas tareas</h2></div>
          <div class="tabla-envoltura">
            <table>
              <thead>
                <tr>
                  <th style="width:30%">Tarea</th>
                  <th style="width:28%">Cliente</th>
                  <th style="width:12%">Prioridad</th>
                  <th style="width:17%">Fecha límite</th>
                  <th style="width:13%">Vencimiento</th>
                </tr>
              </thead>
              <tbody>
                {#each proximas as t (t.id)}
                  {@const p = prioridadDe(t.ticket?.prioridad)}
                  {@const v = venc(t)}
                  <tr onclick={() => ir('mis', t)} data-testid="proxima">
                    <td>
                      <div class="celda-tarea">
                        <button
                          type="button"
                          class="nombre-tarea"
                          onclick={(e) => {
                            e.stopPropagation();
                            ir('mis', t);
                          }}>{t.nombre}</button
                        >
                        <span class="sub">#{t.caseId} · {t.proceso}</span>
                      </div>
                    </td>
                    <td class="cliente">{t.ticket?.cliente ?? (t.sinDatosHubspot ? 'No disponible' : '—')}</td>
                    <td>
                      {#if p}<span class="prio" style:background={p.fondo} style:color={p.color}>{p.texto}</span
                        >{:else}—{/if}
                    </td>
                    <td class="nowrap">{fechaLarga(venceDe(t))}</td>
                    <td>
                      <span class="sla"
                        ><span class="sla-punto" style:background={COLOR_VENCIMIENTO[v]}></span>{ROTULO_VENCIMIENTO[
                          v
                        ]}</span
                      >
                    </td>
                  </tr>
                {:else}
                  <tr class="sin-filas"><td colspan="5" class="nada">{cargando ? 'Cargando…' : 'No tienes tareas abiertas.'}</td></tr>
                {/each}
              </tbody>
            </table>
          </div>
        </section>
      </main>
    {:else}
      <main class="vista-tareas">
        <section class="tarjeta lista" aria-labelledby="t-lista">
          <div class="lista-cab">
            <h2 id="t-lista">Lista de tareas</h2>
            <span class="rango">{rango}</span>
            <button type="button" class="cuadrado" title="Actualizar" aria-label="Actualizar" onclick={actualizar}>
              <span class="giro" style:transform={`rotate(${giros * 360}deg)`}><Iconos nombre="actualizar" tam={15} /></span>
            </button>
            {#if conPanel}
              <button
                type="button"
                class="cuadrado"
                title={panelAbierto ? 'Ocultar detalle' : 'Mostrar detalle'}
                aria-label={panelAbierto ? 'Ocultar detalle' : 'Mostrar detalle'}
                aria-pressed={panelAbierto}
                onclick={() => (panelAbierto = !panelAbierto)}
              >
                <Iconos nombre="panelDerecho" tam={15} />
              </button>
            {/if}
          </div>
          <div class="filtros">
            <div class="buscar">
              <span class="lupa"><Iconos nombre="buscar" tam={15} /></span>
              <input
                type="search"
                aria-label="Buscar por nombre de tarea"
                placeholder="Buscar por nombre de tarea"
                bind:value={busqueda}
              />
            </div>
            <select aria-label="Proceso" bind:value={proceso}>
              <option value="todos">Proceso: Todos</option>
              {#each procesos as p (p)}<option value={p}>{p}</option>{/each}
            </select>
            <input class="caso" aria-label="ID del caso" placeholder="ID del caso" inputmode="numeric" bind:value={caso} />
          </div>
          <div class="filas">
            <div class="fila encabezado" aria-hidden="true">
              <span></span><span class="corta">Nombre de tarea</span><span>Proceso</span><span class="der">Vencimiento</span>
            </div>
            {#each lista as t (t.id)}
              {@const elegida = sel?.id === t.id}
              <button
                type="button"
                class="fila"
                class:elegida
                aria-pressed={conPanel ? elegida : undefined}
                onclick={() => {
                  seleccionId = t.id;
                  panelAbierto = true;
                  aviso = '';
                }}
                data-testid="fila-tarea"
              >
                <span class="casilla" aria-hidden="true"></span>
                <span class="fila-nombre">{t.nombre}</span>
                <span class="fila-proceso">{t.proceso}</span>
                <span class="fila-vence" title={fechaLarga(venceDe(t))}>{fechaCorta(venceDe(t))}</span>
              </button>
            {/each}
            {#if lista.length === 0}
              <div class="vacio">
                <div class="circulo"><Iconos nombre="realizadas" tam={20} /></div>
                {#if cargando}
                  <span class="vacio-titulo">Cargando…</span>
                {:else}
                  <span class="vacio-titulo">{datos.length ? 'Sin resultados' : 'No hay tareas aquí'}</span>
                  <span class="vacio-texto">{datos.length ? 'Ajusta la búsqueda o los filtros.' : VACIO[seccion]}</span>
                {/if}
              </div>
            {/if}
          </div>
          <div class="lista-pie">
            <button type="button" class="liberar" disabled={!puedeLiberar} onclick={liberar}>
              <Iconos nombre="liberar" tam={14} />Liberar
            </button>
            <span class="aviso" role="status">{aviso}</span>
            <span class="rango-pie">{rango}</span>
          </div>
        </section>

        {#if verPanel}
          <section class="tarjeta panel" aria-label="Detalle de la tarea">
            <div class="pestanas">
              <div role="tablist" aria-label="Detalle" class="tablist">
                {#each PESTANAS as [k, r] (k)}
                  <button
                    type="button"
                    role="tab"
                    class="pestana"
                    class:activa={pestana === k}
                    aria-selected={pestana === k}
                    onclick={() => (pestana = k)}>{r}</button
                  >
                {/each}
              </div>
              <div class="crece"></div>
              <button
                type="button"
                class="icono"
                title="Asignarme la tarea"
                aria-label="Asignarme la tarea"
                disabled={!puedeAsignarme}
                onclick={asignarme}
              >
                <Iconos nombre="asignarme" />
              </button>
              {#if urlPanel}
                <a
                  class="icono"
                  href={urlPanel}
                  target="_blank"
                  rel="noopener"
                  title="Abrir en una pestaña nueva"
                  aria-label="Abrir en una pestaña nueva"
                >
                  <Iconos nombre="abrir" />
                </a>
              {/if}
            </div>
            {#if !sel}
              <div class="ninguna">Selecciona una tarea para ver su formulario.</div>
            {:else if pestana === 'form'}
              {#key sel.id}
                <iframe id="bonitaframePortalTarea" src={urlDelFormularioDeTarea(sel.id)} title="Formulario de la tarea"
                ></iframe>
              {/key}
            {:else if pestana === 'global'}
              {#key sel.caseId}
                <iframe
                  id="bonitaframePortalCaso"
                  src={urlDelResumenDeCaso(sel.caseId)}
                  title={`Vista global del caso #${sel.caseId}`}
                ></iframe>
              {/key}
            {:else if comentarios && comentarios.length}
              <ol class="comentarios" data-testid="comentarios">
                {#each comentarios as c (c.id)}
                  <li>
                    <span class="c-meta"><strong>{c.autor}</strong> · {fechaPost(c.fecha)}</span>
                    <span class="c-texto">{c.contenido}</span>
                  </li>
                {/each}
              </ol>
            {:else}
              <div class="otro">
                <div class="circulo"><Iconos nombre="comentario" tam={20} /></div>
                {#if errorComentarios}
                  <span class="vacio-titulo">No se pudieron leer los comentarios</span>
                  <span class="vacio-texto">Actualiza e inténtalo de nuevo.</span>
                {:else if comentarios === null}
                  <span class="vacio-titulo">Cargando comentarios…</span>
                {:else}
                  <span class="vacio-titulo">Sin comentarios</span>
                  <span class="vacio-texto">Los comentarios del caso aparecerán aquí.</span>
                {/if}
              </div>
            {/if}
          </section>
        {/if}
      </main>
    {/if}
  </div>

  {#if usuariaAbierta && usuaria}
    <DialogoUsuario
      {usuaria}
      {idiomas}
      idioma={idiomaActual()}
      alCerrar={cerrarUsuaria}
      alAplicarIdioma={aplicarIdioma}
      alSalir={() => s.navegar(URL_SALIR)}
    />
  {/if}
</div>

<style>
  :global(html),
  :global(body) {
    margin: 0;
    height: 100%;
    background: #f6f3f4;
  }
  .portal {
    height: 100vh;
    display: grid;
    overflow: hidden;
    background: #f6f3f4;
    font-family: Karla, sans-serif;
    font-size: 14px;
    line-height: normal;
    color: #3a3034;
    -webkit-font-smoothing: antialiased;
  }
  .portal :global(*) {
    box-sizing: border-box;
  }
  button {
    font-family: inherit;
  }
  button:focus-visible,
  a:focus-visible,
  input:focus-visible,
  select:focus-visible {
    outline: 2px solid #7a1f42;
    outline-offset: 2px;
  }
  .oculto {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip: rect(0 0 0 0);
    white-space: nowrap;
  }
  .crece {
    flex: 1;
  }

  /* ── Menú lateral ─────────────────────────────────────────── */
  .lateral {
    background: linear-gradient(175deg, #6a1b38 0%, #4e1329 55%, #360c1d 100%);
    color: #fff;
    display: flex;
    flex-direction: column;
    min-width: 0;
    overflow: hidden;
  }
  .marca {
    padding: 18px 16px 16px;
    display: flex;
    align-items: center;
    gap: 10px;
    border-bottom: 1px solid rgba(255, 255, 255, 0.1);
  }
  .marca.plegada {
    padding: 16px 0;
    justify-content: center;
  }
  .logo {
    background: #fff;
    border-radius: 6px;
    padding: 5px 10px;
    display: flex;
    align-items: center;
    flex: none;
  }
  .logo img {
    height: 30px;
    display: block;
  }
  .plegar {
    margin-left: auto;
    flex: none;
    width: 30px;
    height: 30px;
    padding: 0;
    border: 0;
    border-radius: 6px;
    background: transparent;
    color: rgba(255, 255, 255, 0.75);
    cursor: pointer;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .plegar:hover {
    background: rgba(255, 255, 255, 0.09);
    color: #fff;
  }
  .simbolo {
    width: 40px;
    height: 40px;
    padding: 0;
    border: 0;
    background: #fff;
    border-radius: 6px;
    display: flex;
    align-items: center;
    justify-content: center;
    overflow: hidden;
    cursor: pointer;
    transition: box-shadow 0.15s cubic-bezier(0.4, 0, 0.2, 1);
  }
  .simbolo:hover {
    box-shadow: 0 0 0 3px rgba(255, 255, 255, 0.3);
  }
  .simbolo img {
    width: 32px;
    height: 32px;
    display: block;
  }
  nav {
    flex: 1;
    padding: 16px 10px;
    display: flex;
    flex-direction: column;
    gap: 4px;
    overflow: auto;
  }
  nav.plegada {
    padding: 16px 12px;
  }
  .grupo {
    padding: 6px 10px;
    font-family: Poppins, sans-serif;
    font-size: 10.5px;
    font-weight: 600;
    letter-spacing: 1.2px;
    text-transform: uppercase;
    color: #e9a9be;
  }
  .grupo.tareas {
    margin-top: 14px;
  }
  .separador {
    height: 1px;
    margin: 10px 6px;
    background: rgba(255, 255, 255, 0.14);
  }
  .item {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: flex-start;
    gap: 10px;
    width: 100%;
    padding: 9px 10px;
    border: 1px solid transparent;
    border-radius: 6px;
    background: transparent;
    color: #fff;
    cursor: pointer;
    text-align: left;
    font-family: Karla, sans-serif;
    font-size: 14.5px;
    font-weight: 400;
    transition: background 0.15s cubic-bezier(0.4, 0, 0.2, 1);
  }
  nav.plegada .item {
    justify-content: center;
  }
  .item:hover {
    background: rgba(255, 255, 255, 0.09);
  }
  .item.activo {
    background: rgba(255, 255, 255, 0.14);
    border-color: rgba(255, 255, 255, 0.28);
    font-weight: 600;
  }
  .pastilla {
    min-width: 22px;
    height: 20px;
    padding: 0 6px;
    border-radius: 999px;
    background: #fff;
    color: #5e1832;
    font-family: Poppins, sans-serif;
    font-size: 11px;
    font-weight: 700;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .punto {
    position: absolute;
    top: 5px;
    right: 9px;
    width: 8px;
    height: 8px;
    border-radius: 999px;
    background: #fff;
    box-shadow: 0 0 0 2px #5e1832;
  }

  /* ── Cabecera ─────────────────────────────────────────────── */
  .principal {
    display: flex;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
  }
  .cabecera {
    flex: none;
    background: #fff;
    border-bottom: 1px solid #eadde2;
    padding: 12px 24px;
    display: flex;
    align-items: center;
    gap: 16px;
  }
  .titulos {
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }
  .miga {
    font-family: Poppins, sans-serif;
    font-size: 10.5px;
    font-weight: 600;
    letter-spacing: 1.2px;
    text-transform: uppercase;
    color: #7a6b71;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  h1 {
    margin: 0;
    font-family: Poppins, sans-serif;
    font-size: 22px;
    font-weight: 700;
    line-height: 1.2;
    color: #3f0f21;
    letter-spacing: -0.01em;
  }
  .acciones-cabecera {
    display: flex;
    align-items: center;
    gap: 10px;
  }
  .usuaria {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 4px 4px 4px 10px;
    border: 0;
    border-radius: 999px;
    background: transparent;
    cursor: pointer;
  }
  .usuaria:hover {
    background: #f7ebef;
  }
  .quien {
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    line-height: 1.25;
  }
  .quien .nombre {
    font-family: Poppins, sans-serif;
    font-size: 13px;
    font-weight: 500;
    color: #3f0f21;
  }
  .quien .rol {
    font-size: 12px;
    color: #7a6b71;
  }
  .avatar {
    width: 34px;
    height: 34px;
    border-radius: 999px;
    background: #5e1832;
    color: #fff;
    display: flex;
    align-items: center;
    justify-content: center;
    font-family: Poppins, sans-serif;
    font-weight: 600;
    font-size: 13px;
  }
  .apps {
    width: 34px;
    height: 34px;
    border-radius: 6px;
    color: #5e1832;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .apps:hover {
    background: #f7ebef;
    color: #5e1832;
  }
  .error {
    margin: 16px 20px 0;
    padding: 10px 14px;
    border: 1px solid #fecaca;
    border-radius: 6px;
    background: #fef2f2;
    color: #b91c1c;
    display: flex;
    align-items: center;
    gap: 12px;
  }
  .error button {
    margin-left: auto;
    height: 32px;
    padding: 0 12px;
    border: 1px solid #fecaca;
    border-radius: 6px;
    background: #fff;
    color: #b91c1c;
    font-family: Poppins, sans-serif;
    font-weight: 600;
    cursor: pointer;
  }

  /* ── Tarjetas ─────────────────────────────────────────────── */
  .tarjeta {
    background: #fff;
    border: 1px solid #eadde2;
    border-radius: 6px;
    box-shadow:
      0 1px 3px rgba(40, 10, 20, 0.06),
      0 4px 12px rgba(40, 10, 20, 0.04);
  }
  .cab {
    padding: 16px 20px;
    border-bottom: 1px solid #eadde2;
  }
  h2 {
    margin: 0;
    font-family: Poppins, sans-serif;
    font-size: 15px;
    font-weight: 600;
    line-height: 1.5;
    color: #3f0f21;
  }

  /* ── Inicio ───────────────────────────────────────────────── */
  .inicio {
    flex: 1;
    min-height: 0;
    overflow: auto;
    padding: 20px;
    display: flex;
    flex-direction: column;
    gap: 16px;
  }
  .kpis {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
    gap: 16px;
  }
  .kpi {
    text-align: left;
    padding: 20px 22px;
    cursor: pointer;
    display: flex;
    flex-direction: column;
    gap: 6px;
    transition:
      transform 0.15s cubic-bezier(0.4, 0, 0.2, 1),
      box-shadow 0.15s;
  }
  .kpi:hover {
    transform: translateY(-2px);
    box-shadow: 0 8px 20px rgba(94, 24, 50, 0.12);
  }
  .kpi-titulo {
    font-family: Poppins, sans-serif;
    font-size: 14px;
    font-weight: 600;
    color: #3f0f21;
  }
  .kpi-valor {
    font-family: Poppins, sans-serif;
    font-size: 46px;
    font-weight: 700;
    line-height: 1.1;
    letter-spacing: -0.03em;
    color: #3f0f21;
  }
  .kpi-nota {
    font-size: 13px;
    color: #7a6b71;
  }
  .dos {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(340px, 100%), 1fr));
    gap: 16px;
    align-items: start;
  }
  .etapas {
    padding: 16px 20px;
    display: flex;
    flex-direction: column;
    gap: 14px;
  }
  .etapa {
    display: grid;
    grid-template-columns: minmax(0, 170px) minmax(0, 1fr) 24px;
    align-items: center;
    gap: 14px;
    font-size: 14px;
    color: #3a3034;
  }
  .barra {
    height: 8px;
    border-radius: 999px;
    background: #f1e7ea;
    overflow: hidden;
  }
  .barra div {
    height: 100%;
    border-radius: 999px;
    background: #7a1f42;
  }
  .cuenta {
    text-align: right;
    font-family: Poppins, sans-serif;
    font-size: 14px;
    font-weight: 600;
    color: #3f0f21;
  }
  .nada {
    margin: 0;
    font-size: 14px;
    color: #7a6b71;
  }
  .alertas {
    padding: 6px 20px 8px;
    display: flex;
    flex-direction: column;
  }
  .alerta {
    display: flex;
    gap: 12px;
    align-items: flex-start;
    padding: 12px 0;
    border: 0;
    border-bottom: 1px solid #f1e7ea;
    background: transparent;
    text-align: left;
    cursor: pointer;
  }
  .alerta:hover {
    background: #fbf4f6;
  }
  .punto-alerta {
    flex: none;
    margin-top: 6px;
    width: 8px;
    height: 8px;
    border-radius: 999px;
  }
  .alerta-texto {
    display: flex;
    flex-direction: column;
    gap: 3px;
    min-width: 0;
  }
  .alerta-titulo {
    font-family: Poppins, sans-serif;
    font-size: 14px;
    font-weight: 600;
    color: #3f0f21;
  }
  .alerta-meta {
    font-size: 13px;
    color: #7a6b71;
  }
  .tabla-tarjeta {
    min-width: 0;
  }
  .tabla-envoltura {
    overflow-x: auto;
    padding: 12px 20px 8px;
  }
  table {
    width: 100%;
    min-width: 640px;
    border-collapse: collapse;
    table-layout: fixed;
  }
  th {
    padding: 11px 16px;
    text-align: left;
    font-family: Poppins, sans-serif;
    font-size: 10.5px;
    font-weight: 700;
    letter-spacing: 1px;
    text-transform: uppercase;
    color: #3f0f21;
    background: #f7ebef;
  }
  th:first-child {
    border-radius: 4px 0 0 0;
  }
  th:last-child {
    border-radius: 0 4px 0 0;
  }
  td {
    padding: 14px 16px;
    border-bottom: 1px solid #f1e7ea;
    vertical-align: middle;
    font-size: 14px;
    color: #3a3034;
  }
  tbody tr {
    cursor: pointer;
  }
  tbody tr:hover {
    background: #fbf4f6;
  }
  tbody tr.sin-filas {
    cursor: default;
  }
  tbody tr.sin-filas:hover {
    background: transparent;
  }
  .celda-tarea {
    display: flex;
    flex-direction: column;
    gap: 3px;
  }
  .nombre-tarea {
    padding: 0;
    border: 0;
    background: transparent;
    text-align: left;
    cursor: pointer;
    font-family: Poppins, sans-serif;
    font-size: 14px;
    font-weight: 600;
    color: #3f0f21;
  }
  .sub {
    font-size: 12.5px;
    color: #7a6b71;
  }
  .cliente {
    line-height: 1.4;
  }
  .prio {
    display: inline-flex;
    padding: 3px 10px;
    border-radius: 999px;
    font-family: Poppins, sans-serif;
    font-size: 11.5px;
    font-weight: 600;
  }
  .nowrap {
    white-space: nowrap;
  }
  .sla {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    font-size: 13.5px;
  }
  .sla-punto {
    width: 8px;
    height: 8px;
    border-radius: 999px;
  }

  /* ── Tareas ───────────────────────────────────────────────── */
  .vista-tareas {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-wrap: wrap;
    align-content: stretch;
    gap: 16px;
    padding: 16px 20px 20px;
    overflow: auto;
  }
  .lista {
    flex: 1 1 360px;
    min-width: 0;
    min-height: 460px;
    display: flex;
    flex-direction: column;
    overflow: hidden;
  }
  .lista-cab {
    padding: 14px 18px;
    border-bottom: 1px solid #eadde2;
    display: flex;
    align-items: center;
    gap: 10px;
  }
  .lista-cab h2 {
    flex: 1;
  }
  .rango {
    font-family: Poppins, sans-serif;
    font-size: 12px;
    font-weight: 600;
    color: #7a6b71;
  }
  .rango-pie {
    font-size: 13px;
    color: #7a6b71;
  }
  .cuadrado {
    width: 32px;
    height: 32px;
    border: 1px solid #eadde2;
    border-radius: 6px;
    background: #fff;
    color: #5e1832;
    cursor: pointer;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 0;
  }
  .cuadrado:hover {
    background: #f7ebef;
  }
  .giro {
    display: flex;
    transition: transform 0.4s cubic-bezier(0.4, 0, 0.2, 1);
  }
  .filtros {
    padding: 14px 18px;
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    border-bottom: 1px solid #f1e7ea;
    background: #fbf8f9;
  }
  .buscar {
    position: relative;
    flex: 2 1 220px;
    display: flex;
    align-items: center;
  }
  .lupa {
    position: absolute;
    left: 11px;
    display: flex;
    color: #9a8a90;
    pointer-events: none;
  }
  .filtros input,
  .filtros select {
    height: 38px;
    font-family: Karla, sans-serif;
    font-size: 14px;
    color: #3f0f21;
    background: #fff;
    border: 1px solid #dcccd2;
    border-radius: 4px;
    outline: none;
    margin: 0;
  }
  .filtros input:focus,
  .filtros select:focus {
    border-color: #7a1f42;
    box-shadow: 0 0 0 3px rgba(122, 31, 66, 0.14);
  }
  .buscar input {
    width: 100%;
    padding: 0 12px 0 34px;
    -webkit-appearance: none;
    appearance: none;
  }
  .filtros select {
    flex: 1 1 150px;
    padding: 0 10px;
    cursor: pointer;
  }
  .filtros .caso {
    flex: 1 1 120px;
    min-width: 0;
    padding: 0 12px;
  }
  .filas {
    flex: 1;
    min-height: 0;
    overflow: auto;
  }
  .fila {
    display: grid;
    grid-template-columns: 28px minmax(0, 1.6fr) minmax(0, 1fr) 92px;
    align-items: center;
    gap: 8px;
    width: 100%;
    padding: 12px 18px;
    border: 0;
    border-bottom: 1px solid #f1e7ea;
    background: #fff;
    text-align: left;
    cursor: pointer;
    transition: background 0.15s;
  }
  .fila:hover {
    background: #fbf4f6;
  }
  .fila.elegida {
    background: #f7ebef;
    box-shadow: inset 3px 0 0 #7a1f42;
  }
  .fila.encabezado {
    padding: 10px 18px;
    border-bottom: 1px solid #eadde2;
    font-family: Poppins, sans-serif;
    font-size: 10.5px;
    font-weight: 600;
    letter-spacing: 1px;
    text-transform: uppercase;
    color: #7a6b71;
    cursor: default;
  }
  .fila.encabezado:hover {
    background: #fff;
  }
  .corta {
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .der {
    text-align: right;
  }
  .casilla {
    width: 16px;
    height: 16px;
    border-radius: 3px;
    border: 1.5px solid #c9b3bb;
  }
  .fila-nombre {
    font-family: Poppins, sans-serif;
    font-size: 13.5px;
    font-weight: 600;
    color: #3f0f21;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .fila-proceso {
    font-size: 14px;
    color: #5a4a50;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .fila-vence {
    text-align: right;
    font-size: 14px;
    color: #7a6b71;
  }
  .vacio,
  .otro {
    padding: 48px 24px;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 10px;
    text-align: center;
  }
  .otro {
    flex: 1;
    justify-content: center;
    padding: 32px;
  }
  .circulo {
    width: 44px;
    height: 44px;
    border-radius: 999px;
    background: #f7ebef;
    color: #7a1f42;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .vacio-titulo {
    font-family: Poppins, sans-serif;
    font-size: 14px;
    font-weight: 600;
    color: #3f0f21;
  }
  .vacio-texto {
    font-size: 13.5px;
    color: #7a6b71;
  }
  .lista-pie {
    flex: none;
    padding: 10px 18px;
    border-top: 1px solid #eadde2;
    background: #fbf8f9;
    display: flex;
    align-items: center;
    gap: 10px;
  }
  .liberar {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    height: 32px;
    padding: 0 12px;
    border: 1px solid #dcccd2;
    border-radius: 6px;
    background: #fff;
    color: #5e1832;
    font-family: Poppins, sans-serif;
    font-size: 12.5px;
    font-weight: 600;
    cursor: pointer;
  }
  .liberar:hover:not(:disabled) {
    background: #f7ebef;
  }
  .liberar:disabled {
    opacity: 0.5;
    cursor: default;
  }
  .aviso {
    flex: 1;
    font-size: 13px;
    color: #5e1832;
  }

  /* ── Panel de detalle ─────────────────────────────────────── */
  .panel {
    flex: 1.6 1 520px;
    min-width: 0;
    min-height: 560px;
    display: flex;
    flex-direction: column;
    overflow: hidden;
  }
  .pestanas {
    flex: none;
    padding: 0 10px 0 18px;
    border-bottom: 1px solid #eadde2;
    display: flex;
    align-items: center;
    gap: 4px;
  }
  .tablist {
    display: flex;
    gap: 4px;
  }
  .pestana {
    height: 48px;
    padding: 0 12px;
    border: 0;
    border-bottom: 2px solid transparent;
    margin-bottom: -1px;
    background: transparent;
    color: #7a6b71;
    font-family: Poppins, sans-serif;
    font-size: 13px;
    font-weight: 500;
    cursor: pointer;
    white-space: nowrap;
  }
  .pestana:hover {
    color: #5e1832;
  }
  .pestana.activa {
    border-bottom-color: #7a1f42;
    color: #5e1832;
    font-weight: 600;
  }
  .icono {
    width: 32px;
    height: 32px;
    border: 0;
    border-radius: 6px;
    background: transparent;
    color: #5e1832;
    cursor: pointer;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 0;
  }
  .icono:hover {
    background: #f7ebef;
    color: #5e1832;
  }
  .icono:disabled {
    opacity: 0.4;
    cursor: default;
    background: transparent;
  }
  iframe {
    flex: 1;
    width: 100%;
    border: 0;
    background: #f4f6f9;
  }
  .ninguna {
    flex: 1;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 32px;
    font-size: 14px;
    color: #7a6b71;
  }
  .comentarios {
    flex: 1;
    margin: 0;
    padding: 8px 20px;
    list-style: none;
    overflow: auto;
  }
  .comentarios li {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 12px 0;
    border-bottom: 1px solid #f1e7ea;
  }
  .c-meta {
    font-size: 12.5px;
    color: #7a6b71;
  }
  .c-meta strong {
    font-family: Poppins, sans-serif;
    font-weight: 600;
    color: #3f0f21;
  }
  .c-texto {
    font-size: 14px;
    color: #3a3034;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
</style>
