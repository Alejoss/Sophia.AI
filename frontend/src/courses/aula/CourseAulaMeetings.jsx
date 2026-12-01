import React from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { Box, Button, Stack, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { useCourseAula } from './CourseAulaLayout';
import { CLUB_ACCENT, formatClubEventDate } from '../../bookClubs/clubTheme';
import { resolveMediaUrl } from '../../utils/fileUtils';

const CourseAulaMeetings = () => {
  const { t } = useTranslation('courses');
  const { hub } = useCourseAula();
  const events = hub.events || [];

  return (
    <Box>
      <Typography variant="h5" sx={{ fontWeight: 700, mb: 1 }}>{t('aula.meetingsTitle')}</Typography>
      <Typography sx={{ color: 'rgba(255,255,255,0.65)', mb: 3 }}>{t('aula.meetingsIntro')}</Typography>
      {!events.length ? (
        <Typography sx={{ color: 'rgba(255,255,255,0.55)' }}>{t('aula.meetingsEmpty')}</Typography>
      ) : (
        <Stack spacing={2}>
          {events.map((event) => {
            const imageUrl = resolveMediaUrl(event.image);
            return (
              <Box
                key={event.id}
                sx={{
                  p: 2.5,
                  borderRadius: 1,
                  border: '1px solid rgba(255,255,255,0.1)',
                  display: 'flex',
                  gap: 2,
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                }}
              >
                <Box sx={{ display: 'flex', gap: 2, minWidth: 0 }}>
                  {imageUrl && (
                    <Box
                      component="img"
                      src={imageUrl}
                      alt=""
                      sx={{ width: 140, height: 80, objectFit: 'cover', borderRadius: 1, flexShrink: 0, bgcolor: 'rgba(255,255,255,0.06)' }}
                    />
                  )}
                  <Box>
                    <Typography sx={{ fontWeight: 700 }}>{event.title}</Typography>
                    <Typography variant="body2" sx={{ color: 'rgba(255,255,255,0.6)', mt: 0.5 }}>
                      {formatClubEventDate(event.date_start, event.date_start_has_time) || t('aula.datePending')}
                    </Typography>
                  </Box>
                </Box>
                <Button component={RouterLink} to={`/events/${event.event_id}`} sx={{ color: CLUB_ACCENT }}>
                  {t('aula.openEvent')}
                </Button>
              </Box>
            );
          })}
        </Stack>
      )}
    </Box>
  );
};

export default CourseAulaMeetings;
