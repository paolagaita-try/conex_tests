/**
 * «Información del caso» con información real y legible de HubSpot (1.6.1, prueba real de la usuaria): nombres de
 * pipeline, etapa y propietario, etiquetas reales de las propiedades del portal, nada inventado cuando falta el dato,
 * y empresa / contactos sin el «0» ambiguo. Datos ficticios con la forma de `preventa/contexto`.
 */
import { render, screen } from '@testing-library/svelte';
import { describe, expect, it } from 'vitest';
import InformacionDelCaso from './InformacionDelCaso.svelte';
import type { ContextoPreventa } from './contexto';

const BASE: ContextoPreventa = {
  ticket: {
    id: '601',
    properties: {
      subject: 'Ticket de prueba',
      hs_pipeline: '0',
      hs_pipeline_stage: '1',
      hubspot_owner_id: '702',
      comercial_creador: '701',
      fecha_probable_siguiente_reunion_con_prospecto: '2026-11-24',
    },
    etiquetas: { fecha_probable_siguiente_reunion_con_prospecto: 'Fecha probable de la siguiente reunión con el prospecto', hubspot_owner_id: 'Ticket owner' },
    legibles: { hs_pipeline: 'Mesa de preventa', hs_pipeline_stage: 'Solicitud recibida', hubspot_owner_id: 'Laura Sofía Ramírez Díaz', comercial_creador: 'Ana María Pérez Gómez' },
    estado: { id: '1', etiqueta: 'Solicitud recibida' },
    comercialCreadorNombre: 'Ana María Pérez Gómez',
  },
  deal: {
    id: '801',
    properties: { dealname: 'Negocio de prueba', amount: '1500000', pipeline: '900000001', dealstage: '900000002', hubspot_owner_id: '701' },
    legibles: { pipeline: 'Comercial (Pipeline de prueba)', dealstage: 'Preventa / Etapa de prueba', hubspot_owner_id: 'Ana María Pérez Gómez' },
  },
  company: null,
  contacts: [],
  owner: { id: '702', email: 'consultora@trycore.example', firstName: 'Laura Sofía', lastName: 'Ramírez Díaz' },
};

function panel(container: HTMLElement, nombre: string): HTMLElement {
  return container.querySelector(`[data-panel="${nombre}"]`) as HTMLElement;
}

describe('Información del caso: datos reales y legibles de HubSpot', () => {
  it('pipeline, etapa y propietario por su nombre, nunca por el id crudo', () => {
    const { container } = render(InformacionDelCaso, { props: { hubspot: BASE } });
    const ticket = panel(container, 'ticket');
    expect(ticket).toHaveTextContent(/Pipeline\s*Mesa de preventa/);
    expect(ticket).toHaveTextContent(/Etapa del ticket\s*Solicitud recibida/);
    expect(ticket).toHaveTextContent(/Propietario\s*Laura Sofía Ramírez Díaz/);
    expect(ticket).toHaveTextContent(/Comercial creador\s*Ana María Pérez Gómez/);
    expect(ticket).not.toHaveTextContent('ID del propietario');
    expect(ticket).not.toHaveTextContent('702');
    const negocio = panel(container, 'negocio');
    expect(negocio).toHaveTextContent(/Pipeline\s*Comercial \(Pipeline de prueba\)/);
    expect(negocio).toHaveTextContent(/Etapa del negocio\s*Preventa \/ Etapa de prueba/);
    expect(negocio).not.toHaveTextContent('900000001');
    expect(negocio).not.toHaveTextContent('900000002');
  });

  it('las propiedades del portal con su etiqueta real de HubSpot; las estándar, en español', () => {
    const { container } = render(InformacionDelCaso, { props: { hubspot: BASE } });
    const ticket = panel(container, 'ticket');
    expect(ticket).toHaveTextContent('Fecha probable de la siguiente reunión con el prospecto');
    expect(ticket).not.toHaveTextContent('Ticket owner');
  });

  it('sin legible de HubSpot se ve el valor crudo (no se inventa) y sin comercial creador, «Sin dato en HubSpot»', () => {
    const sinNombres: ContextoPreventa = {
      ...BASE,
      ticket: { ...BASE.ticket, properties: { ...BASE.ticket.properties, comercial_creador: null }, legibles: {}, comercialCreadorNombre: null },
      deal: { ...BASE.deal!, legibles: {} },
    };
    const { container } = render(InformacionDelCaso, { props: { hubspot: sinNombres } });
    expect(panel(container, 'ticket')).toHaveTextContent(/Comercial creador\s*Sin dato en HubSpot/);
    expect(panel(container, 'negocio')).toHaveTextContent(/Pipeline\s*900000001/);
  });

  it('sin empresa ni contactos en HubSpot: lo dice con el texto del diseño, sin el «0» ambiguo', () => {
    const { container } = render(InformacionDelCaso, { props: { hubspot: BASE } });
    expect(panel(container, 'empresa')).toHaveTextContent('Sin registros asociados en HubSpot.');
    const contactos = panel(container, 'contactos');
    expect(contactos).toHaveTextContent('Sin registros asociados en HubSpot.');
    expect(contactos.querySelector('.cuenta')).toBeNull();
  });

  it('diseño 1.7: Ticket y Negocio abiertas, el resto cerradas; contactos con su cuenta y correo que se puede pulsar', () => {
    const conContactos: ContextoPreventa = {
      ...BASE,
      company: { id: '9', properties: { name: 'Empresa de prueba', domain: 'empresa.example' } },
      contacts: [
        { id: '1', properties: { firstname: 'Ana', lastname: 'Uno', email: 'ana@empresa.example', phone: null, jobtitle: 'Gerente' } },
        { id: '2', properties: { firstname: 'Beto', lastname: 'Dos', email: null, phone: '+57 1', jobtitle: null } },
      ],
    };
    const { container } = render(InformacionDelCaso, { props: { hubspot: conContactos } });
    const abiertas = [...container.querySelectorAll('details')].map((d) => [d.dataset.panel, d.open]);
    expect(abiertas).toEqual([
      ['ticket', true],
      ['negocio', true],
      ['empresa', false],
      ['contactos', false],
      ['comercial', false],
    ]);
    expect(panel(container, 'empresa')).toHaveTextContent(/Empresa de prueba/);
    const contactos = panel(container, 'contactos');
    expect(contactos.querySelector('.cuenta')).toHaveTextContent('2');
    expect(contactos).toHaveTextContent(/Nombre\s*Ana Uno/);
    expect(contactos).toHaveTextContent(/Cargo\s*Gerente/);
    expect(contactos).toHaveTextContent(/Teléfono\s*\+57 1/);
    expect(screen.getByRole('link', { name: 'ana@empresa.example' })).toHaveAttribute('href', 'mailto:ana@empresa.example');
  });

  it('un enlace de HubSpot se acorta, lleva «↗» y avisa que abre en otra pestaña', () => {
    const conEnlace: ContextoPreventa = {
      ...BASE,
      deal: { ...BASE.deal!, properties: { ...BASE.deal!.properties, meddpicc: 'https://docs.example/document/d/1234567890abcdefghij/edit' } },
    };
    render(InformacionDelCaso, { props: { hubspot: conEnlace } });
    const enlace = screen.getByRole('link', { name: /docs\.example\/document/ });
    expect(enlace).toHaveAttribute('target', '_blank');
    expect(enlace).toHaveAttribute('rel', 'noopener noreferrer');
    expect(enlace).toHaveTextContent('↗');
    expect(enlace).toHaveAccessibleName(/se abre en otra pestaña/);
  });

  it('el propietario del ticket se llama así (no «Comercial»): es la consultora dueña del ticket', () => {
    render(InformacionDelCaso, { props: { hubspot: BASE } });
    expect(screen.getByText('Propietario del ticket')).toBeInTheDocument();
    expect(screen.queryByText('Comercial (owner)')).toBeNull();
  });

  it('la etapa del ticket sigue al estado que ya muestra la pantalla (tras `enValidacion`)', () => {
    const { container } = render(InformacionDelCaso, { props: { hubspot: BASE, estadoTicket: 'En validación' } });
    expect(panel(container, 'ticket')).toHaveTextContent(/Etapa del ticket\s*En validación/);
    expect(panel(container, 'ticket')).not.toHaveTextContent('Solicitud recibida');
  });

  it('las opciones estándar con traducción propia van en español, no con la etiqueta inglesa del portal', () => {
    const conIngles: ContextoPreventa = {
      ...BASE,
      ticket: { ...BASE.ticket, properties: { ...BASE.ticket.properties, hs_ticket_priority: 'HIGH' }, legibles: { ...BASE.ticket.legibles, hs_ticket_priority: 'High' } },
      deal: { ...BASE.deal!, properties: { ...BASE.deal!.properties, hs_priority: 'low', dealtype: 'newbusiness', sector: 'banca' }, legibles: { ...BASE.deal!.legibles, hs_priority: 'Low', dealtype: 'New Business', sector: 'Banca y finanzas' } },
    };
    const { container } = render(InformacionDelCaso, { props: { hubspot: conIngles } });
    expect(panel(container, 'ticket')).toHaveTextContent(/Prioridad del ticket\s*Alta/);
    const negocio = panel(container, 'negocio');
    expect(negocio).toHaveTextContent(/Prioridad\s*Baja/);
    expect(negocio).toHaveTextContent(/Tipo de negocio\s*Negocio nuevo/);
    expect(negocio).not.toHaveTextContent(/High|Low|New Business/);
    // una propiedad personalizada del portal sigue con su etiqueta de HubSpot
    expect(negocio).toHaveTextContent('Banca y finanzas');
  });
});
