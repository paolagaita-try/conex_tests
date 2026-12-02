import { render, screen } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import Frm10ValidarSolicitud from '../../forms/frm10ValidarSolicitud/Frm10ValidarSolicitud.svelte';
import Frm20DisenarPropuesta from '../../forms/frm20DisenarPropuesta/Frm20DisenarPropuesta.svelte';
import Frm30RegistrarCierre from '../../forms/frm30RegistrarCierre/Frm30RegistrarCierre.svelte';
import FrmOverview from '../../forms/frmOverview/FrmOverview.svelte';
import { CASO_EJEMPLO, CONTEXTO_EJEMPLO } from './ejemplo';
import type { Precarga } from './contexto';

const FORMULARIOS = [
  ['frm10', Frm10ValidarSolicitud],
  ['frm20', Frm20DisenarPropuesta],
  ['frm30', Frm30RegistrarCierre],
  ['frmOverview', FrmOverview],
] as const;

describe('pantalla de carga: el formulario nunca se ve a medio armar', () => {
  it.each(FORMULARIOS)('%s: mientras cargan los datos solo se ve la pantalla de carga', (_n, Componente) => {
    render(Componente as never, { props: { enviar: vi.fn(), cargar: () => new Promise<Precarga>(() => undefined) } as never });
    expect(screen.getByTestId('pantalla-de-carga')).toBeTruthy();
    expect(screen.queryByText('Cargando el ticket…')).toBeNull();
    expect(document.querySelector('form')).toBeNull();
  });

  it.each(FORMULARIOS)('%s: con los datos aparece completo y sin la pantalla de carga', async (_n, Componente) => {
    const datos = { caso: CASO_EJEMPLO, hubspot: CONTEXTO_EJEMPLO } as unknown as Precarga;
    render(Componente as never, { props: { enviar: vi.fn(), cargar: () => Promise.resolve(datos) } as never });
    await vi.waitFor(() => expect(screen.queryByTestId('pantalla-de-carga')).toBeNull());
    expect(screen.queryByText('Cargando el ticket…')).toBeNull();
  });
});
