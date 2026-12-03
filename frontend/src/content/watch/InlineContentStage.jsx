import { useContext } from 'react';
import { AuthContext } from '../../context/AuthContext';
import { resolveCardAction } from './contentItem';
import ContentImageLightbox from './ContentImageLightbox';
import ContentWatchOverlay from './ContentWatchOverlay';

export default function InlineContentStage({ watch, onOpenDetails }) {
  const auth = useContext(AuthContext);
  const isAuthenticated = Boolean(auth?.isAuthenticated);
  const item = watch.current;
  if (!item) return null;

  const action = resolveCardAction(item, isAuthenticated);
  if (action.type === 'image') {
    return (
      <ContentImageLightbox
        item={item}
        queue={watch.queue}
        hasMore={watch.hasMore}
        loading={watch.loading}
        onClose={watch.close}
        onSelect={watch.select}
        onOpenDetails={() => onOpenDetails(item)}
      />
    );
  }

  return (
    <ContentWatchOverlay
      item={item}
      action={action}
      queue={watch.queue}
      hasMore={watch.hasMore}
      loading={watch.loading}
      loadingMore={watch.loadingMore}
      error={watch.error}
      onClose={watch.close}
      onSelect={watch.select}
      onLoadMore={watch.loadMore}
      onOpenDetails={() => onOpenDetails(item)}
    />
  );
}
