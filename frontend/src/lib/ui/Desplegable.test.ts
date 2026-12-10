import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/svelte';
import Desplegable from './Desplegable.svelte';

const OPCIONES = [
  { valor: 'Todos', etiqueta: 'Todos' },
  { valor: 'Preventa', etiqueta: 'Preventa' },
  { valor: 'Soporte', etiqueta: 'Soporte' },
];

function montar(valor: string | null = 'Todos') {
  const alCambiar = vi.fn();
  render(Desplegable, { props: { id: 'd', etiqueta: 'Proceso', valor, opciones: OPCIONES, alCambiar } });
  const boton = screen.getByRole('combobox', { name: 'Proceso' });
  return { boton, alCambiar };
}

describe('Desplegable (sustituto del <select> nativo con diseño Trycore)', () => {
  it('muestra el valor elegido y la lista cerrada', () => {
    const { boton } = montar();
    expect(boton).toHaveTextContent('Todos');
    expect(boton).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByRole('listbox', { hidden: true })).not.toBeVisible();
  });

  it('flecha abajo abre, mueve la opción activa y Enter elige', async () => {
    const { boton, alCambiar } = montar();
    await fireEvent.keyDown(boton, { key: 'ArrowDown' });
    expect(boton).toHaveAttribute('aria-expanded', 'true');
    expect(boton).toHaveAttribute('aria-activedescendant', 'd-op-0');
    await fireEvent.keyDown(boton, { key: 'ArrowDown' });
    expect(boton).toHaveAttribute('aria-activedescendant', 'd-op-1');
    await fireEvent.keyDown(boton, { key: 'Enter' });
    expect(alCambiar).toHaveBeenCalledWith('Preventa');
    expect(boton).toHaveTextContent('Preventa');
    expect(boton).toHaveAttribute('aria-expanded', 'false');
  });

  it('Fin, Inicio y flecha arriba recorren la lista sin salirse', async () => {
    const { boton } = montar();
    await fireEvent.keyDown(boton, { key: 'Enter' });
    await fireEvent.keyDown(boton, { key: 'End' });
    expect(boton).toHaveAttribute('aria-activedescendant', 'd-op-2');
    await fireEvent.keyDown(boton, { key: 'ArrowDown' });
    expect(boton).toHaveAttribute('aria-activedescendant', 'd-op-2');
    await fireEvent.keyDown(boton, { key: 'Home' });
    await fireEvent.keyDown(boton, { key: 'ArrowUp' });
    expect(boton).toHaveAttribute('aria-activedescendant', 'd-op-0');
  });

  it('Escape cierra sin cambiar el valor', async () => {
    const { boton, alCambiar } = montar();
    await fireEvent.keyDown(boton, { key: 'ArrowDown' });
    await fireEvent.keyDown(boton, { key: 'ArrowDown' });
    await fireEvent.keyDown(boton, { key: 'Escape' });
    expect(boton).toHaveAttribute('aria-expanded', 'false');
    expect(boton).toHaveTextContent('Todos');
    expect(alCambiar).not.toHaveBeenCalled();
  });

  it('clic en una opción la elige y marca aria-selected', async () => {
    const { boton, alCambiar } = montar();
    await fireEvent.click(boton);
    await fireEvent.click(screen.getByRole('option', { name: 'Soporte' }));
    expect(alCambiar).toHaveBeenCalledWith('Soporte');
    await fireEvent.click(boton);
    expect(screen.getByRole('option', { name: 'Soporte' })).toHaveAttribute('aria-selected', 'true');
  });

  it('clic fuera cierra la lista', async () => {
    const { boton } = montar();
    await fireEvent.click(boton);
    expect(boton).toHaveAttribute('aria-expanded', 'true');
    await fireEvent.pointerDown(document.body);
    expect(boton).toHaveAttribute('aria-expanded', 'false');
  });

  it('sin valor coincidente muestra el texto vacío', () => {
    render(Desplegable, { props: { etiqueta: 'Concepto', valor: null, opciones: OPCIONES.slice(1), vacio: 'Elija…' } });
    expect(screen.getByRole('combobox', { name: 'Concepto' })).toHaveTextContent('Elija…');
  });
});
