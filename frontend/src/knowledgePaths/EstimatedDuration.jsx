import { Chip, Typography } from '@mui/material';
import AccessTimeIcon from '@mui/icons-material/AccessTime';
import { useTranslation } from 'react-i18next';
import { formatEstimatedMinutes } from './formatEstimatedMinutes';

export function EstimatedDurationChip({ minutes, size = 'small' }) {
  const { t } = useTranslation('paths');
  const label = formatEstimatedMinutes(minutes, t);
  if (!label) return null;
  return (
    <Chip
      icon={<AccessTimeIcon />}
      label={label}
      size={size}
      variant="outlined"
    />
  );
}

export function EstimatedDurationText({ minutes, sx }) {
  const { t } = useTranslation('paths');
  const label = formatEstimatedMinutes(minutes, t);
  if (!label) return null;
  return (
    <Typography variant="body2" sx={sx}>
      {label}
    </Typography>
  );
}
