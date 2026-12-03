import { useEffect } from 'react';
import {
  Box,
  Dialog,
  IconButton,
  Typography,
} from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import SearchIcon from '@mui/icons-material/Search';
import { useTranslation } from 'react-i18next';
import { getAuthor, getContentId, getImageSrc, getTitle } from './contentItem';
import { indexOfContent, neighbor } from './watchQueue';

export default function ContentImageLightbox({
  item,
  queue,
  hasMore,
  loading,
  onClose,
  onSelect,
  onOpenDetails,
}) {
  const { t } = useTranslation('content');
  const contentId = getContentId(item);
  const index = indexOfContent(queue, contentId);
  const previous = neighbor(queue, contentId, -1);
  const next = neighbor(queue, contentId, 1);
  const src = getImageSrc(item);
  const title = getTitle(item) || t('common.untitled');
  useEffect(() => {
    const onKey = (event) => {
      if (event.key === 'Escape') onClose();
      if (event.key === 'ArrowLeft' && previous) onSelect(previous);
      if (event.key === 'ArrowRight' && next) onSelect(next);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, onSelect, previous, next]);

  return (
    <Dialog
      open
      onClose={onClose}
      fullScreen
      PaperProps={{ sx: { bgcolor: 'grey.900', color: 'common.white', backgroundImage: 'none' } }}
    >
      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', px: 1, pt: 1 }}>
        <Typography variant="body2" sx={{ color: 'grey.400' }}>
          {index >= 0 ? `${index + 1} / ${queue.length}${hasMore ? '+' : ''}` : ''}
        </Typography>
        <Box>
          <IconButton onClick={onOpenDetails} aria-label={t('watch.details')} sx={{ color: 'common.white' }}>
            <SearchIcon />
          </IconButton>
          <IconButton onClick={onClose} aria-label={t('watch.close')} sx={{ color: 'common.white' }}>
            <CloseIcon />
          </IconButton>
        </Box>
      </Box>
      <Box sx={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', px: 1, minHeight: 0 }}>
        <IconButton
          onClick={() => previous && onSelect(previous)}
          disabled={!previous}
          aria-label={t('watch.previous')}
          sx={{ color: 'common.white' }}
        >
          <ChevronLeftIcon sx={{ fontSize: 40 }} />
        </IconButton>
        <Box sx={{ flex: 1, display: 'flex', justifyContent: 'center', minWidth: 0 }}>
          {src ? (
            <Box
              component="img"
              src={src}
              alt={title}
              sx={{ maxWidth: '100%', maxHeight: '75vh', objectFit: 'contain' }}
            />
          ) : (
            <Typography color="grey.400">{loading ? t('watch.loading') : t('display.imageUnavailable')}</Typography>
          )}
        </Box>
        <IconButton
          onClick={() => next && onSelect(next)}
          disabled={!next}
          aria-label={t('watch.next')}
          sx={{ color: 'common.white' }}
        >
          <ChevronRightIcon sx={{ fontSize: 40 }} />
        </IconButton>
      </Box>
      <Typography variant="subtitle1" align="center" sx={{ px: 2, pb: 2 }}>
        {title}
        {getAuthor(item) ? ` — ${getAuthor(item)}` : ''}
      </Typography>
    </Dialog>
  );
}
