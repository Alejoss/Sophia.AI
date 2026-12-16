import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import ContentWatchOverlay from '../ContentWatchOverlay';

function video(id, title, durationMs) {
  return {
    id: id + 20,
    title,
    author: 'Alejandro',
    content: {
      id,
      media_type: 'VIDEO',
      original_title: title,
      duration_ms: durationMs,
    },
  };
}

describe('ContentWatchOverlay duration', () => {
  it('shows the stored length on the current item and the up-next row', () => {
    const current = video(8, 'Capítulo I', 1_259_000);
    const next = video(9, 'Capítulo II', 90_000);

    render(
      <MemoryRouter>
        <ContentWatchOverlay
          item={current}
          action={{ type: 'unavailable', mediaType: 'VIDEO' }}
          queue={[current, next]}
          hasMore={false}
          loading={false}
          loadingMore={false}
          error={null}
          onClose={() => {}}
          onSelect={() => {}}
          onLoadMore={() => {}}
          onOpenDetails={() => {}}
        />
      </MemoryRouter>,
    );

    expect(screen.getAllByText('20:59').length).toBeGreaterThan(0);
    expect(screen.getByLabelText('Duración 1:30')).toHaveTextContent('1:30');
  });
});
