import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { useState } from 'react';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import NodeDetail from '../NodeDetail';
import { renderWithProviders } from '../../test/formTestUtils';

const mockGetNode = vi.fn();
const mockGetKnowledgePath = vi.fn();
const routeParams = { pathId: '11', nodeId: '110' };

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom');
  return {
    ...actual,
    useNavigate: () => vi.fn(),
    useParams: () => ({ ...routeParams }),
  };
});

vi.mock('../../api/knowledgePathsApi', () => ({
  default: {
    getNode: (...args) => mockGetNode(...args),
    getKnowledgePath: (...args) => mockGetKnowledgePath(...args),
  },
}));

vi.mock('../../api/contentApi', () => ({
  default: {
    getContentPreview: vi.fn(),
  },
}));

const DESCRIPTION = [
  'Si prefieres la versión en inglés original puedes encontrarla aquí:',
  '',
  'https://nakamotoinstitute.org/library/protecting-privacy-with-electronic-cash/',
  '',
  'También, afortunadamente, Hal escribió mucho.',
].join('\n');

function AdvanceHarness() {
  const [, setTick] = useState(0);
  return (
    <>
      <button type="button" onClick={() => setTick(tick => tick + 1)}>
        advance
      </button>
      <NodeDetail />
    </>
  );
}

describe('NodeDetail description links', () => {
  beforeEach(() => {
    routeParams.pathId = '11';
    routeParams.nodeId = '110';
    vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    vi.clearAllMocks();
    mockGetNode.mockResolvedValue({
      id: 110,
      title: 'Hal Finney',
      description: DESCRIPTION,
      order: 2,
      quizzes: [],
      optional_contents: [],
      is_completed: false,
    });
    mockGetKnowledgePath.mockResolvedValue({
      id: 11,
      title: 'Historia de Bitcoin',
      author: 'otro',
      nodes: [
        { id: 109, order: 1 },
        { id: 110, order: 2 },
      ],
    });
  });

  it('renders a URL in the node description as a link that opens in a new tab', async () => {
    renderWithProviders(<NodeDetail />, {
      route: '/knowledge_path/11/nodes/110',
    });

    const link = await screen.findByRole('link', {
      name: 'https://nakamotoinstitute.org/library/protecting-privacy-with-electronic-cash/',
    });

    expect(link).toHaveAttribute(
      'href',
      'https://nakamotoinstitute.org/library/protecting-privacy-with-electronic-cash/',
    );
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    expect(screen.getByText(/puedes encontrarla aquí:/i)).toBeInTheDocument();
    expect(screen.getByText(/hal escribió mucho/i)).toBeInTheDocument();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('opens each node at the top of the page', async () => {
    const user = userEvent.setup();
    renderWithProviders(<AdvanceHarness />, {
      route: '/knowledge_path/11/nodes/110',
    });

    expect(await screen.findByRole('heading', { name: 'Hal Finney' })).toBeInTheDocument();
    expect(window.scrollTo).toHaveBeenCalledWith(0, 0);
    window.scrollTo.mockClear();

    routeParams.nodeId = '111';
    mockGetNode.mockResolvedValue({
      id: 111,
      title: 'Siguiente nodo',
      description: 'Contenido del nodo siguiente',
      order: 3,
      quizzes: [],
      optional_contents: [],
      is_completed: false,
    });
    await user.click(screen.getByRole('button', { name: 'advance' }));

    expect(window.scrollTo).toHaveBeenCalledWith(0, 0);
    expect(await screen.findByRole('heading', { name: 'Siguiente nodo' })).toBeInTheDocument();
  });
});
