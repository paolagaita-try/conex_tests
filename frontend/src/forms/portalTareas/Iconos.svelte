<script lang="ts">
  /** Los iconos del diseño (trazos de 24×24), decorativos: quien los usa pone el nombre accesible. */
  export type NombreDeIcono =
    | 'panel'
    | 'inicio'
    | 'mis'
    | 'porvencer'
    | 'realizadas'
    | 'apps'
    | 'actualizar'
    | 'panelDerecho'
    | 'buscar'
    | 'liberar'
    | 'asignarme'
    | 'abrir'
    | 'comentario'
    | 'cerrar'
    | 'usuario'
    | 'correo'
    | 'salir';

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
>
  {#if nombre === 'panel'}
    <rect x="3" y="3" width="18" height="18" rx="2"></rect><path d="M9 3v18"></path>
  {:else if nombre === 'panelDerecho'}
    <rect x="3" y="3" width="18" height="18" rx="2"></rect><path d="M15 3v18"></path>
  {:else if nombre === 'inicio'}
    <rect x="3" y="3" width="7" height="9" rx="1"></rect><rect x="14" y="3" width="7" height="5" rx="1"></rect><rect
      x="14"
      y="12"
      width="7"
      height="9"
      rx="1"
    ></rect><rect x="3" y="16" width="7" height="5" rx="1"></rect>
  {:else if nombre === 'mis' || nombre === 'usuario'}
    <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle>
  {:else if nombre === 'porvencer'}
    <circle cx="12" cy="12" r="10"></circle><path d="M12 6v6l4 2"></path>
  {:else if nombre === 'realizadas'}
    <circle cx="12" cy="12" r="10"></circle><path d="m9 12 2 2 4-4"></path>
  {:else if nombre === 'apps'}
    <rect x="3" y="3" width="7" height="7" rx="1"></rect><rect x="14" y="3" width="7" height="7" rx="1"></rect><rect
      x="3"
      y="14"
      width="7"
      height="7"
      rx="1"
    ></rect><rect x="14" y="14" width="7" height="7" rx="1"></rect>
  {:else if nombre === 'actualizar'}
    <path d="M3 12a9 9 0 0 1 15-6.7L21 8"></path><path d="M21 3v5h-5"></path><path d="M21 12a9 9 0 0 1-15 6.7L3 16"
    ></path><path d="M3 21v-5h5"></path>
  {:else if nombre === 'buscar'}
    <circle cx="11" cy="11" r="7"></circle><path d="m21 21-4.3-4.3"></path>
  {:else if nombre === 'liberar'}
    <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"></path><circle cx="9" cy="7" r="4"></circle><path d="M22 11h-6"
    ></path>
  {:else if nombre === 'asignarme'}
    <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"></path><circle cx="9" cy="7" r="4"></circle><path d="M19 8v6"
    ></path><path d="M22 11h-6"></path>
  {:else if nombre === 'abrir'}
    <path d="M15 3h6v6"></path><path d="M10 14 21 3"></path><path
      d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"
    ></path>
  {:else if nombre === 'comentario'}
    <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path>
  {:else if nombre === 'cerrar'}
    <path d="M18 6 6 18"></path><path d="m6 6 12 12"></path>
  {:else if nombre === 'correo'}
    <rect x="2" y="4" width="20" height="16" rx="2"></rect><path d="m22 7-10 6L2 7"></path>
  {:else if nombre === 'salir'}
    <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path><path d="m16 17 5-5-5-5"></path><path d="M21 12H9"></path>
  {/if}
</svg>
