import { act, renderHook, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { AuthContext } from '../../../context/AuthContext';
import { mockAuthValue } from '../../../test/formTestUtils';
import { useWatchSession } from '../useWatchSession';

function video(id) {
  return {
    id: id + 10,
    title: `Video ${id}`,
    user: 3,
    content: {
      id,
      media_type: 'VIDEO',
      original_title: `Video ${id}`,
      url: `https://youtu.be/video${id}xxxxx`,
    },
  };
}

function text(id) {
  return {
    id: id + 10,
    title: `Texto ${id}`,
    user: 3,
    content: {
      id,
      media_type: 'TEXT',
      original_title: `Texto ${id}`,
      url: `https://example.com/${id}`,
    },
  };
}

function renderSession(fetchPage, locate = 'mixed') {
  const wrapper = ({ children }) => (
    <AuthContext.Provider value={mockAuthValue}>
      <MemoryRouter initialEntries={['/content/collections/2']}>
        {children}
      </MemoryRouter>
    </AuthContext.Provider>
  );
  return renderHook(() => useWatchSession({ fetchPage, locate }), { wrapper });
}

describe('useWatchSession', () => {
  it('plays a video in place and loads the following page of the list', async () => {
    const fetchPage = vi.fn(async (page) => ({
      items: page === 1 ? [text(1), video(2)] : [video(3)],
      totalPages: 2,
    }));
    const { result } = renderSession(fetchPage);

    act(() => {
      result.current.open(video(2));
    });

    await waitFor(() => {
      expect(result.current.queue.map((item) => item.content.id)).toEqual([2, 3]);
    });
    expect(result.current.current.content.id).toBe(2);
    expect(fetchPage).toHaveBeenCalledWith(1, 'VIDEO');
    expect(fetchPage).toHaveBeenCalledWith(2, 'VIDEO');
  });

  it('opens an external page instead of the player', () => {
    const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null);
    const fetchPage = vi.fn(async () => ({ items: [], totalPages: 1 }));
    const { result } = renderSession(fetchPage);

    act(() => {
      result.current.open(text(8));
    });

    expect(openSpy).toHaveBeenCalledWith('https://example.com/8', '_blank', 'noopener,noreferrer');
    expect(result.current.current).toBeNull();
    openSpy.mockRestore();
  });
});
