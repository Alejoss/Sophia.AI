import { describe, it, expect } from 'vitest';
import { screen } from '@testing-library/react';
import SubscribedEventBanner from '../SubscribedEventBanner';
import { renderWithProviders } from '../../test/formTestUtils';

const courseBanner = {
  event_id: 4,
  title: 'La Real Historia de Bitcoin',
  course_title: 'La Real Historia de Bitcoin y la Guerra por las Criptomonedas',
  path: '/cursos/real-historia-bitcoin',
  landing_path: '/cursos/real-historia-bitcoin',
  has_course_page: true,
  starts_soon: true,
  date_start: '2026-11-30T06:00:00Z',
  date_start_has_time: true,
  date_end: '2027-01-10T06:00:00Z',
  date_end_has_time: true,
};

describe('SubscribedEventBanner', () => {
  it('reminds the visitor that the subscribed event belongs to the course', () => {
    renderWithProviders(<SubscribedEventBanner banner={courseBanner} />);

    const link = screen.getByRole('link', { name: /estás inscrito en la real historia de bitcoin/i });
    expect(link).toHaveAttribute('href', '/cursos/real-historia-bitcoin');
    expect(link).toHaveTextContent(/este evento pertenece al curso/i);
    expect(link).toHaveTextContent('La Real Historia de Bitcoin y la Guerra por las Criptomonedas');
    expect(link).toHaveTextContent(/empieza pronto/i);
    expect(link).toHaveTextContent(/ver página del curso/i);
  });

  it('links to the event when there is no course page', () => {
    renderWithProviders(
      <SubscribedEventBanner
        banner={{
          ...courseBanner,
          path: '/events/4',
          landing_path: '',
          course_title: '',
          has_course_page: false,
        }}
      />,
    );

    const link = screen.getByRole('link', { name: /estás inscrito/i });
    expect(link).toHaveAttribute('href', '/events/4');
    expect(link).toHaveTextContent(/estás inscrito/i);
    expect(link).toHaveTextContent('La Real Historia de Bitcoin');
    expect(link).toHaveTextContent(/empieza pronto/i);
    expect(link).toHaveTextContent(/ver evento/i);
    expect(link).not.toHaveTextContent(/pertenece al curso/i);
  });

  it('omits the starting-soon line when the event is further out', () => {
    renderWithProviders(
      <SubscribedEventBanner
        banner={{
          ...courseBanner,
          starts_soon: false,
        }}
      />,
    );

    const link = screen.getByRole('link', { name: /estás inscrito en la real historia de bitcoin/i });
    expect(link).toHaveAttribute('href', '/cursos/real-historia-bitcoin');
    expect(link).not.toHaveTextContent(/empieza pronto/i);
  });

  it('opens the crowdfunded investigations when that is the course link', () => {
    renderWithProviders(
      <SubscribedEventBanner
        banner={{
          ...courseBanner,
          title: 'BCH Blaze Hackaton',
          course_title: 'Investigaciones de financiamiento colectivo',
          path: '/knowledge_path/funding',
          landing_path: '/knowledge_path/funding',
          starts_soon: false,
        }}
      />,
    );

    const link = screen.getByRole('link', { name: /estás inscrito en bch blaze hackaton/i });
    expect(link).toHaveAttribute('href', '/knowledge_path/funding');
    expect(link).toHaveTextContent(/abrir las investigaciones/i);
  });
});
