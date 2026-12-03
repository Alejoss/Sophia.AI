import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import CourseAulaForum from '../aula/CourseAulaForum.jsx';
import { CourseAulaContext } from '../aula/CourseAulaLayout.jsx';
import { renderWithProviders } from '../../test/formTestUtils.jsx';
import courseAulaApi from '../../api/courseAulaApi.js';

vi.mock('../../api/courseAulaApi.js', () => ({
  default: {
    listDiscussionQuestions: vi.fn(),
    createDiscussionQuestion: vi.fn(),
  },
}));

const renderForum = (hub) => renderWithProviders(
  <CourseAulaContext.Provider value={{
    code: 'real-historia-bitcoin',
    hub,
    canParticipate: true,
    reload: vi.fn(),
  }}
  >
    <CourseAulaForum />
  </CourseAulaContext.Provider>,
);

describe('Course aula forum', () => {
  beforeEach(() => {
    courseAulaApi.listDiscussionQuestions.mockReset();
    courseAulaApi.createDiscussionQuestion.mockReset();
    courseAulaApi.listDiscussionQuestions.mockResolvedValue([]);
  });

  it('lets staff open a question with the shared composer', async () => {
    const user = userEvent.setup();
    courseAulaApi.createDiscussionQuestion.mockResolvedValue({ id: 3, body: '¿Por qué importa?', status: 'open' });
    renderForum({ is_staff: true, next_mission: { node_id: 4 } });

    expect(await screen.findByText('Iniciar una conversación (staff)')).toBeInTheDocument();
    await user.type(
      screen.getByPlaceholderText('Escribe la pregunta que quieres abrir…'),
      '¿Por qué importa?',
    );
    await user.click(screen.getByRole('button', { name: 'Abrir pregunta' }));

    await waitFor(() => {
      expect(courseAulaApi.createDiscussionQuestion).toHaveBeenCalledWith(
        'real-historia-bitcoin',
        {
          body: '¿Por qué importa?',
          status: 'open',
          order: 1,
          node: 4,
        },
      );
    });
  });

  it('hides the composer from students', async () => {
    renderForum({ is_staff: false, next_mission: null });

    expect((await screen.findAllByText('Ninguna por ahora.')).length).toBeGreaterThan(0);
    expect(screen.queryByText('Iniciar una conversación (staff)')).not.toBeInTheDocument();
  });
});
