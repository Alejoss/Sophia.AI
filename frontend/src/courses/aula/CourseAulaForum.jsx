import React from 'react';
import { Box, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';

const CourseAulaForum = () => {
  const { t } = useTranslation('courses');
  return (
    <Box>
      <Typography variant="h5" sx={{ fontWeight: 700, mb: 1 }}>{t('aula.forumTitle')}</Typography>
      <Typography sx={{ color: 'rgba(255,255,255,0.65)', mb: 3 }}>{t('aula.forumIntro')}</Typography>
      <Typography sx={{ color: 'rgba(255,255,255,0.55)' }}>{t('aula.forumEmpty')}</Typography>
    </Box>
  );
};

export default CourseAulaForum;
