import { describe, it, expect, beforeEach, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createTheme, ThemeProvider } from '@mui/material/styles';
import MessageThread from '../MessageThread';
import { renderWithProviders, unauthenticatedAuth } from '../../test/formTestUtils';
import createThemeConfig from '../../theme/theme';

const mockFetchOrCreateThread = vi.fn();
const mockFetchMessages = vi.fn();
const mockSendMessage = vi.fn();

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom');
  return {
    ...actual,
    useParams: () => ({ userId: '2' }),
  };
});

vi.mock('../../api/messagesApi', () => ({
  fetchOrCreateThread: (...args) => mockFetchOrCreateThread(...args),
  fetchMessages: (...args) => mockFetchMessages(...args),
  sendMessage: (...args) => mockSendMessage(...args),
}));

const thread = {
  id: 9,
  participant1: { id: 1, username: 'testuser' },
  participant2: { id: 2, username: 'bob' },
};

const receivedMessage = {
  id: 1,
  text: 'Hola Ale, como te va?',
  timestamp: '2026-04-16T12:18:19Z',
  sender: { id: 2, username: 'bob' },
};

describe('MessageThread form', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockFetchOrCreateThread.mockResolvedValue({ data: thread });
    mockFetchMessages.mockResolvedValue({ data: [] });
  });

  it('shows a validation error on empty submit and does not call the API', async () => {
    const user = userEvent.setup();
    renderWithProviders(<MessageThread />);

    await screen.findByText(/aún no hay mensajes/i);
    await user.click(screen.getByRole('button', { name: /^enviar$/i }));

    expect(
      await screen.findByText(/escribe un mensaje antes de enviar/i),
    ).toBeInTheDocument();
    expect(mockSendMessage).not.toHaveBeenCalled();
  });

  it('sends the message and reloads the thread', async () => {
    const user = userEvent.setup();
    mockSendMessage.mockResolvedValue({});
    renderWithProviders(<MessageThread />);

    await screen.findByText(/aún no hay mensajes/i);
    await user.type(
      screen.getByPlaceholderText(/escriba su mensaje/i),
      'Hola, ¿cómo estás?',
    );
    await user.click(screen.getByRole('button', { name: /^enviar$/i }));

    await waitFor(() => {
      expect(mockSendMessage).toHaveBeenCalledWith(9, 'Hola, ¿cómo estás?');
    });
    await waitFor(() => {
      expect(mockFetchMessages).toHaveBeenCalledTimes(2);
    });
  });

  it('shows a Spanish alert when the API call fails', async () => {
    const user = userEvent.setup();
    mockSendMessage.mockRejectedValue({
      response: { data: { error: 'No se pudo enviar el mensaje' } },
    });
    renderWithProviders(<MessageThread />);

    await screen.findByText(/aún no hay mensajes/i);
    await user.type(screen.getByPlaceholderText(/escriba su mensaje/i), 'Hola');
    await user.click(screen.getByRole('button', { name: /^enviar$/i }));

    expect(
      await screen.findByText(/no se pudo enviar el mensaje/i),
    ).toBeInTheDocument();
  });

  it('scrolls the message log itself and does not scroll the page', async () => {
    const scrollIntoView = vi.spyOn(Element.prototype, 'scrollIntoView');
    mockFetchMessages.mockResolvedValue({
      data: [
        receivedMessage,
        { ...receivedMessage, id: 2, text: 'Segundo mensaje' },
      ],
    });

    renderWithProviders(<MessageThread />);

    const log = await screen.findByRole('log', { name: /mensajes de la conversación/i });
    const form = screen.getByRole('button', { name: /^enviar$/i }).closest('form');
    const gutter = log.parentElement;
    const styles = window.getComputedStyle(log);
    const gutterStyles = window.getComputedStyle(gutter);

    expect(form.parentElement.contains(log)).toBe(true);
    expect(log.contains(form)).toBe(false);
    // Gutter keeps the clip edge off the title bar and the composer.
    expect(gutterStyles.paddingTop).toBe('16px');
    expect(gutterStyles.paddingBottom).toBe('16px');
    expect(gutterStyles.overflow).toBe('hidden');
    expect(styles.overflowY).toBe('auto');
    expect(styles.maxHeight).not.toBe('400px');
    expect(styles.overscrollBehaviorY === 'contain' || styles.overscrollBehavior === 'contain').toBe(true);
    expect(scrollIntoView).not.toHaveBeenCalled();

    scrollIntoView.mockRestore();
  });

  it('renders the thread when the viewer or a sender is missing', async () => {
    mockFetchMessages.mockResolvedValue({
      data: {
        results: [
          {
            id: 7,
            text: 'pago con tarjeta',
            timestamp: '2026-11-30T12:00:00Z',
            sender: null,
          },
        ],
      },
    });

    renderWithProviders(<MessageThread />, { auth: unauthenticatedAuth() });

    expect(await screen.findByText(/pago con tarjeta/i)).toBeInTheDocument();
    expect(screen.getAllByText(/usuario/i).length).toBeGreaterThan(0);
  });

  it('keeps received message text readable in dark mode', async () => {
    mockFetchMessages.mockResolvedValue({ data: [receivedMessage] });
    const darkTheme = createTheme(createThemeConfig('dark'));

    renderWithProviders(
      <ThemeProvider theme={darkTheme}>
        <MessageThread />
      </ThemeProvider>,
    );

    const messageText = await screen.findByText(/hola ale, como te va/i);
    const bubble = messageText.closest('div');
    expect(bubble).not.toBeNull();

    const styles = window.getComputedStyle(bubble);
    // Dark-mode received bubbles use grey.800 (#424242), not light grey.200.
    expect(styles.backgroundColor).toBe('rgb(66, 66, 66)');
    expect(styles.color).toBe('rgb(224, 224, 224)');
  });
});
