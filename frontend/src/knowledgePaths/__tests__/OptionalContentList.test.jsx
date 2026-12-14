import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import OptionalContentList from '../OptionalContentList';
import { renderWithProviders } from '../../test/formTestUtils';

const mockGetOptionalContentComments = vi.fn();

vi.mock('../../api/commentsApi', () => ({
  default: {
    getOptionalContentComments: (...args) => mockGetOptionalContentComments(...args),
    addOptionalContentComment: vi.fn(),
    deleteComment: vi.fn(),
    updateComment: vi.fn(),
    addCommentReply: vi.fn(),
  },
}));

vi.mock('../../votes/VoteComponent', () => ({
  default: () => <div data-testid="vote-component" />,
}));

const unread = {
  id: 9,
  kind: 'external',
  title: 'Cyphernomicon, la biblia Cypherpunk - Trustless Blog',
  href: 'https://example.com/cyphernomicon',
  url: 'https://example.com/cyphernomicon',
  reviewed: false,
  vote_count: 2,
  user_vote: 0,
};

const existingComment = {
  id: 3,
  body: 'Hal Finney recibió la primera transacción.',
  author: 2,
  author_name: 'ana',
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
  is_edited: false,
  replies: [],
  reply_count: 0,
  is_active: true,
  vote_count: 0,
  user_vote: 0,
};

const renderList = (item) => renderWithProviders(
  <OptionalContentList
    pathId={3}
    nodeId={4}
    items={[item]}
    canReview
  />,
);

describe('OptionalContentList comments', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetOptionalContentComments.mockResolvedValue([]);
  });

  it('hides the empty comment block until the material is marked reviewed', async () => {
    renderList(unread);

    expect(screen.getByText('Para comentar, marca el contenido como revisado.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: unread.title })).toBeInTheDocument();
    await waitFor(() => {
      expect(mockGetOptionalContentComments).toHaveBeenCalled();
    });
    expect(screen.queryByText(/comentarios sobre este material/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/marca este material como revisado para comentar/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/no hay comentarios todavía/i)).not.toBeInTheDocument();
    expect(screen.queryByPlaceholderText(/escriba un comentario/i)).not.toBeInTheDocument();
  });

  it('shows only the composer after the material is reviewed', async () => {
    renderList({ ...unread, reviewed: true });

    expect(await screen.findByPlaceholderText(/escriba un comentario/i)).toBeInTheDocument();
    expect(screen.queryByText(/marca este material como revisado para comentar/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/comentarios sobre este material/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/no hay comentarios todavía/i)).not.toBeInTheDocument();
  });

  it('shows existing comments without the review notice', async () => {
    mockGetOptionalContentComments.mockResolvedValue([existingComment]);
    renderList(unread);

    expect(await screen.findByText(/hal finney recibió la primera transacción/i)).toBeInTheDocument();
    expect(screen.getByText(/comentarios sobre este material/i)).toBeInTheDocument();
    expect(screen.queryByText(/marca este material como revisado para comentar/i)).not.toBeInTheDocument();
    expect(screen.queryByPlaceholderText(/escriba un comentario/i)).not.toBeInTheDocument();
  });
});
