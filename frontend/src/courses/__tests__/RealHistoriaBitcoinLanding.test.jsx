import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import RealHistoriaBitcoinLanding from '../RealHistoriaBitcoinLanding.jsx';

vi.mock('../../api/paymentsApi.js', () => ({
  getCourse: vi.fn(),
}));

import { getCourse } from '../../api/paymentsApi.js';

const renderLanding = () => render(
  <MemoryRouter>
    <RealHistoriaBitcoinLanding />
  </MemoryRouter>,
);

describe('RealHistoriaBitcoinLanding enrollment', () => {
  beforeEach(() => {
    getCourse.mockReset();
  });

  it('offers checkout until the visitor is subscribed', async () => {
    getCourse.mockResolvedValue({
      code: 'real-historia-bitcoin',
      is_for_sale: true,
      price_usd: 35,
      viewer_is_subscribed: false,
      knowledge_path_id: null,
      events: [],
    });

    renderLanding();

    const enroll = await screen.findByRole('link', { name: /^inscribirse$/i });
    const subscribe = screen.getByRole('link', { name: /^subscribirse$/i });
    expect(enroll).toHaveAttribute('href', '/cursos/real-historia-bitcoin/checkout');
    expect(subscribe).toHaveAttribute('href', '/cursos/real-historia-bitcoin/checkout');
  });

  it('opens the course path when the subscriber already has one', async () => {
    getCourse.mockResolvedValue({
      code: 'real-historia-bitcoin',
      is_for_sale: true,
      price_usd: 35,
      viewer_is_subscribed: true,
      knowledge_path_id: 12,
      events: [],
    });

    renderLanding();

    const links = await screen.findAllByRole('link', { name: /ya estás suscrito/i });
    expect(links).toHaveLength(2);
    links.forEach((link) => {
      expect(link).toHaveAttribute('href', '/knowledge_path/12');
    });
    expect(screen.queryByRole('link', { name: /inscribirse/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /subscribirse/i })).not.toBeInTheDocument();
  });

  it('thanks the subscriber when the course path is not ready', async () => {
    getCourse.mockResolvedValue({
      code: 'real-historia-bitcoin',
      is_for_sale: true,
      price_usd: 35,
      viewer_is_subscribed: true,
      knowledge_path_id: null,
      events: [],
    });

    renderLanding();

    const notes = await screen.findAllByText(/el curso abre pronto\. gracias por suscribirte\./i);
    expect(notes).toHaveLength(2);
    expect(screen.queryByRole('link', { name: /inscribirse/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /subscribirse/i })).not.toBeInTheDocument();
  });
});
