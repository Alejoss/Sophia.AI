import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import i18n from '../../i18n';
import Notifications from '../Notifications';

const PATH_TITLE = 'La Real Historia de Bitcoin y la Guerra por las Criptomonedas';

function renderNotifications(notifications) {
  return render(
    <MemoryRouter>
      <Notifications notifications={notifications} />
    </MemoryRouter>,
  );
}

describe('Notifications path completion copy', () => {
  it('writes completó with an accent when the saved description lost it', async () => {
    await i18n.changeLanguage('es');

    renderNotifications([
      {
        id: 1,
        actor: 'Landia',
        actor_id: 7,
        verb: 'completo tu camino de conocimiento',
        description: `Landia completo tu camino de conocimiento "${PATH_TITLE}"`,
        timestamp: '2026-12-01T13:08:55Z',
        unread: true,
        context_title: PATH_TITLE,
        target: { id: 12, title: PATH_TITLE },
        target_url: '/knowledge_path/12',
      },
    ]);

    expect(
      screen.getByText(`Landia completó tu camino de conocimiento "${PATH_TITLE}"`),
    ).toBeInTheDocument();
    expect(screen.queryByText(/completo tu camino de conocimiento/)).not.toBeInTheDocument();
  });

  it('restores the accent in the saved description when the path title is gone', async () => {
    await i18n.changeLanguage('es');

    renderNotifications([
      {
        id: 2,
        actor: 'Landia',
        verb: 'completo tu camino de conocimiento',
        description: 'Landia completo tu camino de conocimiento "ASCII Path"',
        timestamp: '2026-12-01T13:08:55Z',
        unread: false,
      },
    ]);

    expect(
      screen.getByText('Landia completó tu camino de conocimiento "ASCII Path"'),
    ).toBeInTheDocument();
  });

  it('uses the English sentence when the UI language is English', async () => {
    await i18n.changeLanguage('en');

    const view = renderNotifications([
      {
        id: 3,
        actor: 'Landia',
        verb: 'completó tu camino de conocimiento',
        description: `Landia completó tu camino de conocimiento "${PATH_TITLE}"`,
        timestamp: '2026-12-01T13:08:55Z',
        unread: false,
        context_title: PATH_TITLE,
      },
    ]);

    expect(
      screen.getByText(`Landia completed your knowledge path "${PATH_TITLE}"`),
    ).toBeInTheDocument();

    view.unmount();
    await i18n.changeLanguage('es');
  });
});
