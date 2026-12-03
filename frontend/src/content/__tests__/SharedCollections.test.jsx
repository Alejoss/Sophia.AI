import { describe, it, expect, beforeEach, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import SharedCollections from '../SharedCollections';
import { renderWithProviders } from '../../test/formTestUtils';

const mockNavigate = vi.fn();
const mockGetPublicCollections = vi.fn();

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom');
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

vi.mock('../../api/contentApi', () => ({
  default: {
    getPublicCollections: (...args) => mockGetPublicCollections(...args),
  },
}));

const collection = {
  id: 3,
  name: 'The Liberator',
  description: 'Historia y documentos',
  owner_username: 'AlejandroVeintimilla',
  visible_item_count: 1490,
  banner: 'https://cdn.example.com/liberator-banner.jpg',
};

describe('SharedCollections', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('lists every shared collection with its banner', async () => {
    const user = userEvent.setup();
    mockGetPublicCollections.mockResolvedValue({
      results: [collection],
      current_page: 1,
      total_pages: 1,
      count: 1,
    });

    renderWithProviders(<SharedCollections />);

    expect(await screen.findByRole('img', { name: /banner de the liberator/i })).toHaveAttribute(
      'src',
      collection.banner,
    );
    expect(screen.getByText(/por alejandroVeintimilla/i)).toBeInTheDocument();
    expect(screen.getByText(/1490 elementos visibles/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /volver a buscar/i })).toHaveAttribute('href', '/search');

    await user.click(screen.getByRole('button', { name: /banner de the liberator/i }));
    expect(mockNavigate).toHaveBeenCalledWith('/content/collections/3', {
      state: { from: '/content/collections/shared' },
    });
  });

  it('paginates the full shared collection list', async () => {
    const user = userEvent.setup();
    mockGetPublicCollections
      .mockResolvedValueOnce({
        results: [collection],
        current_page: 1,
        total_pages: 2,
        count: 13,
      })
      .mockResolvedValueOnce({
        results: [{ ...collection, id: 9, name: 'Biblioteca Acracia', banner: null }],
        current_page: 2,
        total_pages: 2,
        count: 13,
      });

    renderWithProviders(<SharedCollections />);

    expect(await screen.findByText(/the liberator/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /^siguientes$/i }));

    expect(await screen.findByText(/biblioteca acracia/i)).toBeInTheDocument();
    expect(mockGetPublicCollections).toHaveBeenLastCalledWith({ page: 2, page_size: 12 });
  });

  it('shows the empty state when there are no shared collections', async () => {
    mockGetPublicCollections.mockResolvedValue({
      results: [],
      current_page: 1,
      total_pages: 1,
      count: 0,
    });

    renderWithProviders(<SharedCollections />);

    expect(
      await screen.findByText(/aún no hay colecciones públicas con contenido visible/i),
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(mockGetPublicCollections).toHaveBeenCalledWith({ page: 1, page_size: 12 });
    });
  });
});
