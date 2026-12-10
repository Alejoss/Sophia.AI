import React from 'react';
import { TextField } from '@mui/material';
import { useTranslation } from 'react-i18next';

const AuthoredOnField = ({ value, onChange, error, disabled = false, helperText }) => {
  const { t } = useTranslation('content');
  return (
    <TextField
      fullWidth
      margin="normal"
      type="date"
      label={t('upload.authoredOn')}
      value={value || ''}
      onChange={(event) => onChange(event.target.value || null)}
      disabled={disabled}
      error={!!error}
      helperText={error || helperText || t('upload.authoredOnHelp')}
      InputLabelProps={{ shrink: true }}
      inputProps={{ 'aria-label': t('upload.authoredOn') }}
    />
  );
};

export default AuthoredOnField;
