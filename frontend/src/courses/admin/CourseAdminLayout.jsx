import React, { useCallback, useEffect, useState } from 'react';
import { Link as RouterLink, NavLink, Outlet, useParams } from 'react-router-dom';
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Stack,
  Typography,
} from '@mui/material';
import { useTranslation } from 'react-i18next';
import coursesAdminApi from '../../api/coursesAdminApi';
import { extractApiError } from '../../bookClubs/clubTheme';
import { coursePublicPath } from '../coursePublicPath';

const SECTIONS = [
  { to: 'general', labelKey: 'manage.editor.general' },
  { to: 'conexiones', labelKey: 'manage.editor.connections' },
  { to: 'reuniones', labelKey: 'manage.editor.meetings' },
  { to: 'foro', labelKey: 'manage.editor.forum' },
];

const CourseAdminLayout = () => {
  const { t } = useTranslation('courses');
  const { code } = useParams();
  const [course, setCourse] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const reload = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setLoading(true);
    try {
      const data = await coursesAdminApi.getCourse(code);
      setCourse(data);
      setError(null);
      return data;
    } catch (err) {
      setError(extractApiError(err, t('manage.editor.loadError')));
      if (!silent) setCourse(null);
      return null;
    } finally {
      if (!silent) setLoading(false);
    }
  }, [code, t]);

  useEffect(() => {
    reload();
  }, [reload]);

  if (loading) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', py: 6 }}>
        <CircularProgress />
      </Box>
    );
  }

  if (error && !course) {
    return (
      <Box>
        <Button component={RouterLink} to="/dashboard/programas" sx={{ mb: 2 }}>
          {t('manage.editor.back')}
        </Button>
        <Alert severity="error">{error}</Alert>
      </Box>
    );
  }

  const publicPath = coursePublicPath(course);

  return (
    <Box>
      <Button component={RouterLink} to="/dashboard/programas" sx={{ mb: 2 }}>
        {t('manage.editor.back')}
      </Button>

      <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap sx={{ mb: 1 }}>
        <Typography variant="h4" component="h1">
          {course.title}
        </Typography>
        <Chip
          size="small"
          label={course.is_for_sale ? t('manage.list.forSale') : t('manage.list.notForSale')}
          color={course.is_for_sale ? 'success' : 'default'}
        />
      </Stack>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
        /{course.code} · {t('manage.editor.editBySection')}
      </Typography>

      <Stack
        direction="row"
        sx={{
          borderBottom: 1,
          borderColor: 'divider',
          mb: 3,
          overflowX: 'auto',
        }}
      >
        {SECTIONS.map((section) => (
          <Box
            key={section.to}
            component={NavLink}
            to={section.to}
            style={({ isActive }) => ({
              color: isActive ? 'inherit' : '#666',
              borderBottom: isActive ? '2px solid' : '2px solid transparent',
              fontWeight: isActive ? 700 : 500,
              textDecoration: 'none',
            })}
            sx={{ px: 1.5, py: 1, fontSize: '0.9rem', whiteSpace: 'nowrap', borderColor: 'primary.main' }}
          >
            {t(section.labelKey)}
          </Box>
        ))}
        {publicPath && (
          <Button
            size="small"
            component={RouterLink}
            to={publicPath}
            sx={{ ml: 'auto', alignSelf: 'center' }}
          >
            {t('manage.editor.viewPublic')}
          </Button>
        )}
      </Stack>

      <Outlet context={{ course, reload }} />
    </Box>
  );
};

export default CourseAdminLayout;
