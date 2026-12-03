import { describe, it, expect, beforeEach, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import CommentSection from '../CommentSection';
import { renderWithProviders } from '../../test/formTestUtils';

const mockGetTopicComments = vi.fn();
const mockAddTopicComment = vi.fn();
const mockGetOptionalContentComments = vi.fn();

vi.mock('../../api/commentsApi', () => ({
  default: {
    getKnowledgePathComments: vi.fn(),
    getContentComments: vi.fn(),
    getTopicComments: (...args) => mockGetTopicComments(...args),
    addKnowledgePathComment: vi.fn(),
    addContentComment: vi.fn(),
    addTopicComment: (...args) => mockAddTopicComment(...args),
    deleteComment: vi.fn(),
    updateComment: vi.fn(),
    addCommentReply: vi.fn(),
    getDiscussionQuestionComments: vi.fn().mockResolvedValue([]),
    addDiscussionQuestionComment: vi.fn(),
    getOptionalContentComments: (...args) => mockGetOptionalContentComments(...args),
    addOptionalContentComment: vi.fn(),
  },
}));

vi.mock('../../votes/VoteComponent', () => ({
  default: () => <div data-testid="vote-component" />,
}));

describe('CommentSection form', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetTopicComments.mockResolvedValue([]);
  });

  it('shows a validation error on empty submit and does not call the API', async () => {
    const user = userEvent.setup();
    renderWithProviders(<CommentSection topicId={5} />);

    await screen.findByText(/no hay comentarios todavía/i);
    await user.click(screen.getByRole('button', { name: /publicar comentario/i }));

    expect(
      await screen.findByText(/escribe un comentario antes de publicar/i),
    ).toBeInTheDocument();
    expect(mockAddTopicComment).not.toHaveBeenCalled();
  });

  it('submits the comment and reloads the list', async () => {
    const user = userEvent.setup();
    mockAddTopicComment.mockResolvedValue({});
    renderWithProviders(<CommentSection topicId={5} />);

    await screen.findByText(/no hay comentarios todavía/i);
    await user.type(
      screen.getByPlaceholderText(/escriba un comentario/i),
      'Muy buen tema',
    );
    await user.click(screen.getByRole('button', { name: /publicar comentario/i }));

    await waitFor(() => {
      expect(mockAddTopicComment).toHaveBeenCalledWith(5, 'Muy buen tema');
    });
    await waitFor(() => {
      expect(mockGetTopicComments).toHaveBeenCalledTimes(2);
    });
  });

  it('shows a Spanish alert when the API call fails', async () => {
    const user = userEvent.setup();
    mockAddTopicComment.mockRejectedValue({
      response: { data: { error: 'No se pudo agregar el comentario' } },
    });
    renderWithProviders(<CommentSection topicId={5} />);

    await screen.findByText(/no hay comentarios todavía/i);
    await user.type(
      screen.getByPlaceholderText(/escriba un comentario/i),
      'Muy buen tema',
    );
    await user.click(screen.getByRole('button', { name: /publicar comentario/i }));

    expect(
      await screen.findByText(/no se pudo agregar el comentario/i),
    ).toBeInTheDocument();
  });
});

const optionalComment = {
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

describe('CommentSection optional mission empty state', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetOptionalContentComments.mockResolvedValue([]);
  });

  it('renders nothing when there are no comments and the form is hidden', async () => {
    const { container } = renderWithProviders(
      <CommentSection
        optionalContentId={9}
        dense
        hideForm
        hideFormNotice="Marca este material como revisado para comentar."
        suppressEmptyState
      />,
    );

    await waitFor(() => {
      expect(mockGetOptionalContentComments).toHaveBeenCalled();
    });
    expect(screen.queryByText(/comentarios sobre este material/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/no hay comentarios todavía/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/marca este material como revisado/i)).not.toBeInTheDocument();
    expect(container).toBeEmptyDOMElement();
  });

  it('shows the composer without the empty-state copy once the material is reviewed', async () => {
    renderWithProviders(
      <CommentSection optionalContentId={9} dense suppressEmptyState />,
    );

    expect(await screen.findByPlaceholderText(/escriba un comentario/i)).toBeInTheDocument();
    expect(screen.queryByText(/no hay comentarios todavía/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/comentarios sobre este material/i)).not.toBeInTheDocument();
  });

  it('shows comments and skips the review notice', async () => {
    mockGetOptionalContentComments.mockResolvedValue([optionalComment]);
    renderWithProviders(
      <CommentSection
        optionalContentId={9}
        dense
        hideForm
        hideFormNotice="Marca este material como revisado para comentar."
        suppressEmptyState
      />,
    );

    expect(await screen.findByText(/hal finney recibió la primera transacción/i)).toBeInTheDocument();
    expect(screen.queryByText(/marca este material como revisado/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/no hay comentarios todavía/i)).not.toBeInTheDocument();
  });
});
