<script lang="ts">
  /**
   * Página propia `portalTareas` (recurso `custompage_portalTareas`): la página de inicio de la aplicación
   * hubspotBonita. Sigue el diseño «Ofelia Inicio» de la usuaria (menú lateral blanco plegable, cabecera con la persona,
   * Inicio con indicadores, etapas, alertas y próximas tareas; Por vencer; Tareas realizadas; Mis tareas con su
   * formulario, comentarios y recorrido; diálogo de perfil y aviso flotante) con datos reales: ver `datos.ts` para de
   * dónde sale cada uno. Lo que habla fuera pasa por `servicios.ts` (las pruebas lo sustituyen).
   *
   * Diferencias con el diseño, a propósito: sin el botón «Aplicaciones» (lleva a vistas de Bonita que la consultora no
   * usa), sin la cabecera del caso dentro del panel (la trae el propio formulario) y con los pasos reales del proceso.
   *
   * La barra superior del layout de Bonita la oculta `main.ts` (y el tema), así que el menú lateral ocupa toda la altura.
   */
  import { onMount } from 'svelte';
  import { escucharAlMarco } from '$lib/bonita/marco';
  import './portal.css';
  import DialogoUsuario from './DialogoUsuario.svelte';
  import ListaDeTickets from './ListaDeTickets.svelte';
  import MenuLateral from './MenuLateral.svelte';
  import VistaInicio from './VistaInicio.svelte';
  import VistaMisTareas from './VistaMisTareas.svelte';
  import { URL_SALIR, claveDe, fotoValida, porVencimiento, type Tarea, type Usuaria } from './datos';
  import { SERVICIOS_REALES, type Servicios } from './servicios';
  import { ANCHO_MOVIL, TITULOS, type Pestana, type Seccion } from './vistas';

  interface Props {
    servicios?: Partial<Servicios>;
  }
  const { servicios = {} }: Props = $props();
  // svelte-ignore state_referenced_locally
  const s: Servicios = { ...SERVICIOS_REALES, ...servicios };

  const esMovil = () => typeof window !== 'undefined' && window.innerWidth <= ANCHO_MOVIL;

  let seccion = $state<Seccion>('inicio');
  let expandido = $state(typeof window === 'undefined' || window.innerWidth > 768);
  let seleccion = $state<string | null>(null);
  let cerrado = $state(false);
  let pestana = $state<Pestana>('form');
  let perfilAbierto = $state(false);
  let botonPerfil: HTMLButtonElement | undefined = $state();

  let usuaria = $state<Usuaria | null>(null);
  let foto = $state('');
  let abiertas = $state<Tarea[]>([]);
  let realizadas = $state<Tarea[]>([]);
  let totalRealizadas = $state(0);
  let cargando = $state(true);
  let errorDeCarga = $state(false);
  let completando = $state(false);
  let ahora = $state(s.ahora());
  let aviso = $state('');
  let relojDelAviso: ReturnType<typeof setTimeout> | undefined;

  function avisar(mensaje: string): void {
    aviso = mensaje;
    clearTimeout(relojDelAviso);
    relojDelAviso = setTimeout(() => (aviso = ''), 2600);
  }

  let turno = 0;
  /** Vuelve a consultar todo; `true` si la lista llegó (aunque HubSpot no respondiera). */
  async function cargar(): Promise<boolean> {
    const mio = ++turno;
    errorDeCarga = false;
    try {
      if (!usuaria) {
        usuaria = await s.usuaria();
        foto = fotoValida(s.leerFoto(usuaria));
      }
      const [a, r] = await Promise.all([s.abiertas(usuaria.id), s.realizadas(usuaria.id)]);
      if (mio !== turno) return false;
      abiertas = a;
      realizadas = r.tareas;
      totalRealizadas = r.total;
      ahora = s.ahora();
      cargando = false;
      completando = true;
      const completas = await s.completar([...a, ...r.tareas]);
      if (mio !== turno) return false;
      abiertas = completas.slice(0, a.length);
      realizadas = completas.slice(a.length);
      return true;
    } catch {
      if (mio !== turno) return false;
      errorDeCarga = true;
      cargando = false;
      return false;
    } finally {
      if (mio === turno) completando = false;
    }
  }

  onMount(() => {
    void cargar();
    const dejar = escucharAlMarco((m) => {
      if (m.message === 'success') {
        seleccion = null;
        void cargar();
      }
    });
    const reloj = setInterval(() => (ahora = s.ahora()), 60_000);
    return () => {
      dejar();
      clearInterval(reloj);
      clearTimeout(relojDelAviso);
    };
  });

  const porVencer = $derived(porVencimiento(abiertas));

  // -------------------------------------------------------------------------------------------- acciones
  function ir(k: Seccion): void {
    seccion = k;
    if (esMovil()) expandido = false;
  }

  function elegir(t: Tarea): void {
    seleccion = claveDe(t);
    cerrado = false;
    pestana = 'form';
  }

  /** Desde Inicio, Por vencer o Tareas realizadas: la tarea se abre en Mis tareas. */
  function abrir(t: Tarea): void {
    elegir(t);
    ir('mis');
  }

  function cerrarPanel(): void {
    seleccion = null;
    cerrado = true;
  }

  async function actualizar(): Promise<void> {
    if (await cargar()) avisar('Lista actualizada');
  }

  function cerrarPerfil(): void {
    perfilAbierto = false;
    botonPerfil?.focus();
  }

  /** Sube la foto (recortada a 240 px) como icono del usuario en Bonita; si Bonita no la guarda, se queda la anterior. */
  async function cambiarFoto(archivo: File): Promise<void> {
    if (!usuaria) return;
    let nueva = '';
    try {
      nueva = fotoValida(await s.recortarFoto(archivo));
      if (!nueva) throw new Error('foto no válida');
    } catch {
      avisar('No se pudo usar esa imagen');
      return;
    }
    try {
      await s.guardarFoto(nueva);
      foto = nueva;
      void s.refrescarLayout(usuaria.id);
      avisar('Foto actualizada');
    } catch {
      avisar('No se pudo guardar la foto en Bonita');
    }
  }

  async function quitarFoto(): Promise<void> {
    if (!usuaria) return;
    try {
      await s.guardarFoto('');
      foto = '';
      void s.refrescarLayout(usuaria.id);
      avisar('Foto quitada');
    } catch {
      avisar('No se pudo quitar la foto en Bonita');
    }
  }
</script>

<div class="ofelia">
  <MenuLateral
    {seccion}
    {expandido}
    abiertas={cargando ? null : abiertas.length}
    {usuaria}
    {foto}
    alIr={ir}
    alPlegar={() => (expandido = !expandido)}
    alPerfil={() => (perfilAbierto = true)}
    alSalir={() => s.navegar(URL_SALIR)}
  />

  <div class="principal">
    <header class="cabecera">
      <div class="titulos">
        <h1 id="titulo-vista">{TITULOS[seccion]}</h1>
        <p class="miga">Bonita User Application / {TITULOS[seccion]}</p>
      </div>
      {#if usuaria}
        <div class="persona">
          <div class="quien">
            <p class="nombre">{usuaria.nombre}</p>
            {#if usuaria.rol}<p class="rol">{usuaria.rol}</p>{/if}
          </div>
          <button
            type="button"
            class="avatar"
            title="Mi perfil"
            aria-label="Mi perfil"
            aria-haspopup="dialog"
            style:background-image={foto ? `url("${foto}")` : undefined}
            bind:this={botonPerfil}
            onclick={() => (perfilAbierto = true)}
            data-testid="boton-usuaria"
          >
            {#if !foto}<span aria-hidden="true">{usuaria.iniciales}</span>{/if}
          </button>
        </div>
      {/if}
      <!-- Sin el botón «Aplicaciones» del diseño: llevaba al directorio de Bonita (bandeja genérica, administración de
           parámetros), que la consultora no usa (decisión de la usuaria, 1.7). -->
    </header>

    {#if errorDeCarga}
      <div class="error-carga" role="alert">
        <span>No pudimos consultar tus tareas en Bonita.</span>
        <button type="button" onclick={actualizar}>Reintentar</button>
      </div>
    {/if}

    <main class="vista" aria-labelledby="titulo-vista">
      {#if seccion === 'inicio'}
        <VistaInicio {abiertas} {realizadas} {usuaria} {ahora} {cargando} {completando} alIr={ir} alAbrir={abrir} />
      {:else if seccion === 'porvencer'}
        <ListaDeTickets
          tipo="porvencer"
          tareas={porVencer}
          todas={abiertas}
          total={abiertas.length}
          {ahora}
          {cargando}
          {completando}
          alAbrir={abrir}
        />
      {:else if seccion === 'realizadas'}
        <ListaDeTickets
          tipo="realizadas"
          tareas={realizadas}
          todas={[...abiertas, ...realizadas]}
          total={totalRealizadas}
          {ahora}
          {cargando}
          {completando}
          alAbrir={abrir}
        />
      {:else}
        <VistaMisTareas
          {abiertas}
          {realizadas}
          {cargando}
          {completando}
          {seleccion}
          {cerrado}
          {pestana}
          comentarios={s.comentarios}
          historial={s.historial}
          comentar={s.comentar}
          alElegir={elegir}
          alCerrar={cerrarPanel}
          alCambiarPestana={(p) => (pestana = p)}
          alActualizar={actualizar}
          {avisar}
        />
      {/if}
    </main>
  </div>

  <!-- La región viva existe siempre (así el lector de pantalla anuncia cada aviso); el aviso visible, solo con texto. -->
  <div role="status" aria-live="polite">
    {#if aviso}
      <div class="aviso" data-testid="aviso"><span class="aviso-punto" aria-hidden="true"></span>{aviso}</div>
    {/if}
  </div>

  {#if perfilAbierto && usuaria}
    <DialogoUsuario
      {usuaria}
      {foto}
      alCambiarFoto={cambiarFoto}
      alQuitarFoto={quitarFoto}
      alSalir={() => s.navegar(URL_SALIR)}
      alCerrar={cerrarPerfil}
    />
  {/if}
</div>
