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
          node_access: 'everyone',
          required_completed_nodes: null,
        },
      );
    });
  });

  it('lets staff require the first missions before a question opens', async () => {
    const user = userEvent.setup();
    courseAulaApi.createDiscussionQuestion.mockResolvedValue({ id: 4, body: 'Después de cinco', status: 'open' });
    renderForum({ is_staff: true, next_mission: null, progress: { total_nodes: 8 } });

    await user.type(
      await screen.findByPlaceholderText('Escribe la pregunta que quieres abrir…'),
      'Después de cinco',
    );
    await user.click(screen.getByRole('combobox', { name: 'Quién puede entrar' }));
    await user.click(await screen.findByRole('option', { name: 'Quienes completen las primeras misiones' }));
    const count = screen.getByRole('spinbutton', { name: 'Misiones requeridas' });
    await user.clear(count);
    await user.type(count, '5');
    await user.click(screen.getByRole('button', { name: 'Abrir pregunta' }));

    await waitFor(() => {
      expect(courseAulaApi.createDiscussionQuestion).toHaveBeenCalledWith(
        'real-historia-bitcoin',
        expect.objectContaining({
          body: 'Después de cinco',
          node_access: 'first_n',
          required_completed_nodes: 5,
        }),
      );
    });
  });

  it('shows a locked question until the student finishes the required missions', async () => {
    courseAulaApi.listDiscussionQuestions.mockResolvedValue([
      {
        id: 9,
        body: 'Solo al final del camino',
        status: 'open',
        effective_status: 'open',
        node_access: 'all',
        can_see_answers: false,
        node_gate: { locked: true, completed: 1, required: 4, total: 4 },
      },
    ]);
    renderForum({ is_staff: false, next_mission: null });

    expect(await screen.findByText('Solo al final del camino')).toBeInTheDocument();
    expect(screen.getByText('Completa todas las misiones para entrar (1/4).')).toBeInTheDocument();
    expect(screen.queryByText('Responde para ver el hilo')).not.toBeInTheDocument();
  });

  it('hides the composer from students', async () => {
    renderForum({ is_staff: false, next_mission: null });

    expect((await screen.findAllByText('Ninguna por ahora.')).length).toBeGreaterThan(0);
    expect(screen.queryByText('Iniciar una conversación (staff)')).not.toBeInTheDocument();
  });
});
