import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link as RouterLink } from 'react-router-dom';
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Stack,
  Typography,
} from '@mui/material';
import coursesAdminApi from '../api/coursesAdminApi';
import { extractApiError } from '../bookClubs/clubTheme';
import { coursePublicPath } from './coursePublicPath';

const formatPrice = (amount) => {
  const value = Number(amount);
  if (!Number.isFinite(value)) return '';
  const rounded = Math.round(value * 100) / 100;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(2);
};

const CoursesDashboardAdmin = () => {
  const { t } = useTranslation('courses');
  const [courses, setCourses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const loadCourses = useCallback(async () => {
    try {
      setLoading(true);
      const data = await coursesAdminApi.listCourses();
      setCourses(Array.isArray(data) ? data : []);
      setError(null);
    } catch (err) {
      setError(extractApiError(err, t('manage.errors.load')));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    loadCourses();
  }, [loadCourses]);

  if (loading) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', py: 4 }}>
        <CircularProgress />
      </Box>
    );
  }

  return (
    <Box sx={{ mb: 6 }}>
      <Stack
        direction={{ xs: 'column', sm: 'row' }}
        justifyContent="space-between"
        alignItems={{ xs: 'stretch', sm: 'center' }}
        spacing={2}
        sx={{ mb: 2 }}
      >
        <Box>
          <Typography variant="h5" gutterBottom>
            {t('manage.list.title')}
          </Typography>
          <Typography variant="body2" color="text.secondary">
            {t('manage.list.intro')}
          </Typography>
        </Box>
        <Button variant="contained" component={RouterLink} to="/dashboard/cursos/nuevo">
          {t('manage.list.new')}
        </Button>
      </Stack>

      {error && (
        <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError(null)}>
          {error}
        </Alert>
      )}

      {courses.length === 0 ? (
        <Typography color="text.secondary">{t('manage.list.empty')}</Typography>
      ) : (
        <Stack spacing={1.5}>
          {courses.map((course) => {
            const publicPath = coursePublicPath(course);
            const price = formatPrice(course.price_usd);
            return (
              <Box
                key={course.id}
                sx={{
                  display: 'flex',
                  flexDirection: { xs: 'column', sm: 'row' },
                  gap: 1.5,
                  alignItems: { sm: 'center' },
                  justifyContent: 'space-between',
                  py: 1.5,
                  borderBottom: '1px solid',
                  borderColor: 'divider',
                }}
              >
                <Box sx={{ minWidth: 0 }}>
                  <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
                    <Typography variant="subtitle1" fontWeight={600}>
                      {course.title}
                    </Typography>
                    <Chip
                      size="small"
                      label={course.is_for_sale ? t('manage.list.forSale') : t('manage.list.notForSale')}
                      color={course.is_for_sale ? 'success' : 'default'}
                    />
                    {course.public_landing && (
                      <Chip size="small" variant="outlined" label={t('manage.list.publicPage')} />
                    )}
                  </Stack>
                  <Typography variant="body2" color="text.secondary">
                    /{course.code}
                    {course.knowledge_path_title
                      ? t('manage.list.withPath', { title: course.knowledge_path_title })
                      : t('manage.list.noPath')}
                    {course.topic_title
                      ? t('manage.list.withTopic', { title: course.topic_title })
                      : t('manage.list.noTopic')}
                    {price && Number(price) > 0
                      ? t('manage.list.price', { price })
                      : t('manage.list.free')}
                  </Typography>
                </Box>
                <Stack direction="row" spacing={1} flexShrink={0}>
                  <Button
                    size="small"
                    variant="contained"
                    component={RouterLink}
                    to={`/dashboard/cursos/${course.code}/general`}
                  >
                    {t('manage.list.edit')}
                  </Button>
                  {publicPath && (
                    <Button size="small" component={RouterLink} to={publicPath}>
                      {t('manage.list.view')}
                    </Button>
                  )}
                </Stack>
              </Box>
            );
          })}
        </Stack>
      )}
    </Box>
  );
};

export default CoursesDashboardAdmin;
