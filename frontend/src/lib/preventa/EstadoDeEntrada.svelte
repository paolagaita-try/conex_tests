<script lang="ts">
  /**
   * Lo que ve la consultora cuando la pantalla no tiene una tarea que trabajar: se abrió por la dirección general de
   * la aplicación (sin `id`) o la tarea ya se envió (al recargar, o al volver a abrir el enlace del correo).
   * Antes salía «No se pudo cargar la información de HubSpot» o «Sin los datos del caso no se puede enviar», que
   * parecían errores cuando no lo eran.
   */
  import logo from './trycore-logo.png';
  import { URL_LISTA_DE_TAREAS } from './contexto';

  interface Props {
    motivo: 'sinTarea' | 'completada';
  }
  const { motivo }: Props = $props();

  const TEXTOS = {
    sinTarea: {
      titulo: 'Abre la tarea desde el correo o desde tu lista de tareas',
      detalle:
        'Esta pantalla se abrió sin una tarea. Usa el botón «Abrir la tarea en Bonita» del correo que te llegó, o entra a tu lista de tareas pendientes y elige la que quieres trabajar.',
    },
    completada: {
      titulo: 'Esta tarea ya se completó',
      detalle:
        'Lo que enviaste quedó registrado en el caso y en HubSpot. No hace falta hacer nada más aquí: si tienes otra tarea pendiente, la encuentras en tu lista de tareas o en el correo del aviso.',
    },
  } as const;
  const t = $derived(TEXTOS[motivo]);
</script>

<section class="tc-tarjeta entrada" data-testid="estado-de-entrada" data-motivo={motivo} aria-labelledby="titulo-entrada">
  <img src={logo} alt="Trycore" class="logo" />
  <span class="icono" class:hecha={motivo === 'completada'} aria-hidden="true">{motivo === 'completada' ? '✓' : 'i'}</span>
  <h1 id="titulo-entrada">{t.titulo}</h1>
  <p>{t.detalle}</p>
  <a class="tc-boton" href={URL_LISTA_DE_TAREAS} target="_top">Ir a mi lista de tareas</a>
</section>

<style>
  .entrada {
    max-inline-size: 36rem;
    margin: 3rem auto;
    padding: 2rem;
    text-align: center;
    display: grid;
    justify-items: center;
    gap: 0.75rem;
  }
  .logo {
    block-size: 1.75rem;
    margin-block-end: 0.5rem;
  }
  .icono {
    inline-size: 3rem;
    block-size: 3rem;
    border-radius: 50%;
    display: grid;
    place-items: center;
    font-size: 1.4rem;
    font-weight: 700;
    color: var(--tc-marino);
    background: var(--tc-turquesa-suave);
  }
  .icono.hecha {
    color: #fff;
    background: var(--tc-turquesa-texto);
  }
  h1 {
    margin: 0;
    font-size: 1.35rem;
    color: var(--tc-marino);
  }
  p {
    margin: 0 0 0.5rem;
    color: var(--tc-texto-suave);
    line-height: 1.5;
  }
  a.tc-boton {
    text-decoration: none;
  }
</style>
