import React, { useCallback, useEffect, useState } from 'react';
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
import coursesAdminApi from '../../api/coursesAdminApi';
import { getUserCreatedEvents } from '../../api/eventsApi';
import { extractApiError, formatClubEventDate } from '../../bookClubs/clubTheme';

const CourseAdminMeetings = () => {
  const { t } = useTranslation('courses');
  const { code } = useParams();
  const { reload } = useOutletContext();
  const [linked, setLinked] = useState([]);
  const [myEvents, setMyEvents] = useState([]);
  const [eventId, setEventId] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [unlinkingId, setUnlinkingId] = useState(null);
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [courseEvents, mine] = await Promise.all([
        coursesAdminApi.listEvents(code),
        getUserCreatedEvents().catch(() => []),
      ]);
      setLinked(Array.isArray(courseEvents) ? courseEvents : []);
      const list = Array.isArray(mine) ? mine : mine?.results || [];
      setMyEvents(list);
      setError(null);
    } catch (err) {
      setError(extractApiError(err, t('manage.errors.loadMeetings')));
    } finally {
      setLoading(false);
    }
  }, [code, t]);

  useEffect(() => {
    load();
  }, [load]);

  const handleLink = async () => {
    if (!eventId) return;
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      await coursesAdminApi.linkEvent(code, Number(eventId));
      setEventId('');
      setSuccess(t('manage.meetings.linked'));
      await load();
      await reload?.({ silent: true });
    } catch (err) {
      setError(extractApiError(err, t('manage.errors.linkEvent')));
    } finally {
      setSaving(false);
    }
  };

  const handleUnlink = async (linkId) => {
    if (!window.confirm(t('manage.meetings.confirmUnlink'))) return;
    setUnlinkingId(linkId);
    setError(null);
    setSuccess(null);
    try {
      await coursesAdminApi.unlinkEvent(code, linkId);
      setSuccess(t('manage.meetings.unlinked'));
      await load();
      await reload?.({ silent: true });
    } catch (err) {
      setError(extractApiError(err, t('manage.errors.unlinkEvent')));
    } finally {
      setUnlinkingId(null);
    }
  };

  const linkedIds = new Set(linked.map((item) => item.event_id));
  const available = myEvents.filter((item) => !linkedIds.has(item.id));

  return (
    <Box>
      <Typography variant="h6" gutterBottom>
        {t('manage.meetings.title')}
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
        {t('manage.meetings.intro')}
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

      {loading ? (
        <CircularProgress size={24} />
      ) : (
        <>
          <Stack spacing={2} maxWidth={640} sx={{ mb: 4 }}>
            <FormControl fullWidth>
              <InputLabel id="course-event-label">{t('manage.meetings.eventLabel')}</InputLabel>
              <Select
                labelId="course-event-label"
                label={t('manage.meetings.eventLabel')}
                value={eventId}
                onChange={(event) => setEventId(event.target.value)}
              >
                <MenuItem value="">{t('manage.meetings.selectEvent')}</MenuItem>
                {available.map((event) => (
                  <MenuItem key={event.id} value={String(event.id)}>
                    {event.title}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
            <Stack direction="row" spacing={1}>
              <Button variant="contained" onClick={handleLink} disabled={saving || !eventId}>
                {t('manage.meetings.link')}
              </Button>
              <Button component={RouterLink} to="/events/create" variant="outlined">
                {t('manage.meetings.createEvent')}
              </Button>
            </Stack>
          </Stack>

          <Typography variant="subtitle1" sx={{ mb: 1, fontWeight: 600 }}>
            {t('manage.meetings.alreadyLinked')}
          </Typography>
          {!linked.length ? (
            <Typography color="text.secondary">{t('manage.meetings.none')}</Typography>
          ) : (
            <Stack spacing={1.5}>
              {linked.map((event) => (
                <Box
                  key={event.id}
                  sx={{
                    py: 1.5,
                    borderBottom: 1,
                    borderColor: 'divider',
                    display: 'flex',
                    gap: 2,
                    justifyContent: 'space-between',
                    alignItems: 'flex-start',
                    flexWrap: 'wrap',
                  }}
                >
                  <Box>
                    <Typography fontWeight={600}>{event.title}</Typography>
                    <Typography variant="body2" color="text.secondary">
                      {formatClubEventDate(event.date_start, event.date_start_has_time) || '—'}
                    </Typography>
                  </Box>
                  <Stack direction="row" spacing={1}>
                    <Button size="small" component={RouterLink} to={`/events/${event.event_id}`}>
                      {t('manage.meetings.openEvent')}
                    </Button>
                    <Button
                      size="small"
                      color="error"
                      disabled={unlinkingId === event.id}
                      onClick={() => handleUnlink(event.id)}
                    >
                      {unlinkingId === event.id
                        ? t('manage.meetings.unlinking')
                        : t('manage.meetings.unlink')}
                    </Button>
                  </Stack>
                </Box>
              ))}
            </Stack>
          )}
        </>
      )}
    </Box>
  );
};

export default CourseAdminMeetings;
