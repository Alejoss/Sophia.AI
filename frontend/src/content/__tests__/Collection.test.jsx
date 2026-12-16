import { describe, it, expect, beforeEach, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import Collection from '../Collection';
import { renderWithProviders } from '../../test/formTestUtils';

const mockGetCollection = vi.fn();
const mockGetCollectionContent = vi.fn();

vi.mock('../../api/contentApi', () => ({
  default: {
    getCollection: (...args) => mockGetCollection(...args),
    getCollectionContent: (...args) => mockGetCollectionContent(...args),
  },
}));

vi.mock('../watch/ContentCard', () => ({
  default: ({ item }) => <article>{item.title}</article>,
}));

vi.mock('../watch/InlineContentStage', () => ({
  default: () => null,
}));

const items = [
  {
    id: 1,
    title: 'Análisis del Discurso de Milei',
    user: 7,
    content: { id: 11, original_title: 'Análisis del Discurso de Milei', media_type: 'VIDEO' },
  },
  {
    id: 2,
    title: 'Comentario corto sobre Elon Musk',
    user: 7,
    content: { id: 12, original_title: 'Comentario corto sobre Elon Musk', media_type: 'VIDEO' },
  },
];

const sortItems = (params) => {
  const query = (params.search || '').trim().toLowerCase();
  const filtered = query
    ? items.filter((item) => item.title.toLowerCase().includes(query))
    : items;
  const direction = params.order === 'desc' ? -1 : 1;
  const sorted = [...filtered].sort((left, right) => {
    if (params.sort === 'date') return (left.id - right.id) * direction;
    return left.title.localeCompare(right.title, 'es') * direction;
  });
  return { count: sorted.length, results: sorted };
};

const renderCollection = () => renderWithProviders(
  <Routes>
    <Route path="/content/collections/:collectionId" element={<Collection />} />
  </Routes>,
  { route: '/content/collections/2' },
);

describe('Collection', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetCollection.mockResolvedValue({
      name: 'Investigación de Alejandro',
      description: 'Años de investigación',
      is_owner: true,
      owner_username: 'alejandro',
      banner: '',
    });
    mockGetCollectionContent.mockImplementation(async (_id, params) => sortItems(params));
  });

  it('loads the newest content first and lets the user change the order', async () => {
    const user = userEvent.setup();
    renderCollection();

    expect(await screen.findByText('Análisis del Discurso de Milei')).toBeInTheDocument();
    expect(mockGetCollectionContent).toHaveBeenCalledWith('2', {
      page: 1,
      page_size: 24,
      search: '',
      sort: 'date',
      order: 'desc',
    });

    const titles = () => screen.getAllByRole('article').map((node) => node.textContent);
    expect(titles()).toEqual([
      'Comentario corto sobre Elon Musk',
      'Análisis del Discurso de Milei',
    ]);
    expect(screen.getByRole('combobox', { name: 'Ordenar por' })).toHaveTextContent('Fecha');
    expect(screen.getByRole('button', { name: 'Descendente' })).toHaveAttribute('aria-pressed', 'true');

    await user.click(screen.getByLabelText('Ordenar por'));
    await user.click(await screen.findByRole('option', { name: 'Nombre' }));
    await user.click(screen.getByRole('button', { name: 'Ascendente' }));

    await waitFor(() => {
      expect(mockGetCollectionContent).toHaveBeenLastCalledWith('2', {
        page: 1,
        page_size: 24,
        search: '',
        sort: 'name',
        order: 'asc',
      });
      expect(titles()).toEqual([
        'Análisis del Discurso de Milei',
        'Comentario corto sobre Elon Musk',
      ]);
    });
  });

  it('searches inside the collection and shows an empty state when nothing matches', async () => {
    const user = userEvent.setup();
    renderCollection();

    await screen.findByText('Análisis del Discurso de Milei');
    await user.type(screen.getByRole('textbox', { name: 'Buscar en la colección' }), 'milei');

    await waitFor(() => {
      expect(mockGetCollectionContent).toHaveBeenLastCalledWith('2', expect.objectContaining({
        search: 'milei',
        sort: 'date',
        order: 'desc',
        page: 1,
      }));
      expect(screen.getByText('1 resultado')).toBeInTheDocument();
    }, { timeout: 2000 });
    expect(screen.getByText('Análisis del Discurso de Milei')).toBeInTheDocument();
    expect(screen.queryByText('Comentario corto sobre Elon Musk')).not.toBeInTheDocument();

    await user.type(screen.getByRole('textbox', { name: 'Buscar en la colección' }), 'zzz');
    expect(await screen.findByText('Ningún elemento coincide con la búsqueda.')).toBeInTheDocument();
  });
});
