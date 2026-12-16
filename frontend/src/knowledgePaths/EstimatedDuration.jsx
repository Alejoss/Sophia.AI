import { Chip, Typography } from '@mui/material';
import AccessTimeIcon from '@mui/icons-material/AccessTime';
import { useTranslation } from 'react-i18next';
import { formatEstimatedMinutes } from './formatEstimatedMinutes';

export function EstimatedDurationChip({ minutes, complete = true, size = 'small' }) {
  const { t } = useTranslation('paths');
  const label = formatEstimatedMinutes(minutes, t);
  if (!label) return null;
  const text = complete
    ? t('common.estimatedTime', { time: label })
    : t('common.estimatedTimePartial', { time: label });
  return (
    <Chip
      icon={<AccessTimeIcon />}
      label={text}
      size={size}
      variant="outlined"
    />
  );
}

export function EstimatedDurationText({ minutes, complete = true, sx }) {
  const { t } = useTranslation('paths');
  const label = formatEstimatedMinutes(minutes, t);
  if (!label) return null;
  const text = complete
    ? t('common.estimatedTime', { time: label })
    : t('common.estimatedTimePartial', { time: label });
  return (
    <Typography variant="body2" sx={sx}>
      {text}
    </Typography>
  );
}
