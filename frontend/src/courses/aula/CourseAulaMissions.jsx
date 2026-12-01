import React from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { Alert, Box, Button, LinearProgress, Stack, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { useCourseAula } from './CourseAulaLayout';
import CourseAulaOptionalMissions from './CourseAulaOptionalMissions';
import { CLUB_ACCENT, CLUB_ACCENT_HOVER } from '../../bookClubs/clubTheme';

const CourseAulaMissions = () => {
  const { t } = useTranslation('courses');
  const { code, hub } = useCourseAula();
  const progressPct = Math.round(hub.progress?.percentage || 0);
  const pathId = hub.quick_links?.knowledge_path_id;
  const next = hub.next_mission;
  const nodes = hub.progress?.nodes_progress || [];

  return (
    <Stack spacing={3}>
      <Box>
        <Typography variant="h5" sx={{ fontWeight: 700, mb: 1 }}>{t('aula.missionsTitle')}</Typography>
        <Typography sx={{ color: 'rgba(255,255,255,0.65)' }}>{t('aula.missionsIntro')}</Typography>
      </Box>
      <Box sx={{ p: 2.5, border: '1px solid rgba(255,255,255,0.1)', borderRadius: 1 }}>
        <Typography sx={{ color: 'rgba(255,255,255,0.85)', mb: 1 }}>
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
      {next ? (
        <Box sx={{ p: 2.5, border: `1px solid ${CLUB_ACCENT}`, borderRadius: 1, bgcolor: 'rgba(255,107,53,0.06)' }}>
          <Typography variant="overline" sx={{ color: CLUB_ACCENT, fontWeight: 700 }}>{t('aula.nextMission')}</Typography>
          <Typography variant="h6" sx={{ fontWeight: 700, mt: 0.5 }}>
            {t('aula.missionLine', { order: next.order, title: next.title })}
          </Typography>
          {next.locked ? (
            <Typography sx={{ color: 'rgba(255,255,255,0.6)', mt: 1 }}>{t('aula.overview.completePrevious')}</Typography>
          ) : (
            <Button
              variant="contained"
              component={RouterLink}
              to={`/knowledge_path/${next.path_id}/nodes/${next.node_id}?course=${encodeURIComponent(code)}`}
              sx={{ mt: 2, bgcolor: CLUB_ACCENT, '&:hover': { bgcolor: CLUB_ACCENT_HOVER } }}
            >
              {t('aula.missionsOpen')}
            </Button>
          )}
        </Box>
      ) : hub.progress?.is_completed ? (
        <Alert severity="success">{t('aula.missionsDone')}</Alert>
      ) : (
        <Typography sx={{ color: 'rgba(255,255,255,0.65)' }}>{t('aula.missionsEmpty')}</Typography>
      )}
      {nodes.length > 0 && (
        <Stack spacing={1}>
          {nodes.map((node) => (
            <Box
              key={node.node_id}
              sx={{ py: 1.25, borderBottom: '1px solid rgba(255,255,255,0.08)', display: 'flex', justifyContent: 'space-between', gap: 2 }}
            >
              <Typography sx={{ color: node.is_completed ? 'rgba(255,255,255,0.55)' : '#fff' }}>
                {t('aula.missionLine', { order: node.order, title: node.title })}
              </Typography>
              <Typography variant="body2" sx={{ color: CLUB_ACCENT, flexShrink: 0 }}>
                {node.is_completed ? t('aula.missionDone') : node.is_available ? t('aula.missionOpen') : t('aula.missionLocked')}
              </Typography>
            </Box>
          ))}
        </Stack>
      )}
      {pathId && (
        <Button
          variant="outlined"
          component={RouterLink}
          to={`/knowledge_path/${pathId}?course=${encodeURIComponent(code)}`}
          sx={{ alignSelf: 'flex-start', borderColor: CLUB_ACCENT, color: CLUB_ACCENT }}
        >
          {t('aula.viewPath')}
        </Button>
      )}
      <CourseAulaOptionalMissions
        pathId={pathId}
        course={code}
        items={hub.optional_missions || []}
      />
    </Stack>
  );
};

export default CourseAulaMissions;
