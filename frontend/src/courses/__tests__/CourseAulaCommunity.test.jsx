import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen } from '@testing-library/react';
import CourseAulaCommunity from '../aula/CourseAulaCommunity.jsx';
import { CourseAulaContext } from '../aula/CourseAulaLayout.jsx';
import { renderWithProviders } from '../../test/formTestUtils.jsx';
import courseAulaApi from '../../api/courseAulaApi.js';

vi.mock('../../api/courseAulaApi.js', () => ({
  default: {
    listMembers: vi.fn(),
  },
}));

const renderCommunity = () => renderWithProviders(
  <CourseAulaContext.Provider value={{ code: 'real-historia-bitcoin', hub: {}, course: { title: 'Curso' } }}>
    <CourseAulaCommunity />
  </CourseAulaContext.Provider>,
);

const diamonds = (marks, weight) => marks.querySelectorAll(`[data-weight="${weight}"]`);

describe('CourseAulaCommunity mission marks', () => {
  beforeEach(() => {
    courseAulaApi.listMembers.mockReset();
  });

  it('draws one diamond per completed mission and bolds them when every mission is done', async () => {
    courseAulaApi.listMembers.mockResolvedValue([
      {
        id: 2,
        username: 'Landia',
        description: '',
        missions_completed: 2,
        missions_total: 3,
      },
      {
        id: 3,
        username: 'BATMAN',
        description: 'Aprendiz de la vida.',
        missions_completed: 3,
        missions_total: 3,
      },
      {
        id: 1,
        username: 'testuser',
        description: '',
        missions_completed: 0,
        missions_total: 3,
      },
      {
        id: 4,
        username: 'Abelardo',
        description: '',
        missions_completed: 1,
        missions_total: 1,
      },
    ]);

    renderCommunity();

    const partial = await screen.findByTestId('mission-marks-2');
    expect(partial).toHaveAttribute('aria-label', '2 de 3 misiones completadas');
    expect(partial).toHaveAttribute('data-all-missions', 'false');
    expect(diamonds(partial, 'regular')).toHaveLength(2);
    expect(diamonds(partial, 'bold')).toHaveLength(0);

    const finished = screen.getByTestId('mission-marks-3');
    expect(finished).toHaveAttribute('aria-label', 'Completó las 3 misiones');
    expect(finished).toHaveAttribute('data-all-missions', 'true');
    expect(diamonds(finished, 'bold')).toHaveLength(3);

    const onlyMission = screen.getByTestId('mission-marks-4');
    expect(onlyMission).toHaveAttribute('aria-label', 'Completó la misión');
    expect(diamonds(onlyMission, 'bold')).toHaveLength(1);

    expect(screen.queryByTestId('mission-marks-1')).not.toBeInTheDocument();
    expect(screen.getByText('Aprendiz de la vida.')).toBeInTheDocument();

    const messages = screen.getAllByRole('link', { name: 'Enviar mensaje' });
    expect(messages).toHaveLength(3);
    expect(messages[0]).toHaveAttribute('href', '/messages/thread/2');
    expect(screen.getByText('testuser')).toBeInTheDocument();
    expect(courseAulaApi.listMembers).toHaveBeenCalledWith('real-historia-bitcoin');
  });
});
