import React, { useEffect, useState } from 'react';
import { Alert, Box, CircularProgress, Stack, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import courseAulaApi from '../../api/courseAulaApi';
import { useCourseAula } from './CourseAulaLayout';
import { CLUB_ACCENT, extractApiError } from '../../bookClubs/clubTheme';

const CourseAulaCommunity = () => {
  const { t } = useTranslation('courses');
  const { code } = useCourseAula();
  const [members, setMembers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    courseAulaApi.listMembers(code)
      .then((data) => {
        if (!cancelled) setMembers(Array.isArray(data) ? data : []);
      })
      .catch((err) => {
        if (!cancelled) setError(extractApiError(err, t('aula.membersError')));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [code, t]);

  return (
    <Stack spacing={3}>
      <Box>
        <Typography variant="h5" sx={{ fontWeight: 700, mb: 1 }}>{t('aula.communityTitle')}</Typography>
        <Typography sx={{ color: 'rgba(255,255,255,0.65)' }}>{t('aula.communityIntro')}</Typography>
      </Box>
      {error && <Alert severity="error">{error}</Alert>}
      {loading ? (
        <CircularProgress size={24} sx={{ color: CLUB_ACCENT }} />
      ) : members.length === 0 ? (
        <Typography sx={{ color: 'rgba(255,255,255,0.55)' }}>{t('aula.communityEmpty')}</Typography>
      ) : (
        <Stack spacing={1.5}>
          {members.map((member) => (
            <Box key={member.id} sx={{ py: 1.5, borderBottom: '1px solid rgba(255,255,255,0.08)' }}>
              <Typography sx={{ fontWeight: 700 }}>{member.username}</Typography>
              {member.description && (
                <Typography variant="body2" sx={{ color: 'rgba(255,255,255,0.65)', mt: 0.5 }}>
                  {member.description}
                </Typography>
              )}
            </Box>
          ))}
        </Stack>
      )}
    </Stack>
  );
};

export default CourseAulaCommunity;
