import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link as RouterLink, useSearchParams } from 'react-router-dom';
import { Box, Stack, Typography } from '@mui/material';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import { getCourse } from '../api/paymentsApi';
import { CLUB_ACCENT, CLUB_BG } from '../bookClubs/clubTheme';

/**
 * "Back to the classroom" banner for knowledge-path pages opened from a course
 * (?course=<code> in the URL).
 */
const CourseReturnLink = ({ sx }) => {
  const { t } = useTranslation('courses');
  const [searchParams] = useSearchParams();
  const code = searchParams.get('course');
  const [course, setCourse] = useState(null);

  useEffect(() => {
    if (!code) {
      setCourse(null);
      return undefined;
    }
    let cancelled = false;
    getCourse(code)
      .then((data) => {
        if (!cancelled && data?.code) setCourse(data);
      })
      .catch(() => {
        // Unknown course: don't render the banner.
      });
    return () => {
      cancelled = true;
    };
  }, [code]);

  if (!course) return null;

  return (
    <Box
      component={RouterLink}
      to={course.aula_path || `/cursos/${code}/aula`}
      sx={{
        display: 'block',
        textDecoration: 'none',
        bgcolor: CLUB_BG,
        border: `1px solid ${CLUB_ACCENT}`,
        borderRadius: 2,
        px: { xs: 2, sm: 3 },
        py: 1.75,
        transition: 'background-color 160ms ease, transform 160ms ease',
        '&:hover': {
          bgcolor: '#1a1310',
          transform: 'translateY(-1px)',
        },
        ...sx,
      }}
    >
      <Stack direction="row" spacing={1.5} alignItems="center">
        <ArrowBackIcon sx={{ color: CLUB_ACCENT }} />
        <Box>
          <Typography
            variant="overline"
            sx={{ color: CLUB_ACCENT, fontWeight: 700, lineHeight: 1.4, display: 'block' }}
          >
            {t('aula.brand')}
          </Typography>
          <Typography sx={{ color: '#fff', fontWeight: 700 }}>
            {t('aula.backToCourse', { title: course.title })}
          </Typography>
        </Box>
      </Stack>
    </Box>
  );
};

export default CourseReturnLink;
