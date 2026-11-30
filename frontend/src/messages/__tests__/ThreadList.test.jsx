import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ThreadList from '../ThreadList';
import { renderWithProviders } from '../../test/formTestUtils';
import { fetchThreads } from '../../api/messagesApi';

vi.mock('../../api/messagesApi', () => ({
  fetchThreads: vi.fn().mockResolvedValue({ data: [] }),
}));

describe('ThreadList search form', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    fetchThreads.mockResolvedValue({ data: [] });
  });

  it('prevents full-page navigation on Enter in the search field', async () => {
    const user = userEvent.setup();
    renderWithProviders(<ThreadList onThreadSelect={vi.fn()} />);

    const search = await screen.findByPlaceholderText(/buscar conversaciones/i);
    const form = search.closest('form');
    expect(form).toBeTruthy();
    expect(form).toHaveAttribute('novalidate');

    const submitEvent = new Event('submit', { bubbles: true, cancelable: true });
    const prevented = !form.dispatchEvent(submitEvent) || submitEvent.defaultPrevented;
    expect(prevented).toBe(true);

    await user.type(search, 'alice{enter}');
    expect(search).toHaveValue('alice');
  });

  it('renders a thread when the other participant has no username', async () => {
    fetchThreads.mockResolvedValue({
      data: {
        results: [{
          id: 3,
          participant1: { id: 1, username: 'testuser' },
          participant2: { id: 4, username: '' },
          last_message: { text: 'hola tarjeta', timestamp: null },
        }],
      },
    });

    renderWithProviders(<ThreadList onThreadSelect={vi.fn()} />);

    expect(await screen.findByText(/hola tarjeta/i)).toBeInTheDocument();
  });

  it('shows an empty inbox when the payload is empty', async () => {
    fetchThreads.mockResolvedValue({ data: null });

    renderWithProviders(<ThreadList onThreadSelect={vi.fn()} />);

    expect(await screen.findByText(/aún no hay conversaciones/i)).toBeInTheDocument();
  });
});
