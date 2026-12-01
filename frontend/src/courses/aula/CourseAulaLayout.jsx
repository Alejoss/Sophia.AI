import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { Link as RouterLink, NavLink, Outlet, useParams } from 'react-router-dom';
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Container,
  Stack,
  Typography,
} from '@mui/material';
import { ThemeProvider as MuiThemeProvider, createTheme } from '@mui/material/styles';
import { useTranslation } from 'react-i18next';
import { AuthContext } from '../../context/AuthContext';
import courseAulaApi from '../../api/courseAulaApi';
import createThemeConfig from '../../theme/theme';
import { resolveMediaUrl } from '../../utils/fileUtils';
import {
  CLUB_ACCENT,
  CLUB_BG,
  extractApiError,
  formatClubDateRange,
} from '../../bookClubs/clubTheme';
import {
  clubDescriptionNeedsExpand,
  resolveWeekLabel,
  shortTagline,
} from '../../bookClubs/clubExperience';

export const CourseAulaContext = createContext(null);

export const useCourseAula = () => {
  const ctx = useContext(CourseAulaContext);
  if (!ctx) throw new Error('useCourseAula must be used within CourseAulaLayout');
  return ctx;
};

const NAV_ITEMS = [
  { to: '.', end: true, labelKey: 'aula.home' },
  { to: 'misiones', labelKey: 'aula.missions' },
  { to: 'foro', labelKey: 'aula.forum' },
  { to: 'comunidad', labelKey: 'aula.community' },
  { to: 'investigacion', labelKey: 'aula.investigation' },
  { to: 'reuniones', labelKey: 'aula.meetings' },
];

const WeekDots = ({ total, completed }) => {
  const count = Math.min(Math.max(total || 0, 0), 16);
  if (!count) return null;
  return (
    <Stack direction="row" spacing={0.75} sx={{ mt: 1.5 }} flexWrap="wrap" useFlexGap>
      {Array.from({ length: count }).map((_, index) => {
        const done = index < completed;
        const current = index === completed && completed < count;
        return (
          <Box
            key={index}
            sx={{
              width: 10,
              height: 10,
              borderRadius: '50%',
              bgcolor: done ? CLUB_ACCENT : current ? 'transparent' : 'rgba(255,255,255,0.2)',
              border: current ? `2px solid ${CLUB_ACCENT}` : 'none',
            }}
          />
        );
      })}
    </Stack>
  );
};

const aulaDarkTheme = createTheme(createThemeConfig('dark'));

const SiteHomeLink = () => {
  const { t } = useTranslation('courses');
  return (
    <Box sx={{ px: { xs: 2, sm: 3 }, pt: 2, pb: 1.5 }}>
      <Typography
        component={RouterLink}
        to="/"
        variant="body2"
        sx={{
          display: 'inline-block',
          color: 'rgba(255,255,255,0.72)',
          textDecoration: 'none',
          fontWeight: 600,
          '&:hover': { color: CLUB_ACCENT },
        }}
      >
        {t('aula.backToSite')}
      </Typography>
    </Box>
  );
};

const CourseAulaLayoutInner = () => {
  const { t } = useTranslation('courses');
  const { code } = useParams();
  const { authState, authInitialized } = useContext(AuthContext);
  const [hub, setHub] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [errorCode, setErrorCode] = useState('');
  const [descriptionExpanded, setDescriptionExpanded] = useState(false);
  const [coverBroken, setCoverBroken] = useState(false);

  const loadHub = useCallback(async () => {
    setLoading(true);
    setError('');
    setErrorCode('');
    try {
      const data = await courseAulaApi.getAula(code);
      setHub(data);
    } catch (err) {
      const status = err?.response?.status;
      const codeName = err?.response?.data?.code || '';
      setHub(null);
      setErrorCode(status === 401 ? 'auth_required' : codeName);
      setError(extractApiError(err, t('aula.loadError')));
    } finally {
      setLoading(false);
    }
  }, [code, t]);

  useEffect(() => {
    if (!authInitialized) return undefined;
    if (!authState.isAuthenticated) {
      setLoading(false);
      setHub(null);
      setErrorCode('auth_required');
      setError(t('aula.loginToEnter'));
      return undefined;
    }
    loadHub();
    return undefined;
  }, [authInitialized, authState.isAuthenticated, loadHub, t]);

  useEffect(() => {
    setDescriptionExpanded(false);
    setCoverBroken(false);
  }, [code, hub?.course?.cover_image]);

  const ctx = useMemo(
    () => ({
      code,
      hub,
      course: hub?.course,
      canParticipate: Boolean(hub?.can_participate),
      reload: loadHub,
    }),
    [code, hub, loadHub],
  );

  if (!authInitialized || loading) {
    return (
      <Box sx={{ bgcolor: CLUB_BG, minHeight: '100vh', display: 'flex', justifyContent: 'center', py: 10 }}>
        <CircularProgress sx={{ color: CLUB_ACCENT }} />
      </Box>
    );
  }

  if (!hub) {
    const landing = `/cursos/${code}`;
    const loginNext = encodeURIComponent(`/cursos/${code}/aula`);
    return (
      <Box sx={{ bgcolor: CLUB_BG, minHeight: '100vh', color: '#fff', py: 4 }}>
        <SiteHomeLink />
        <Container maxWidth="sm">
          <Typography component="div" variant="overline" sx={{ display: 'block', color: CLUB_ACCENT, letterSpacing: 2, fontWeight: 700 }}>
            {t('aula.brand')}
          </Typography>
          <Typography variant="h4" sx={{ fontWeight: 700, mt: 1, mb: 2 }}>
            {t('aula.enterTitle')}
          </Typography>
          {error && <Alert severity="info" sx={{ mb: 2 }}>{error}</Alert>}
          <Stack direction="row" spacing={1}>
            {errorCode === 'auth_required' ? (
              <Button
                variant="contained"
                component={RouterLink}
                to={`/profiles/login?next=${loginNext}`}
                sx={{ bgcolor: CLUB_ACCENT }}
              >
                {t('aula.login')}
              </Button>
            ) : (
              <Button variant="contained" component={RouterLink} to={`${landing}/checkout`} sx={{ bgcolor: CLUB_ACCENT }}>
                {t('aula.enroll')}
              </Button>
            )}
            <Button component={RouterLink} to={landing} sx={{ color: CLUB_ACCENT }}>
              {t('aula.backToLanding')}
            </Button>
          </Stack>
        </Container>
      </Box>
    );
  }

  const course = hub.course;
  const week = resolveWeekLabel({ club: course, progress: hub.progress });
  const fullDescription = (course.description || '').trim();
  const descriptionNeedsExpand = clubDescriptionNeedsExpand(fullDescription);
  const descriptionText = descriptionExpanded || !descriptionNeedsExpand
    ? fullDescription || shortTagline('', t('aula.taglineFallback'))
    : shortTagline(fullDescription, t('aula.taglineFallback'));
  const coverUrl = resolveMediaUrl(course.cover_image);
  const showCover = Boolean(coverUrl) && !coverBroken;
  const cycleDates = formatClubDateRange(course.starts_at, course.ends_at);

  return (
    <CourseAulaContext.Provider value={ctx}>
      <Box sx={{ bgcolor: CLUB_BG, minHeight: '100vh', color: '#fff' }}>
        <SiteHomeLink />
        <Box
          sx={{
            borderBottom: '1px solid rgba(255,255,255,0.08)',
            background: 'radial-gradient(ellipse at 20% 0%, rgba(255,107,53,0.18), transparent 55%), #0d0d0d',
          }}
        >
          <Container maxWidth="md" sx={{ pt: { xs: 1.5, md: 2 }, pb: 0 }}>
            <Typography component="div" variant="overline" sx={{ display: 'block', color: CLUB_ACCENT, letterSpacing: 2, fontWeight: 700 }}>
              {t('aula.brand')}
            </Typography>
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2.5} sx={{ mt: 1.5, mb: 2 }}>
              <Box
                sx={{
                  width: { xs: 112, sm: 128 },
                  flexShrink: 0,
                  aspectRatio: '2 / 3',
                  borderRadius: 1,
                  overflow: 'hidden',
                  bgcolor: 'rgba(255,255,255,0.06)',
                  border: '1px solid rgba(255,255,255,0.12)',
                }}
              >
                {showCover ? (
                  <Box
                    component="img"
                    src={coverUrl}
                    alt={course.title}
                    onError={() => setCoverBroken(true)}
                    sx={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                  />
                ) : (
                  <Box
                    sx={{
                      height: '100%',
                      display: 'flex',
                      alignItems: 'flex-end',
                      p: 1.5,
                      background: 'linear-gradient(160deg, rgba(255,107,53,0.35), rgba(20,20,20,0.9))',
                    }}
                  >
                    <Typography variant="caption" sx={{ fontWeight: 700, lineHeight: 1.3 }}>
                      {course.title}
                    </Typography>
                  </Box>
                )}
              </Box>
              <Box sx={{ minWidth: 0, flex: 1 }}>
                <Typography variant="h4" component="h1" sx={{ fontWeight: 700, lineHeight: 1.15 }}>
                  {course.title}
                </Typography>
                <Typography sx={{ color: 'rgba(255,255,255,0.65)', mt: 1, maxWidth: 520, whiteSpace: descriptionExpanded ? 'pre-wrap' : 'normal' }}>
                  {descriptionText}
                </Typography>
                {descriptionNeedsExpand && (
                  <Button
                    size="small"
                    onClick={() => setDescriptionExpanded((open) => !open)}
                    sx={{ mt: 0.5, px: 0, color: CLUB_ACCENT, textTransform: 'none', fontWeight: 600 }}
                  >
                    {descriptionExpanded ? t('aula.seeLess') : t('aula.seeMore')}
                  </Button>
                )}
                {cycleDates && (
                  <Typography variant="body2" sx={{ color: 'rgba(255,255,255,0.55)', mt: 1, fontWeight: 600 }}>
                    {t('aula.cycle', { dates: cycleDates })}
                  </Typography>
                )}
                <Typography variant="body2" sx={{ color: 'rgba(255,255,255,0.5)', mt: 1.5, fontWeight: 600 }}>
                  {t('aula.weekOf', { week: week.weekNum, total: week.weeksTotal })}
                  {hub.member_count ? t('aula.studentsSuffix', { count: hub.member_count }) : ''}
                </Typography>
                <WeekDots total={hub.progress?.total_nodes || week.weeksTotal} completed={hub.progress?.completed_nodes || 0} />
              </Box>
            </Stack>
            <Stack direction="row" sx={{ overflowX: 'auto', borderTop: '1px solid rgba(255,255,255,0.08)', mt: 1 }}>
              {NAV_ITEMS.map((item) => (
                <Box
                  key={item.labelKey}
                  component={NavLink}
                  to={item.to}
                  end={item.end}
                  style={({ isActive }) => ({
                    color: isActive ? CLUB_ACCENT : 'rgba(255,255,255,0.7)',
                    borderBottom: isActive ? `2px solid ${CLUB_ACCENT}` : '2px solid transparent',
                    fontWeight: isActive ? 700 : 500,
                    textDecoration: 'none',
                  })}
                  sx={{ fontSize: '0.9rem', py: 1.25, px: 1.5, whiteSpace: 'nowrap' }}
                >
                  {t(item.labelKey)}
                </Box>
              ))}
            </Stack>
          </Container>
        </Box>
        <Container maxWidth="md" sx={{ py: { xs: 3, md: 4 } }}>
          <Outlet />
        </Container>
      </Box>
    </CourseAulaContext.Provider>
  );
};

const CourseAulaLayout = () => (
  <MuiThemeProvider theme={aulaDarkTheme}>
    <CourseAulaLayoutInner />
  </MuiThemeProvider>
);

export default CourseAulaLayout;
