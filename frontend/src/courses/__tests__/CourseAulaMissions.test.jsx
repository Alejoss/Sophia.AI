import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import CourseAulaMissions from '../aula/CourseAulaMissions.jsx';
import { CourseAulaContext } from '../aula/CourseAulaLayout.jsx';
import { renderWithProviders } from '../../test/formTestUtils.jsx';
import knowledgePathsApi from '../../api/knowledgePathsApi.js';

vi.mock('../../comments/CommentSection.jsx', () => ({
  default: ({ optionalContentId, course, suppressEmptyState }) => (
    <div
      data-testid={`comments-${optionalContentId}`}
      data-suppress-empty={suppressEmptyState ? 'yes' : 'no'}
    >
      {course}
    </div>
  ),
}));

vi.mock('../../votes/VoteComponent.jsx', () => ({
  default: ({ ids, initialVoteCount }) => (
    <div data-testid={`votes-${ids.itemId}`}>{initialVoteCount}</div>
  ),
}));

vi.mock('../../api/knowledgePathsApi.js', () => ({
  default: {
    setOptionalContentReviewed: vi.fn(),
  },
}));

const hub = {
  progress: {
    percentage: 0,
    completed_nodes: 0,
    total_nodes: 1,
    nodes_progress: [
      { node_id: 4, order: 1, title: 'Nodos y minería', is_completed: false, is_available: true },
    ],
  },
  next_mission: {
    node_id: 4,
    order: 1,
    title: 'Nodos y minería',
    path_id: 9,
    locked: false,
  },
  quick_links: { knowledge_path_id: 9 },
  optional_missions: [
    {
      id: 21,
      node_id: 4,
      node_order: 1,
      node_title: 'Nodos y minería',
      kind: 'external',
      title: 'El libro blanco',
      href: 'https://bitcoin.org/bitcoin.pdf',
      url: 'https://bitcoin.org/bitcoin.pdf',
      reviewed: false,
      vote_count: 4,
      user_vote: 1,
      comment_count: 2,
    },
    {
      id: 22,
      node_id: 4,
      node_order: 1,
      node_title: 'Nodos y minería',
      kind: 'internal',
      title: 'Ensayo guardado',
      href: '/content/8/library',
      content_id: 8,
      reviewed: true,
      vote_count: 0,
      user_vote: 0,
      comment_count: 0,
    },
  ],
};

const renderMissions = (value = hub) => renderWithProviders(
  <CourseAulaContext.Provider value={{ code: 'real-historia-bitcoin', hub: value, course: { title: 'Curso' } }}>
    <CourseAulaMissions />
  </CourseAulaContext.Provider>,
);

describe('CourseAulaMissions optional missions', () => {
  beforeEach(() => {
    knowledgePathsApi.setOptionalContentReviewed.mockReset();
    knowledgePathsApi.setOptionalContentReviewed.mockResolvedValue({ reviewed: true });
  });

  it('lists every optional mission with its votes and comments', () => {
    renderMissions();

    expect(screen.getByRole('heading', { name: 'Misiones opcionales' })).toBeInTheDocument();
    expect(screen.getByText('Para comentar, marca el contenido como revisado.')).toBeInTheDocument();
    expect(screen.getByText('De la misión 1. Nodos y minería')).toBeInTheDocument();

    const external = screen.getByRole('link', { name: 'El libro blanco' });
    expect(external).toHaveAttribute('href', 'https://bitcoin.org/bitcoin.pdf');
    const votes = screen.getByTestId('votes-21');
    expect(votes).toHaveTextContent('4');
    expect(external.parentElement.parentElement).toContainElement(votes);
    const comments = screen.getByTestId('comments-21');
    expect(comments).toHaveTextContent('real-historia-bitcoin');
    expect(comments).toHaveAttribute('data-suppress-empty', 'yes');
    expect(external.parentElement.parentElement).not.toContainElement(comments);

    const internal = screen.getByRole('link', { name: 'Ensayo guardado' });
    expect(internal).toHaveAttribute('href', '/content/8/library?from=%2F&course=real-historia-bitcoin');
    expect(screen.getByTestId('votes-22')).toHaveTextContent('0');
    expect(screen.getByTestId('comments-22')).toBeInTheDocument();
  });

  it('marks an optional mission as reviewed from the list', async () => {
    const user = userEvent.setup();
    renderMissions();

    const boxes = screen.getAllByRole('checkbox', { name: 'Lo revisé' });
    expect(boxes[0]).not.toBeChecked();
    expect(boxes[1]).toBeChecked();

    await user.click(boxes[0]);

    expect(knowledgePathsApi.setOptionalContentReviewed).toHaveBeenCalledWith(
      9,
      4,
      21,
      true,
      { course: 'real-historia-bitcoin' },
    );
  });

  it('says when the course has no optional missions', () => {
    renderMissions({ ...hub, optional_missions: [] });
    expect(screen.getByText('Este curso todavía no tiene misiones opcionales.')).toBeInTheDocument();
  });
});
