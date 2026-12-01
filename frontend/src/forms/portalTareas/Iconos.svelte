<script lang="ts" module>
  /** Los iconos del diseño «Ofelia Inicio» (trazos de 24×24), decorativos: quien los usa pone el nombre accesible. */
  export type NombreDeIcono =
    | 'panel'
    | 'inicio'
    | 'mis'
    | 'porvencer'
    | 'realizadas'
    | 'kpiAbiertas'
    | 'ticket'
    | 'actualizar'
    | 'buscar'
    | 'cerrar'
    | 'portapapeles'
    | 'check'
    | 'camara'
    | 'correo'
    | 'salir';
</script>

<script lang="ts">
  interface Props {
    nombre: NombreDeIcono;
    tam?: number;
    grosor?: number;
  }
  const { nombre, tam = 16, grosor = 1.8 }: Props = $props();
</script>

<svg
  width={tam}
  height={tam}
  viewBox="0 0 24 24"
  fill="none"
  stroke="currentColor"
  stroke-width={grosor}
  stroke-linecap="round"
  stroke-linejoin="round"
  aria-hidden="true"
  focusable="false"
  style="flex-shrink:0"
>
  {#if nombre === 'panel'}
    <rect x="3" y="3" width="18" height="18" rx="2"></rect><path d="M9 3v18"></path>
  {:else if nombre === 'inicio'}
    <rect x="3" y="3" width="7" height="7" rx="1"></rect><rect x="14" y="3" width="7" height="7" rx="1"></rect><rect
      x="3"
      y="14"
      width="7"
      height="7"
      rx="1"
    ></rect><rect x="14" y="14" width="7" height="7" rx="1"></rect>
  {:else if nombre === 'mis'}
    <circle cx="12" cy="8" r="4"></circle><path d="M4 21a8 8 0 0 1 16 0"></path>
  {:else if nombre === 'porvencer'}
    <circle cx="12" cy="12" r="9"></circle><path d="M12 7v5l3 2"></path>
  {:else if nombre === 'realizadas'}
    <circle cx="12" cy="12" r="9"></circle><path d="m8.5 12 2.5 2.5 4.5-5"></path>
  {:else if nombre === 'kpiAbiertas'}
    <circle cx="12" cy="12" r="9"></circle><path d="M12 8v4"></path>
  {:else if nombre === 'ticket'}
    <path d="M3 8a2 2 0 0 0 0 8v2a1 1 0 0 0 1 1h16a1 1 0 0 0 1-1v-2a2 2 0 0 0 0-8V6a1 1 0 0 0-1-1H4a1 1 0 0 0-1 1z"></path>
  {:else if nombre === 'actualizar'}
    <path d="M21 12a9 9 0 1 1-2.6-6.4"></path><path d="M21 3v6h-6"></path>
  {:else if nombre === 'buscar'}
    <circle cx="11" cy="11" r="7"></circle><path d="m20 20-3.5-3.5"></path>
  {:else if nombre === 'cerrar'}
    <path d="M18 6 6 18M6 6l12 12"></path>
  {:else if nombre === 'portapapeles'}
    <rect x="8" y="2" width="8" height="4" rx="1"></rect><path
      d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"
    ></path>
  {:else if nombre === 'check'}
    <path d="m5 12 5 5 9-10"></path>
  {:else if nombre === 'camara'}
    <path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3z"></path><circle
      cx="12"
      cy="13"
      r="3"
    ></circle>
  {:else if nombre === 'correo'}
    <rect x="2" y="4" width="20" height="16" rx="2"></rect><path d="m22 7-10 6L2 7"></path>
  {:else if nombre === 'salir'}
    <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path><path d="m16 17 5-5-5-5"></path><path d="M21 12H9"></path>
  {/if}
</svg>
