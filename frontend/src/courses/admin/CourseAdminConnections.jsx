import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link as RouterLink, useOutletContext, useParams } from 'react-router-dom';
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  FormControl,
  InputLabel,
  MenuItem,
  Select,
  Stack,
  Typography,
} from '@mui/material';
import contentApi from '../../api/contentApi';
import coursesAdminApi from '../../api/coursesAdminApi';
import { extractApiError } from '../../bookClubs/clubTheme';

const MEDIA_TYPES = [
  { key: 'VIDEO' },
  { key: 'IMAGE' },
  { key: 'AUDIO' },
  { key: 'TEXT' },
];

const CourseAdminConnections = () => {
  const { t } = useTranslation('courses');
  const { code } = useParams();
  const { course, reload } = useOutletContext();
  const [paths, setPaths] = useState([]);
  const [topics, setTopics] = useState([]);
  const [knowledgePath, setKnowledgePath] = useState(
    course?.knowledge_path ? String(course.knowledge_path) : ''
  );
  const [topic, setTopic] = useState(course?.topic != null ? String(course.topic) : '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(null);
  const [topicPreview, setTopicPreview] = useState(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [timelineEntries, setTimelineEntries] = useState(null);

  useEffect(() => {
    setKnowledgePath(course?.knowledge_path ? String(course.knowledge_path) : '');
    setTopic(course?.topic != null ? String(course.topic) : '');
  }, [course]);

  useEffect(() => {
    (async () => {
      try {
        const options = await coursesAdminApi.listLinkOptions();
        setPaths(options.paths);
        setTopics(options.topics);
      } catch (err) {
        setError(extractApiError(err, t('manage.errors.loadOptions')));
      }
    })();
  }, [t]);

  useEffect(() => {
    if (!topic) {
      setTopicPreview(null);
      setTimelineEntries(null);
      return undefined;
    }
    let cancelled = false;
    setPreviewLoading(true);
    (async () => {
      try {
        const [basic, timeline, ...countResponses] = await Promise.all([
          contentApi.getTopicBasicDetails(topic),
          contentApi.getTopicTimeline(topic).catch(() => ({ entries: [] })),
          ...MEDIA_TYPES.map((item) =>
            contentApi
              .getTopicContentByType(topic, item.key, { page: 1, page_size: 1 })
              .catch(() => ({ count: 0 }))
          ),
        ]);
        if (cancelled) return;
        const counts = {};
        MEDIA_TYPES.forEach((item, index) => {
          const data = countResponses[index];
          counts[item.key] = data?.count ?? (data?.contents || []).length ?? 0;
        });
        setTopicPreview({ ...basic, counts });
        setTimelineEntries(Array.isArray(timeline?.entries) ? timeline.entries.length : 0);
      } catch {
        if (!cancelled) {
          setTopicPreview(null);
          setTimelineEntries(null);
        }
      } finally {
        if (!cancelled) setPreviewLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [topic]);

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      await coursesAdminApi.updateCourse(code, {
        knowledge_path: knowledgePath === '' ? null : Number(knowledgePath),
        topic: topic === '' ? null : Number(topic),
      });
      setSuccess(t('manage.connections.saved'));
      await reload?.({ silent: true });
    } catch (err) {
      setError(extractApiError(err, t('manage.errors.save')));
    } finally {
      setSaving(false);
    }
  };

  const selectedTopicInList = topics.some((item) => String(item.id) === String(topic));
  const selectedPathInList = paths.some((item) => String(item.id) === String(knowledgePath));

  return (
    <Box>
      <Typography variant="h6" gutterBottom>
        {t('manage.connections.title')}
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 3, maxWidth: 720 }}>
        {t('manage.connections.intro')}
      </Typography>

      {error && (
        <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError(null)}>
          {error}
        </Alert>
      )}
      {success && (
        <Alert severity="success" sx={{ mb: 2 }} onClose={() => setSuccess(null)}>
          {success}
        </Alert>
      )}

      <Stack spacing={3} maxWidth={720}>
        <Box>
          <Typography variant="subtitle1" fontWeight={700} sx={{ mb: 1 }}>
            {t('manage.connections.missions')}
          </Typography>
          <FormControl fullWidth>
            <InputLabel id="course-path-label">{t('manage.connections.pathLabel')}</InputLabel>
            <Select
              labelId="course-path-label"
              label={t('manage.connections.pathLabel')}
              value={knowledgePath}
              onChange={(event) => setKnowledgePath(event.target.value)}
            >
              <MenuItem value="">{t('manage.connections.noPath')}</MenuItem>
              {paths.map((path) => (
                <MenuItem key={path.id} value={String(path.id)}>
                  {path.title} (#{path.id})
                </MenuItem>
              ))}
              {knowledgePath && !selectedPathInList && (
                <MenuItem value={String(knowledgePath)}>
                  {course?.knowledge_path_title
                    || t('manage.connections.pathFallback', { id: knowledgePath })}
                </MenuItem>
              )}
            </Select>
          </FormControl>
          {knowledgePath && (
            <Button
              component={RouterLink}
              to={`/knowledge_path/${knowledgePath}/edit`}
              variant="outlined"
              sx={{ mt: 1.5 }}
            >
              {t('manage.connections.editPath')}
            </Button>
          )}
        </Box>

        <Box>
          <Typography variant="subtitle1" fontWeight={700} sx={{ mb: 0.5 }}>
            {t('manage.connections.investigation')}
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
            {t('manage.connections.topicHelp')}
          </Typography>
          <FormControl fullWidth>
            <InputLabel id="course-topic-label">{t('manage.connections.topicLabel')}</InputLabel>
            <Select
              labelId="course-topic-label"
              label={t('manage.connections.topicLabel')}
              value={topic}
              onChange={(event) => setTopic(event.target.value)}
            >
              <MenuItem value="">{t('manage.connections.noTopic')}</MenuItem>
              {topics.map((item) => (
                <MenuItem key={item.id} value={String(item.id)}>
                  {item.title} (#{item.id})
                </MenuItem>
              ))}
              {topic && !selectedTopicInList && (
                <MenuItem value={String(topic)}>
                  {topicPreview?.title || t('manage.connections.topicFallback', { id: topic })}
                </MenuItem>
              )}
            </Select>
          </FormControl>

          {topic && (
            <Box
              sx={{
                mt: 2,
                p: 2,
                border: 1,
                borderColor: 'divider',
                borderRadius: 1,
                bgcolor: 'action.hover',
              }}
            >
              {previewLoading ? (
                <Stack direction="row" spacing={1} alignItems="center">
                  <CircularProgress size={18} />
                  <Typography variant="body2">{t('manage.connections.loadingPreview')}</Typography>
                </Stack>
              ) : topicPreview ? (
                <>
                  <Typography fontWeight={700}>{topicPreview.title}</Typography>
                  {topicPreview.description && (
                    <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
                      {topicPreview.description.length > 180
                        ? `${topicPreview.description.slice(0, 180)}…`
                        : topicPreview.description}
                    </Typography>
                  )}
                  <Stack direction="row" spacing={2} sx={{ mt: 1.5 }} flexWrap="wrap" useFlexGap>
                    {MEDIA_TYPES.map((item) => (
                      <Typography key={item.key} variant="body2">
                        <strong>{topicPreview.counts?.[item.key] ?? 0}</strong>{' '}
                        {t(`manage.media.${item.key}`)}
                      </Typography>
                    ))}
                    <Typography variant="body2">
                      <strong>{timelineEntries ?? 0}</strong> {t('manage.connections.timelineEntries')}
                    </Typography>
                  </Stack>
                  <Stack direction="row" spacing={1} sx={{ mt: 2 }} flexWrap="wrap" useFlexGap>
                    <Button
                      size="small"
                      variant="outlined"
                      component="a"
                      href={`/content/topics/${topic}?tab=timeline`}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {t('manage.connections.openTopic')}
                    </Button>
                    <Button
                      size="small"
                      variant="outlined"
                      component="a"
                      href={`/content/topics/${topic}/edit?tab=timeline`}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {t('manage.connections.editTimeline')}
                    </Button>
                    <Button
                      size="small"
                      variant="outlined"
                      component="a"
                      href={`/content/topics/${topic}/edit?tab=content`}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {t('manage.connections.manageContent')}
                    </Button>
                  </Stack>
                </>
              ) : (
                <Typography variant="body2" color="text.secondary">
                  {t('manage.connections.previewError', { id: topic })}
                </Typography>
              )}
            </Box>
          )}

          <Button component={RouterLink} to="/content/topics" variant="text" sx={{ mt: 1, px: 0 }}>
            {t('manage.connections.topicList')}
          </Button>
        </Box>

        <Button variant="contained" onClick={handleSave} disabled={saving} sx={{ alignSelf: 'flex-start' }}>
          {saving ? t('manage.connections.saving') : t('manage.connections.save')}
        </Button>
      </Stack>
    </Box>
  );
};

export default CourseAdminConnections;
