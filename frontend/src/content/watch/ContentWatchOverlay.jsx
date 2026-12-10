import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  Box,
  Button,
  Dialog,
  IconButton,
  Typography,
  useMediaQuery,
} from '@mui/material';
import { useTheme } from '@mui/material/styles';
import CloseIcon from '@mui/icons-material/Close';
import SearchIcon from '@mui/icons-material/Search';
import SkipNextIcon from '@mui/icons-material/SkipNext';
import { useTranslation } from 'react-i18next';
import { Video, VideoPlayer, NeutralVideoSkin, usePlayer } from '@videojs/react/video';
import { YouTubeVideo } from '@videojs/react/media/youtube-video';
import '@videojs/react/video/neutral-skin.css';
import { LOGIN_PATH } from '../../utils/authErrorHandler';
import { getAuthor, getContentId, getDurationLabel, getDurationMs, getThumbnail, getTitle } from './contentItem';
import DurationBadge from '../DurationBadge';
import { neighbor } from './watchQueue';
import { resolveMediaUrl } from '../../utils/fileUtils';

const COUNTDOWN_SECONDS = 5;
const NEAR_END_SECONDS = 10;

function WatchSignals({ onNearEnd, onEnded }) {
  const currentTime = usePlayer((state) => state.currentTime);
  const duration = usePlayer((state) => state.duration);
  const ended = usePlayer((state) => state.ended);
  const remaining = Number(duration) - Number(currentTime);
  const nearEnd = !ended && Number.isFinite(remaining) && remaining <= NEAR_END_SECONDS && remaining > 0.4;

  useEffect(() => {
    onNearEnd(nearEnd);
  }, [nearEnd, onNearEnd]);

  useEffect(() => {
    if (ended) onEnded();
  }, [ended, onEnded]);

  return null;
}

function QueueList({
  queue,
  currentId,
  hasMore,
  loading,
  loadingMore,
  onSelect,
  onLoadMore,
}) {
  const { t } = useTranslation('content');
  const currentRef = useRef(null);
  const sentinelRef = useRef(null);
  const nextId = neighbor(queue, currentId, 1) ? getContentId(neighbor(queue, currentId, 1)) : null;

  useEffect(() => {
    currentRef.current?.scrollIntoView({ block: 'nearest' });
  }, [currentId]);

  useEffect(() => {
    if (!hasMore || loading || !sentinelRef.current) return undefined;
    const node = sentinelRef.current;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) onLoadMore();
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasMore, loading, onLoadMore, queue.length]);

  return (
    <Box sx={{ overflow: 'auto', minHeight: 0, maxHeight: { xs: '42vh', md: '70vh' } }}>
      <Typography variant="subtitle2" sx={{ px: 2, py: 1.5 }}>
        {t('watch.upNext')}
      </Typography>
      {queue.map((entry) => {
        const id = getContentId(entry);
        const active = String(id) === String(currentId);
        const isNext = String(id) === String(nextId);
        const thumb = resolveMediaUrl(getThumbnail(entry)) || getThumbnail(entry);
        return (
          <Box
            key={id}
            ref={active ? currentRef : undefined}
            component="button"
            type="button"
            onClick={() => onSelect(entry)}
            sx={{
              display: 'flex',
              gap: 1.5,
              width: '100%',
              textAlign: 'left',
              border: 'none',
              borderLeft: '3px solid',
              borderLeftColor: active ? 'primary.main' : 'transparent',
              bgcolor: active ? 'action.selected' : 'transparent',
              color: 'text.primary',
              cursor: 'pointer',
              px: 2,
              py: 1,
              '&:hover': { bgcolor: 'action.hover' },
            }}
          >
            <Box
              sx={{
                position: 'relative',
                width: 120,
                height: 68,
                flexShrink: 0,
                bgcolor: 'action.hover',
                overflow: 'hidden',
                borderRadius: 0.5,
              }}
            >
              {thumb && (
                <Box component="img" src={thumb} alt="" sx={{ width: '100%', height: '100%', objectFit: 'cover' }} />
              )}
              <DurationBadge durationMs={getDurationMs(entry)} />
            </Box>
            <Box sx={{ minWidth: 0 }}>
              {isNext && (
                <Typography variant="caption" color="primary" sx={{ display: 'block' }}>
                  {t('watch.next')}
                </Typography>
              )}
              {active && (
                <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                  {t('watch.playing')}
                </Typography>
              )}
              <Typography variant="body2" sx={{ fontWeight: 600 }} noWrap>
                {getTitle(entry) || t('common.untitled')}
              </Typography>
              {getAuthor(entry) && (
                <Typography variant="caption" color="text.secondary" noWrap>
                  {getAuthor(entry)}
                </Typography>
              )}
            </Box>
          </Box>
        );
      })}
      {hasMore && <Box ref={sentinelRef} sx={{ height: 8 }} />}
      {(loading || loadingMore) && (
        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', px: 2, py: 1 }}>
          {t('watch.loading')}
        </Typography>
      )}
    </Box>
  );
}

function EndCard({
  nextItem,
  countdown,
  autoAdvance,
  onPlayNext,
  onCancel,
  onReplay,
}) {
  const { t } = useTranslation('content');
  const title = nextItem ? (getTitle(nextItem) || t('common.untitled')) : '';
  const thumb = nextItem ? (resolveMediaUrl(getThumbnail(nextItem)) || getThumbnail(nextItem)) : null;
  const nextDuration = nextItem ? getDurationMs(nextItem) : null;

  return (
    <Box
      sx={{
        position: 'absolute',
        inset: 0,
        bgcolor: 'rgba(0,0,0,0.82)',
        color: 'common.white',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        p: 2,
        zIndex: 2,
      }}
    >
      <Box sx={{ maxWidth: 420, width: '100%', textAlign: 'center' }}>
        {nextItem ? (
          <>
            <Typography variant="overline">{t('watch.next')}</Typography>
            {thumb && (
              <Box sx={{ position: 'relative', my: 1 }}>
                <Box
                  component="img"
                  src={thumb}
                  alt=""
                  sx={{ width: '100%', aspectRatio: '16 / 9', objectFit: 'cover', borderRadius: 1, display: 'block' }}
                />
                <DurationBadge durationMs={nextDuration} />
              </Box>
            )}
            <Typography variant="subtitle1" sx={{ mb: 1 }}>{title}</Typography>
            {!thumb && nextDuration != null && (
              <Typography variant="body2" sx={{ mb: 1 }}>{getDurationLabel(nextItem)}</Typography>
            )}
            {autoAdvance && (
              <Typography variant="body2" sx={{ mb: 1 }}>
                {t('watch.startsIn', { seconds: countdown })}
              </Typography>
            )}
            <Box sx={{ display: 'flex', gap: 1, justifyContent: 'center' }}>
              <Button variant="contained" onClick={onPlayNext}>{t('watch.playNext')}</Button>
              <Button variant="text" color="inherit" onClick={onCancel}>{t('watch.cancel')}</Button>
            </Box>
          </>
        ) : (
          <Button variant="contained" onClick={onReplay}>{t('watch.replay')}</Button>
        )}
      </Box>
    </Box>
  );
}

export default function ContentWatchOverlay({
  item,
  action,
  queue,
  hasMore,
  loading,
  loadingMore,
  error,
  onClose,
  onSelect,
  onLoadMore,
  onOpenDetails,
}) {
  const { t } = useTranslation('content');
  const theme = useTheme();
  const fullscreen = useMediaQuery(theme.breakpoints.down('md'));
  const location = useLocation();
  const contentId = getContentId(item);
  const title = getTitle(item) || t('common.untitled');
  const author = getAuthor(item);
  const durationLabel = getDurationLabel(item);
  const poster = resolveMediaUrl(getThumbnail(item)) || getThumbnail(item) || undefined;
  const nextItem = neighbor(queue, contentId, 1);
  const mediaRef = useRef(null);
  const advanceRef = useRef(() => {});
  const advancedRef = useRef(false);
  const [nearEnd, setNearEnd] = useState(false);
  const [showEndCard, setShowEndCard] = useState(false);
  const [autoAdvance, setAutoAdvance] = useState(true);
  const [countdown, setCountdown] = useState(COUNTDOWN_SECONDS);

  const loginHref = `${LOGIN_PATH}?next=${encodeURIComponent(`${location.pathname}${location.search || ''}`)}`;

  useEffect(() => {
    setNearEnd(false);
    setShowEndCard(false);
    setAutoAdvance(true);
    setCountdown(COUNTDOWN_SECONDS);
    advancedRef.current = false;
  }, [contentId]);

  const handleNearEnd = useCallback((value) => {
    setNearEnd(value);
  }, []);

  const handleEnded = useCallback(() => {
    setShowEndCard(true);
    setCountdown(COUNTDOWN_SECONDS);
  }, []);

  const playNext = useCallback(() => {
    if (nextItem) onSelect(nextItem);
  }, [nextItem, onSelect]);

  advanceRef.current = playNext;

  useEffect(() => {
    if (!showEndCard || !autoAdvance || !nextItem) return undefined;
    if (countdown <= 0) {
      if (!advancedRef.current) {
        advancedRef.current = true;
        advanceRef.current();
      }
      return undefined;
    }
    const timer = setTimeout(() => setCountdown((value) => value - 1), 1000);
    return () => clearTimeout(timer);
  }, [showEndCard, autoAdvance, countdown, nextItem]);

  const replay = () => {
    const media = mediaRef.current;
    setShowEndCard(false);
    setAutoAdvance(false);
    if (!media) return;
    try {
      media.currentTime = 0;
    } catch {
      // The embed may reject a seek before it is ready.
    }
    const pending = media.play?.();
    pending?.catch?.(() => {});
  };

  const source = action?.source;
  const showPlayer = action?.type === 'watch' && source;

  let media = null;
  if (showPlayer && source.kind === 'audio') {
    media = (
      <Box sx={{ p: 2 }}>
        {poster && (
          <Box component="img" src={poster} alt="" sx={{ width: '100%', maxHeight: 240, objectFit: 'cover', mb: 2 }} />
        )}
        <audio
          key={contentId}
          ref={mediaRef}
          controls
          autoPlay
          src={source.src}
          style={{ width: '100%' }}
          onEnded={handleEnded}
          onTimeUpdate={(event) => {
            const element = event.currentTarget;
            const remaining = element.duration - element.currentTime;
            setNearEnd(Number.isFinite(remaining) && remaining <= NEAR_END_SECONDS && remaining > 0.4);
          }}
        >
          {t('display.audioUnsupported')}
        </audio>
      </Box>
    );
  } else if (showPlayer && source.kind === 'youtube') {
    media = (
      <VideoPlayer key={contentId} poster={poster}>
        <WatchSignals onNearEnd={handleNearEnd} onEnded={handleEnded} />
        <NeutralVideoSkin style={{ width: '100%', aspectRatio: '16 / 9' }}>
          <YouTubeVideo
            mediaRef={mediaRef}
            playsInline
            autoPlay
            source={{
              src: source.src,
              engine: {
                youtube: {
                  origin: window.location.origin,
                  referrerPolicy: 'strict-origin-when-cross-origin',
                },
              },
            }}
          />
        </NeutralVideoSkin>
      </VideoPlayer>
    );
  } else if (showPlayer) {
    media = (
      <VideoPlayer key={contentId} poster={poster}>
        <WatchSignals onNearEnd={handleNearEnd} onEnded={handleEnded} />
        <NeutralVideoSkin style={{ width: '100%', aspectRatio: '16 / 9' }}>
          <Video
            mediaRef={mediaRef}
            src={source.src}
            playsInline
            autoPlay
            crossOrigin="anonymous"
          />
        </NeutralVideoSkin>
      </VideoPlayer>
    );
  }

  return (
    <Dialog
      open
      onClose={onClose}
      fullScreen={fullscreen}
      maxWidth="lg"
      fullWidth
      aria-labelledby="watch-title"
    >
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: '1fr', md: 'minmax(0, 1.7fr) minmax(280px, 1fr)' },
          alignItems: 'stretch',
          maxHeight: { md: '90vh' },
        }}
      >
        <Box sx={{ display: 'flex', flexDirection: 'column', minWidth: 0, minHeight: 0 }}>
          <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 1, px: 2, py: 1.5 }}>
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Typography id="watch-title" variant="h6" noWrap>{title}</Typography>
              {author && (
                <Typography variant="body2" color="text.secondary" noWrap>{author}</Typography>
              )}
              {durationLabel && (
                <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                  {durationLabel}
                </Typography>
              )}
            </Box>
            <IconButton onClick={onOpenDetails} aria-label={t('watch.details')}>
              <SearchIcon />
            </IconButton>
            <IconButton onClick={onClose} aria-label={t('watch.close')}>
              <CloseIcon />
            </IconButton>
          </Box>
          <Box sx={{ position: 'relative', bgcolor: 'common.black' }}>
            {media}
            {action?.type === 'signin' && (
              <Box sx={{ p: 4, textAlign: 'center' }}>
                <Typography sx={{ mb: 2 }}>
                  {action.mediaType === 'AUDIO' ? t('display.signInAudio') : t('display.signInVideo')}
                </Typography>
                <Button component={Link} to={loginHref} variant="outlined">{t('display.signIn')}</Button>
              </Box>
            )}
            {action?.type === 'unavailable' && (
              <Box sx={{ p: 4, textAlign: 'center' }}>
                <Typography>
                  {action.mediaType === 'AUDIO' ? t('display.audioUnavailable') : t('display.videoUnavailable')}
                </Typography>
              </Box>
            )}
            {nearEnd && autoAdvance && nextItem && !showEndCard && (
              <Box
                sx={{
                  position: 'absolute',
                  right: 12,
                  bottom: 56,
                  zIndex: 2,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 1,
                  bgcolor: 'rgba(0,0,0,0.8)',
                  color: 'common.white',
                  borderRadius: 1,
                  px: 1.5,
                  py: 1,
                  maxWidth: '70%',
                }}
              >
                <Typography variant="body2" noWrap sx={{ flex: 1 }}>
                  {t('watch.next')}: {getTitle(nextItem)}
                </Typography>
                <IconButton size="small" color="inherit" aria-label={t('watch.playNext')} onClick={playNext}>
                  <SkipNextIcon />
                </IconButton>
                <IconButton size="small" color="inherit" aria-label={t('watch.cancel')} onClick={() => setAutoAdvance(false)}>
                  <CloseIcon fontSize="small" />
                </IconButton>
              </Box>
            )}
            {showEndCard && (
              <EndCard
                nextItem={nextItem}
                countdown={countdown}
                autoAdvance={autoAdvance}
                onPlayNext={playNext}
                onCancel={() => setAutoAdvance(false)}
                onReplay={replay}
              />
            )}
          </Box>
          {error && (
            <Typography variant="body2" color="error" sx={{ px: 2, py: 1 }}>{t('watch.queueError')}</Typography>
          )}
        </Box>
        <QueueList
          queue={queue}
          currentId={contentId}
          hasMore={hasMore}
          loading={loading}
          loadingMore={loadingMore}
          onSelect={onSelect}
          onLoadMore={onLoadMore}
        />
      </Box>
    </Dialog>
  );
}
