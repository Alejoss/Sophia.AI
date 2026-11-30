import React, { useEffect, useState } from 'react';
import { Alert, Box, Button, CircularProgress, Stack, Typography } from '@mui/material';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { useTranslation } from 'react-i18next';
import contentApi from '../../api/contentApi';
import TopicTimeline from '../../topics/timeline/TopicTimeline';
import { useCourseAula } from './CourseAulaLayout';
import { CLUB_ACCENT, CLUB_ACCENT_HOVER, CLUB_BG } from '../../bookClubs/clubTheme';

const timelineTheme = createTheme({
  palette: {
    mode: 'dark',
    primary: { main: CLUB_ACCENT },
    background: { default: CLUB_BG, paper: '#161616' },
    divider: 'rgba(255,255,255,0.12)',
  },
});

const MEDIA_TYPES = ['VIDEO', 'IMAGE', 'AUDIO', 'TEXT'];
const emptyCounts = { VIDEO: 0, IMAGE: 0, AUDIO: 0, TEXT: 0 };

const CourseAulaInvestigation = () => {
  const { t } = useTranslation('courses');
  const { hub, course } = useCourseAula();
  const topicId = hub?.quick_links?.topic_id ?? course?.topic ?? null;
  const [topic, setTopic] = useState(null);
  const [counts, setCounts] = useState(emptyCounts);
  const [loading, setLoading] = useState(Boolean(topicId));
  const [error, setError] = useState('');

  useEffect(() => {
    if (!topicId) {
      setTopic(null);
      setCounts(emptyCounts);
      setLoading(false);
      return undefined;
    }
    let cancelled = false;
    setLoading(true);
    (async () => {
      try {
        const [basic, ...countResponses] = await Promise.all([
          contentApi.getTopicBasicDetails(topicId),
          ...MEDIA_TYPES.map((key) =>
            contentApi.getTopicContentByType(topicId, key, { page: 1, page_size: 1 }).catch(() => ({ count: 0 }))
          ),
        ]);
        if (cancelled) return;
        const nextCounts = {};
        MEDIA_TYPES.forEach((key, index) => {
          const data = countResponses[index];
          nextCounts[key] = data?.count ?? (data?.contents || []).length ?? 0;
        });
        setTopic(basic);
        setCounts(nextCounts);
        setError('');
      } catch (err) {
        if (!cancelled) setError(err?.response?.data?.detail || t('aula.topicError'));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [topicId, t]);

  if (!topicId) {
    return <Typography sx={{ color: 'rgba(255,255,255,0.65)' }}>{t('aula.noTopic')}</Typography>;
  }

  return (
    <Stack spacing={3}>
      <Box>
        <Typography variant="h5" sx={{ fontWeight: 700, mb: 1 }}>{t('aula.investigationTitle')}</Typography>
        <Typography sx={{ color: 'rgba(255,255,255,0.65)' }}>{t('aula.investigationIntro')}</Typography>
      </Box>
      {error && <Alert severity="error">{error}</Alert>}
      {loading ? (
        <CircularProgress size={24} sx={{ color: CLUB_ACCENT }} />
      ) : topic && (
        <>
          <Typography variant="h6" sx={{ fontWeight: 700 }}>{topic.title}</Typography>
          {topic.description && (
            <Typography sx={{ color: 'rgba(255,255,255,0.7)' }}>{topic.description}</Typography>
          )}
          <Stack direction="row" spacing={2} flexWrap="wrap" useFlexGap>
            {MEDIA_TYPES.map((key) => (
              <Typography key={key} variant="body2">
                <strong>{counts[key] ?? 0}</strong> {t(`manage.media.${key}`)}
              </Typography>
            ))}
          </Stack>
          <Button
            variant="outlined"
            component="a"
            href={`/content/topics/${topicId}?tab=timeline`}
            target="_blank"
            rel="noopener noreferrer"
            sx={{ alignSelf: 'flex-start', borderColor: CLUB_ACCENT, color: CLUB_ACCENT, '&:hover': { borderColor: CLUB_ACCENT_HOVER, color: CLUB_ACCENT_HOVER } }}
          >
            {t('aula.openTopic')}
          </Button>
          <ThemeProvider theme={timelineTheme}>
            <TopicTimeline topicId={topicId} canEdit={false} canSuggest={false} />
          </ThemeProvider>
        </>
      )}
    </Stack>
  );
};

export default CourseAulaInvestigation;
