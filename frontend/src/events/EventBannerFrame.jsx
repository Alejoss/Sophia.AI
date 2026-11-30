import { Link as RouterLink } from 'react-router-dom';
import { Box, Typography } from '@mui/material';
import { formatEventWhen } from '../utils/dateUtils';

/** Matches the MUI `md` breakpoint where the banner switches to the desktop image. */
export const MOBILE_MEDIA = '(max-width: 899.95px)';

export const eventBannerWhen = (banner, intl) => {
  if (!banner) return '';
  const start = banner.date_start
    ? formatEventWhen(banner.date_start, false, intl, { month: 'short' })
    : '';
  const end = banner.date_end
    ? formatEventWhen(banner.date_end, false, intl, { month: 'short' })
    : '';
  return [start, end].filter(Boolean).join(' – ');
};

/** Shared image banner used by the site promo and a subscriber's own event. */
const EventBannerFrame = ({ to, ariaLabel, desktopImage, mobileImage, when, children }) => (
  <Box
    component={RouterLink}
    to={to}
    aria-label={ariaLabel}
    sx={{
      position: 'relative',
      display: 'block',
      mb: 3,
      borderRadius: 2,
      overflow: 'hidden',
      lineHeight: 0,
      textDecoration: 'none',
      color: 'inherit',
      backgroundColor: '#12141c',
      '&:hover .featured-event-banner__image': {
        transform: 'scale(1.015)',
      },
    }}
  >
    <Box component="picture" sx={{ display: 'block' }}>
      <source media={MOBILE_MEDIA} srcSet={mobileImage} />
      <Box
        className="featured-event-banner__image"
        component="img"
        src={desktopImage}
        alt=""
        sx={{
          width: '100%',
          height: 'auto',
          display: 'block',
          transition: 'transform 0.45s ease',
        }}
      />
    </Box>
    {when && (
      <Typography
        component="span"
        aria-hidden="true"
        sx={{
          position: 'absolute',
          top: { xs: 6, md: 10 },
          right: { xs: 6, md: 10 },
          px: 1,
          py: 0.25,
          borderRadius: 1,
          lineHeight: 1.5,
          fontSize: { xs: '0.7rem', md: '0.78rem' },
          fontWeight: 600,
          color: '#fff',
          backgroundColor: 'rgba(0, 0, 0, 0.6)',
          whiteSpace: 'nowrap',
        }}
      >
        {when}
      </Typography>
    )}
    {children}
  </Box>
);

export default EventBannerFrame;
