import { describe, it, expect, beforeEach, vi } from 'vitest';
import { screen } from '@testing-library/react';
import CourseReturnLink from '../CourseReturnLink';
import { getCourse } from '../../api/paymentsApi';
import { renderWithProviders } from '../../test/formTestUtils';

vi.mock('../../api/paymentsApi', () => ({
  getCourse: vi.fn(),
}));

const COURSE_TITLE = 'La Real Historia de Bitcoin y la Guerra por las Criptomonedas';

describe('CourseReturnLink', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getCourse.mockResolvedValue({
      code: 'real-historia-bitcoin',
      title: COURSE_TITLE,
      aula_path: '/cursos/real-historia-bitcoin/aula',
    });
  });

  it('invites the learner back to the classroom of the course', async () => {
    renderWithProviders(<CourseReturnLink />, {
      route: '/knowledge_path/11/nodes/112?course=real-historia-bitcoin',
    });

    const link = await screen.findByRole('link', {
      name: new RegExp(`volver al aula de ${COURSE_TITLE}`, 'i'),
    });

    expect(link).toHaveAttribute('href', '/cursos/real-historia-bitcoin/aula');
  });
});
