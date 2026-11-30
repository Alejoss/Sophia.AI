import { useContext, useEffect, useState } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { alpha, Box, Paper, Stack, Typography } from '@mui/material';
import ArrowForwardIcon from '@mui/icons-material/ArrowForward';
import SchoolOutlinedIcon from '@mui/icons-material/SchoolOutlined';
import { fetchSubscriptionBanner } from '../api/eventsApi';
import { AuthContext } from '../context/AuthContext';
import { formatEventWhen } from '../utils/dateUtils';
import { useDateLocales } from '../hooks/useDateLocales';
import EventBannerFrame, { eventBannerWhen } from './EventBannerFrame';

const courseCallToAction = (banner, t) => {
  if (!banner.has_course_page) return t('viewEventShort');
  if (banner.path === '/knowledge_path/funding') return t('card.viewFundingPage');
  return t('card.viewCoursePage');
};

export const useSubscriptionBanner = () => {
  const auth = useContext(AuthContext);
  const isAuthenticated = Boolean(auth?.authState?.isAuthenticated);
  const [banner, setBanner] = useState(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    if (!isAuthenticated) {
      setBanner(null);
      setReady(true);
      return undefined;
    }
    setReady(false);
    fetchSubscriptionBanner()
      .then((data) => {
        if (!cancelled) setBanner(data?.event_id ? data : null);
      })
      .catch(() => {
        if (!cancelled) setBanner(null);
      })
      .finally(() => {
        if (!cancelled) setReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, [isAuthenticated]);

  return { banner, ready };
};

const SubscriptionCopy = ({ banner, whenLabel }) => {
  const { t } = useTranslation('events');
  const { intl } = useDateLocales();
  const startLabel = banner.date_start
    ? formatEventWhen(banner.date_start, banner.date_start_has_time !== false, intl, { month: 'short' })
    : '';
  const soon = banner.starts_soon
    ? [t('subscriptionBanner.startingSoon'), startLabel].filter(Boolean).join(' · ')
    : '';

  return (
    <Stack
      direction={{ xs: 'column', sm: 'row' }}
      spacing={1.5}
      alignItems={{ xs: 'flex-start', sm: 'center' }}
      justifyContent="space-between"
      sx={{ width: '100%' }}
    >
      <Stack direction="row" spacing={1.5} alignItems="center">
        <SchoolOutlinedIcon sx={{ fontSize: 32, color: 'primary.main' }} />
        <Box>
          <Typography variant="subtitle1" fontWeight={700} sx={{ lineHeight: 1.3 }}>
            {t('subscriptionBanner.enrolled', { title: banner.title || t('untitled') })}
          </Typography>
          {soon && (
            <Typography variant="body2" sx={{ lineHeight: 1.4 }}>
              {soon}
            </Typography>
          )}
          {whenLabel && !soon && (
            <Typography variant="body2" sx={{ lineHeight: 1.4 }}>
              {whenLabel}
            </Typography>
          )}
        </Box>
      </Stack>
      <Box
        sx={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 0.75,
          flexShrink: 0,
          px: 1.5,
          py: 0.75,
          borderRadius: 1,
          bgcolor: 'primary.main',
          color: 'primary.contrastText',
          fontWeight: 700,
          lineHeight: 1.4,
        }}
      >
        {courseCallToAction(banner, t)}
        <ArrowForwardIcon fontSize="small" />
      </Box>
    </Stack>
  );
};

const SubscribedEventBanner = ({ banner }) => {
  const { intl } = useDateLocales();
  if (!banner?.event_id) return null;

  const when = eventBannerWhen(banner, intl);
  const hasImages = Boolean(banner.desktop_image && banner.mobile_image);

  if (hasImages) {
    return (
      <EventBannerFrame
        to={banner.path || `/events/${banner.event_id}`}
        desktopImage={banner.desktop_image}
        mobileImage={banner.mobile_image}
        when={when}
      >
        <Box
          sx={{
            position: 'absolute',
            left: 0,
            right: 0,
            bottom: 0,
            px: { xs: 1.5, md: 2 },
            py: { xs: 1.25, md: 1.5 },
            lineHeight: 1.4,
            color: '#fff',
            background: 'linear-gradient(180deg, rgba(0,0,0,0) 0%, rgba(0,0,0,0.82) 42%)',
            '& .MuiSvgIcon-root': { color: '#fff' },
            '& .MuiTypography-root': { color: '#fff' },
          }}
        >
          <SubscriptionCopy banner={banner} />
        </Box>
      </EventBannerFrame>
    );
  }

  return (
    <Paper
      component={RouterLink}
      to={banner.path || `/events/${banner.event_id}`}
      elevation={0}
      sx={{
        mb: 3,
        px: { xs: 2, sm: 2.5 },
        py: 2,
        display: 'block',
        textDecoration: 'none',
        color: 'inherit',
        border: '2px solid',
        borderColor: 'primary.main',
        borderRadius: 2,
        background: (theme) =>
          `linear-gradient(90deg, ${alpha(theme.palette.primary.main, 0.22)}, ${alpha(theme.palette.primary.main, 0.06)})`,
        '&:hover': {
          borderColor: 'primary.light',
        },
        '&:focus-visible': {
          outline: '2px solid',
          outlineColor: 'primary.light',
          outlineOffset: 2,
        },
      }}
    >
      <SubscriptionCopy banner={banner} whenLabel={when} />
    </Paper>
  );
};

export default SubscribedEventBanner;
