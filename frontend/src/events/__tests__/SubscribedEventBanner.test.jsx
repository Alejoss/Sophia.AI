import { describe, it, expect } from 'vitest';
import { screen } from '@testing-library/react';
import SubscribedEventBanner from '../SubscribedEventBanner';
import { renderWithProviders } from '../../test/formTestUtils';

const courseBanner = {
  event_id: 4,
  title: 'La Real Historia de Bitcoin',
  path: '/cursos/real-historia-bitcoin',
  has_course_page: true,
  starts_soon: true,
  desktop_image: 'http://localhost/banner-desktop.jpg',
  mobile_image: 'http://localhost/banner-mobile.jpg',
  date_start: '2026-11-30T06:00:00Z',
  date_start_has_time: true,
  date_end: '2027-01-10T06:00:00Z',
  date_end_has_time: true,
};

describe('SubscribedEventBanner', () => {
  it('uses the configured images, says the visitor is subscribed, and opens the course', () => {
    renderWithProviders(<SubscribedEventBanner banner={courseBanner} />);

    const link = screen.getByRole('link', { name: /estás inscrito en la real historia de bitcoin/i });
    expect(link).toHaveAttribute('href', '/cursos/real-historia-bitcoin');
    expect(link).toHaveTextContent(/empieza pronto/i);
    expect(link).toHaveTextContent(/ver página del curso/i);
    expect(link.querySelector('img')).toHaveAttribute('src', 'http://localhost/banner-desktop.jpg');
    expect(link.querySelector('picture source')).toHaveAttribute('srcset', 'http://localhost/banner-mobile.jpg');
  });

  it('links to the event when there is no course page', () => {
    renderWithProviders(
      <SubscribedEventBanner
        banner={{
          ...courseBanner,
          path: '/events/4',
          has_course_page: false,
          desktop_image: null,
          mobile_image: null,
        }}
      />,
    );

    const link = screen.getByRole('link', { name: /estás inscrito en la real historia de bitcoin/i });
    expect(link).toHaveAttribute('href', '/events/4');
    expect(link).toHaveTextContent(/empieza pronto/i);
    expect(link).toHaveTextContent(/ver evento/i);
    expect(link.querySelector('img')).not.toBeInTheDocument();
  });

  it('omits the starting-soon line when the event is further out', () => {
    renderWithProviders(
      <SubscribedEventBanner
        banner={{
          ...courseBanner,
          starts_soon: false,
          desktop_image: null,
          mobile_image: null,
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
          path: '/knowledge_path/funding',
          starts_soon: false,
          desktop_image: null,
          mobile_image: null,
        }}
      />,
    );

    const link = screen.getByRole('link', { name: /estás inscrito en bch blaze hackaton/i });
    expect(link).toHaveAttribute('href', '/knowledge_path/funding');
    expect(link).toHaveTextContent(/abrir las investigaciones/i);
  });
});