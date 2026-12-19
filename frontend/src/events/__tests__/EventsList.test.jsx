import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import EventsList from '../EventsList';
import { fetchCurrentFeaturedEvent, fetchEvents, fetchSubscriptionBanner } from '../../api/eventsApi';
import { renderWithProviders } from '../../test/formTestUtils';

vi.mock('../../api/eventsApi', () => ({
  fetchEvents: vi.fn(),
  fetchCurrentFeaturedEvent: vi.fn(),
  fetchSubscriptionBanner: vi.fn(),
}));

const renderWithRouter = (ui) => render(<MemoryRouter>{ui}</MemoryRouter>);

describe('EventsList', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    fetchCurrentFeaturedEvent.mockResolvedValue(null);
    fetchSubscriptionBanner.mockResolvedValue(null);
  });

  it('renders fetched events', async () => {
    fetchEvents.mockResolvedValue([
      {
        id: 1,
        title: 'Evento React',
        event_type: 'LIVE_COURSE',
        description: 'Aprende React desde cero',
        owner: { username: 'alejandro' },
        platform: 'zoom',
        date_start: '2026-01-15T18:00:00Z',
        date_end: '2026-01-15T20:00:00Z',
        reference_price: 0,
      },
    ]);

    renderWithRouter(<EventsList />);

    expect(await screen.findByText('Evento React')).toBeInTheDocument();
    expect(screen.getByText(/Curso en Vivo/i)).toBeInTheDocument();
    expect(screen.getByText(/Anfitrión:/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Ver Detalles/i })).toHaveAttribute(
      'href',
      '/events/1',
    );
  });

  it('renders empty state when no events', async () => {
    fetchEvents.mockResolvedValue([]);

    renderWithRouter(<EventsList />);

    expect(await screen.findByText('No se encontraron eventos.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Crear tu Evento/i })).toHaveAttribute(
      'href',
      '/events/create',
    );
  });

  it('shows error state and retries loading', async () => {
    fetchEvents
      .mockRejectedValueOnce({ detail: 'API temporalmente no disponible' })
      .mockResolvedValueOnce([]);

    const user = userEvent.setup();
    renderWithRouter(<EventsList />);

    expect(
      await screen.findByText('API temporalmente no disponible'),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Intentar de nuevo/i }));

    await waitFor(() => {
      expect(fetchEvents).toHaveBeenCalledTimes(2);
    });
  });

  it('shows the subscription banner and keeps a different site banner', async () => {
    fetchEvents.mockResolvedValue([]);
    fetchSubscriptionBanner.mockResolvedValue([
      {
        event_id: 4,
        title: 'La Real Historia de Bitcoin',
        course_title: 'La Real Historia de Bitcoin y la Guerra por las Criptomonedas',
        path: '/cursos/real-historia-bitcoin',
        landing_path: '/cursos/real-historia-bitcoin',
        has_course_page: true,
        starts_soon: true,
        date_start: '2026-11-30T06:00:00Z',
        date_start_has_time: true,
      },
      {
        event_id: 6,
        title: 'Primera Clase - Real Historia BTC',
        course_title: 'La Real Historia de Bitcoin y la Guerra por las Criptomonedas',
        path: '/cursos/real-historia-bitcoin',
        landing_path: '/cursos/real-historia-bitcoin',
        has_course_page: true,
        starts_soon: false,
        date_start: '2026-12-17T18:00:00Z',
        date_start_has_time: true,
      },
    ]);
    fetchCurrentFeaturedEvent.mockResolvedValue({
      event_id: 9,
      title: 'Hackathon BCH',
      desktop_image: 'http://localhost/banner-desktop.jpg',
      mobile_image: 'http://localhost/banner-mobile.jpg',
      path: '/events/9',
    });

    renderWithProviders(<EventsList />);

    const subscribed = await screen.findByRole('link', {
      name: /estás inscrito en la real historia de bitcoin/i,
    });
    expect(subscribed).toHaveAttribute('href', '/cursos/real-historia-bitcoin');
    expect(subscribed).toHaveTextContent(/este evento pertenece al curso/i);
    expect(subscribed).toHaveTextContent(/empieza pronto/i);
    const firstClass = screen.getByRole('link', {
      name: /estás inscrito en primera clase - real historia btc/i,
    });
    expect(firstClass).toHaveAttribute('href', '/cursos/real-historia-bitcoin');
    const promo = await screen.findByRole('link', { name: /hackathon bch/i });
    expect(promo).toHaveAttribute('href', '/events/9');
  });

  it('does not repeat the site banner when it is the subscribed event', async () => {
    fetchEvents.mockResolvedValue([]);
    fetchSubscriptionBanner.mockResolvedValue([{
      event_id: 9,
      title: 'Hackathon BCH',
      path: '/events/9',
      has_course_page: false,
      starts_soon: true,
      date_start: '2026-11-30T06:00:00Z',
      date_start_has_time: true,
    }]);
    fetchCurrentFeaturedEvent.mockResolvedValue({
      event_id: 9,
      title: 'Hackathon BCH',
      desktop_image: 'http://localhost/banner-desktop.jpg',
      mobile_image: 'http://localhost/banner-mobile.jpg',
      path: '/events/9',
    });

    renderWithProviders(<EventsList />);

    const link = await screen.findByRole('link', { name: /hackathon bch/i });
    expect(link).toHaveAttribute('href', '/events/9');
    expect(screen.queryByRole('link', { name: /hackathon bch/i })).toBe(link);
    expect(document.querySelectorAll('img')).toHaveLength(0);
  });
});
