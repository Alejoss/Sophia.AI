import { Box } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { formatDurationMs } from './formatDuration';

export default function DurationBadge({ durationMs }) {
  const { t } = useTranslation('content');
  const label = formatDurationMs(durationMs);
  if (!label) return null;
  return (
    <Box
      component="span"
      aria-label={t('display.durationAria', { time: label })}
      sx={{
        position: 'absolute',
        right: 6,
        bottom: 6,
        zIndex: 1,
        px: 0.75,
        py: '2px',
        borderRadius: '2px',
        bgcolor: 'rgba(0, 0, 0, 0.78)',
        color: '#fff',
        fontSize: '0.75rem',
        fontWeight: 600,
        lineHeight: 1.4,
        fontVariantNumeric: 'tabular-nums',
        pointerEvents: 'none',
      }}
    >
      {label}
    </Box>
  );
}
