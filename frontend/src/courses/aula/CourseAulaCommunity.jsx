import React, { useContext, useEffect, useState } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { Alert, Box, Button, CircularProgress, Stack, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import courseAulaApi from '../../api/courseAulaApi';
import { AuthContext } from '../../context/AuthContext';
import { useCourseAula } from './CourseAulaLayout';
import { CLUB_ACCENT, CLUB_ACCENT_HOVER, extractApiError } from '../../bookClubs/clubTheme';

const CourseAulaCommunity = () => {
  const { t } = useTranslation('courses');
  const { code } = useCourseAula();
  const { authState } = useContext(AuthContext);
  const currentUserId = authState.user?.id;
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
      <Typography variant="h5" sx={{ fontWeight: 700 }}>{t('aula.communityTitle')}</Typography>
      {error && <Alert severity="error">{error}</Alert>}
      {loading ? (
        <CircularProgress size={24} sx={{ color: CLUB_ACCENT }} />
      ) : members.length === 0 ? (
        <Typography sx={{ color: 'rgba(255,255,255,0.55)' }}>{t('aula.communityEmpty')}</Typography>
      ) : (
        <Stack spacing={1.5}>
          {members.map((member) => {
            const isSelf = currentUserId != null && Number(member.id) === Number(currentUserId);
            return (
              <Box key={member.id} sx={{ py: 1.5, borderBottom: '1px solid rgba(255,255,255,0.08)' }}>
                <Stack direction="row" spacing={2} alignItems="center" justifyContent="space-between">
                  <Typography sx={{ fontWeight: 700 }}>{member.username}</Typography>
                  {!isSelf && (
                    <Button
                      component={RouterLink}
                      to={`/messages/thread/${member.id}`}
                      size="small"
                      variant="outlined"
                      sx={{
                        flexShrink: 0,
                        borderColor: CLUB_ACCENT,
                        color: CLUB_ACCENT,
                        '&:hover': { borderColor: CLUB_ACCENT_HOVER, color: CLUB_ACCENT_HOVER },
                      }}
                    >
                      {t('aula.message')}
                    </Button>
                  )}
                </Stack>
                {member.description && (
                  <Typography variant="body2" sx={{ color: 'rgba(255,255,255,0.65)', mt: 0.5 }}>
                    {member.description}
                  </Typography>
                )}
              </Box>
            );
          })}
        </Stack>
      )}
    </Stack>
  );
};

export default CourseAulaCommunity;
