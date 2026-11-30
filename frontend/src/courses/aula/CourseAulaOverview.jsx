import React, { useMemo } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { Box, Button, LinearProgress, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { useCourseAula } from './CourseAulaLayout';
import { CLUB_ACCENT, CLUB_ACCENT_HOVER, formatClubEventDate } from '../../bookClubs/clubTheme';
import { daysUntil, resolveExperiencePhase, resolveWeekLabel } from '../../bookClubs/clubExperience';

const CourseAulaOverview = () => {
  const { t } = useTranslation('courses');
  const { code, hub, course } = useCourseAula();
  const rawPhase = useMemo(
    () => resolveExperiencePhase({
      club: course,
      progress: hub.progress,
      nextMission: hub.next_mission,
    }),
    [course, hub.progress, hub.next_mission],
  );
  const phase = !hub.has_started && !hub.is_staff ? 'pre' : rawPhase;
  const week = resolveWeekLabel({ club: course, progress: hub.progress });
  const nextMission = hub.next_mission;
  const progressPct = Math.round(hub.progress?.percentage || 0);
  const daysToStart = daysUntil(course.starts_at);
  const missionHref = nextMission
    ? `/knowledge_path/${nextMission.path_id}/nodes/${nextMission.node_id}?course=${encodeURIComponent(code)}`
    : 'misiones';

  let eyebrow = t('aula.overview.week', { week: week.weekNum });
  let title = nextMission?.title || course.title;
  let body = nextMission?.description?.trim() || t('aula.overview.followMission');
  let cta = nextMission && !nextMission.locked
    ? { label: t('aula.overview.openMission', { order: nextMission.order }), to: missionHref }
    : { label: t('aula.overview.viewMissions'), to: 'misiones' };

  if (phase === 'pre') {
    eyebrow = daysToStart != null && daysToStart > 0
      ? t('aula.overview.startsIn', { count: daysToStart })
      : t('aula.overview.preparing');
    title = t('aula.overview.journeyTitle');
    body = t('aula.overview.prepareSoon');
    cta = { label: t('aula.overview.viewMissions'), to: 'misiones' };
  } else if (phase === 'finished') {
    eyebrow = t('aula.overview.cycleDone');
    title = t('aula.overview.finishedTitle');
    body = t('aula.overview.finishedBody');
    cta = { label: t('aula.overview.viewResearch'), to: 'investigacion' };
  } else if (nextMission?.locked) {
    eyebrow = t('aula.overview.nextMission');
    title = nextMission.title;
    body = t('aula.overview.completePrevious');
    cta = { label: t('aula.overview.viewMissions'), to: 'misiones' };
  } else if (!nextMission && hub.next_event) {
    eyebrow = t('aula.overview.nextMeeting');
    title = hub.next_event.title;
    body = formatClubEventDate(hub.next_event.date_start, hub.next_event.date_start_has_time) || '';
    cta = { label: t('aula.overview.viewMeetings'), to: 'reuniones' };
  }

  return (
    <Box>
      <Typography variant="overline" sx={{ color: CLUB_ACCENT, fontWeight: 700, letterSpacing: 1.4 }}>
        {eyebrow}
      </Typography>
      <Typography variant="h4" sx={{ fontWeight: 700, mt: 1, mb: 1.5 }}>
        {title}
      </Typography>
      {body && (
        <Typography sx={{ color: 'rgba(255,255,255,0.72)', maxWidth: 640, whiteSpace: 'pre-wrap' }}>
          {body}
        </Typography>
      )}
      {phase === 'active' && nextMission && !nextMission.locked && (
        <Box sx={{ mt: 3, maxWidth: 480 }}>
          <Typography sx={{ color: 'rgba(255,255,255,0.7)', mb: 1 }}>
            {t('aula.overview.progress', {
              completed: hub.progress?.completed_nodes || 0,
              total: hub.progress?.total_nodes || 0,
              percent: progressPct,
            })}
          </Typography>
          <LinearProgress
            variant="determinate"
            value={progressPct}
            sx={{
              height: 10,
              borderRadius: 1,
              bgcolor: 'rgba(255,255,255,0.08)',
              '& .MuiLinearProgress-bar': { bgcolor: CLUB_ACCENT },
            }}
          />
        </Box>
      )}
      <Button
        variant="contained"
        component={RouterLink}
        to={cta.to}
        sx={{ mt: 3, fontWeight: 700, bgcolor: CLUB_ACCENT, '&:hover': { bgcolor: CLUB_ACCENT_HOVER } }}
      >
        {cta.label}
      </Button>
    </Box>
  );
};

export default CourseAulaOverview;
