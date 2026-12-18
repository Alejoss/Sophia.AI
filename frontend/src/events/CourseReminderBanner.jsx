import { Link as RouterLink } from 'react-router-dom';
import { alpha, Box, Paper, Stack, Typography } from '@mui/material';
import ArrowForwardIcon from '@mui/icons-material/ArrowForward';
import SchoolOutlinedIcon from '@mui/icons-material/SchoolOutlined';

const CourseReminderBanner = ({ to, kicker, title, subtitle, actionLabel, sx }) => (
  <Paper
    component={RouterLink}
    to={to}
    elevation={0}
    sx={{
      mb: 2.5,
      px: { xs: 2, sm: 2.5 },
      py: 2,
      display: 'flex',
      flexDirection: { xs: 'column', sm: 'row' },
      alignItems: { xs: 'stretch', sm: 'center' },
      justifyContent: 'space-between',
      gap: 2,
      textDecoration: 'none',
      color: 'inherit',
      border: '2px solid',
      borderColor: 'primary.main',
      borderRadius: 2,
      background: (theme) =>
        `linear-gradient(90deg, ${alpha(theme.palette.primary.main, 0.22)}, ${alpha(theme.palette.primary.main, 0.06)})`,
      '&:hover': {
        borderColor: 'primary.light',
        background: (theme) =>
          `linear-gradient(90deg, ${alpha(theme.palette.primary.main, 0.32)}, ${alpha(theme.palette.primary.main, 0.12)})`,
      },
      '&:focus-visible': {
        outline: '2px solid',
        outlineColor: 'primary.light',
        outlineOffset: 2,
      },
      ...sx,
    }}
  >
    <Stack direction="row" spacing={1.5} alignItems="center">
      <SchoolOutlinedIcon color="primary" sx={{ fontSize: 36 }} />
      <Box>
        <Typography variant="overline" color="primary.main" sx={{ lineHeight: 1.2 }}>
          {kicker}
        </Typography>
        <Typography variant="h6" fontWeight={700} sx={{ lineHeight: 1.25 }}>
          {title}
        </Typography>
        {subtitle ? (
          <Typography variant="body2" sx={{ lineHeight: 1.4, mt: 0.25 }}>
            {subtitle}
          </Typography>
        ) : null}
      </Box>
    </Stack>
    <Box
      sx={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 0.75,
        flexShrink: 0,
        px: 2,
        py: 1,
        borderRadius: 1,
        bgcolor: 'primary.main',
        color: 'primary.contrastText',
        fontWeight: 700,
      }}
    >
      {actionLabel}
      <ArrowForwardIcon fontSize="small" />
    </Box>
  </Paper>
);

export default CourseReminderBanner;
