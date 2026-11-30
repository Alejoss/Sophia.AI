import React, { useState } from 'react';
import {
  Alert,
  Box,
  Button,
  IconButton,
  Paper,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import ArrowDownwardIcon from '@mui/icons-material/ArrowDownward';
import ArrowUpwardIcon from '@mui/icons-material/ArrowUpward';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import { useTranslation } from 'react-i18next';
import ContentSelector from '../content/ContentSelector';
import { isWebsiteUrl } from './optionalContentState';

const OptionalContentEditor = ({ items, onChange }) => {
  const { t } = useTranslation('paths');
  const [open, setOpen] = useState(false);
  const [addingSaved, setAddingSaved] = useState(false);
  const [pickerKey, setPickerKey] = useState(0);
  const [websiteTitle, setWebsiteTitle] = useState('');
  const [websiteUrl, setWebsiteUrl] = useState('');
  const [localError, setLocalError] = useState('');

  const updateTitle = (clientKey, title) => {
    onChange(items.map((item) => (
      item.clientKey === clientKey ? { ...item, title } : item
    )));
  };

  const removeItem = (clientKey) => {
    onChange(items.filter((item) => item.clientKey !== clientKey));
  };

  const moveItem = (index, direction) => {
    const nextIndex = index + direction;
    if (nextIndex < 0 || nextIndex >= items.length) {
      return;
    }
    const next = [...items];
    const [moved] = next.splice(index, 1);
    next.splice(nextIndex, 0, moved);
    onChange(next);
  };

  const handleLibrarySelected = (profile) => {
    const contentId = profile.content?.id || null;
    const duplicate = items.some((item) => (
      item.kind === 'internal'
      && (
        (profile.id && item.content_profile_id === profile.id)
        || (contentId && item.content_id === contentId)
      )
    ));
    if (duplicate) {
      setLocalError(t('optionalContent.duplicate'));
      setAddingSaved(false);
      setPickerKey((key) => key + 1);
      return;
    }
    const title = profile.title || profile.content?.original_title || t('optionalContent.untitled');
    onChange([
      ...items,
      {
        clientKey: `new-${Date.now()}-${profile.id || contentId || items.length}`,
        id: null,
        kind: 'internal',
        title,
        url: '',
        content_profile_id: profile.id || null,
        content_id: contentId,
      },
    ]);
    setLocalError('');
    setAddingSaved(false);
    setPickerKey((key) => key + 1);
  };

  const addWebsite = () => {
    const title = websiteTitle.trim();
    const url = websiteUrl.trim();
    if (!title) {
      setLocalError(t('optionalContent.titleRequired'));
      return;
    }
    if (!isWebsiteUrl(url)) {
      setLocalError(t('optionalContent.invalidUrl'));
      return;
    }
    onChange([
      ...items,
      {
        clientKey: `web-${Date.now()}`,
        id: null,
        kind: 'external',
        title,
        url,
        content_profile_id: null,
        content_id: null,
      },
    ]);
    setWebsiteTitle('');
    setWebsiteUrl('');
    setLocalError('');
  };

  if (!open) {
    return (
      <Button
        type="button"
        variant="outlined"
        onClick={() => setOpen(true)}
        sx={{ textTransform: 'none', alignSelf: 'flex-start' }}
      >
        {items.length
          ? t('optionalContent.showSectionCount', { count: items.length })
          : t('optionalContent.showSection')}
      </Button>
    );
  }

  return (
    <Paper variant="outlined" sx={{ p: 2, borderRadius: 2 }}>
      <Stack direction="row" alignItems="flex-start" justifyContent="space-between" spacing={1}>
        <Box>
          <Typography variant="h6" sx={{ fontWeight: 650 }}>{t('optionalContent.title')}</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            {t('optionalContent.editorHint')}
          </Typography>
        </Box>
        <Button
          type="button"
          size="small"
          onClick={() => setOpen(false)}
          sx={{ textTransform: 'none', flexShrink: 0 }}
        >
          {t('optionalContent.hideSection')}
        </Button>
      </Stack>

      {localError && (
        <Alert severity="warning" sx={{ mb: 2 }} onClose={() => setLocalError('')}>
          {localError}
        </Alert>
      )}

      <Stack spacing={1.5} sx={{ mb: 2 }}>
        {items.length === 0 && (
          <Typography variant="body2" color="text.secondary">
            {t('optionalContent.empty')}
          </Typography>
        )}
        {items.map((item, index) => (
          <Box
            key={item.clientKey}
            sx={{
              display: 'grid',
              gridTemplateColumns: { xs: '1fr', sm: '1fr auto' },
              gap: 1,
              alignItems: 'center',
            }}
          >
            <TextField
              size="small"
              label={item.kind === 'external' ? t('optionalContent.kindExternal') : t('optionalContent.kindInternal')}
              value={item.title}
              onChange={(event) => updateTitle(item.clientKey, event.target.value)}
              helperText={item.kind === 'external' ? item.url : undefined}
            />
            <Stack direction="row" spacing={0.5} justifyContent="flex-end">
              <IconButton
                aria-label={t('optionalContent.moveUp')}
                onClick={() => moveItem(index, -1)}
                disabled={index === 0}
                size="small"
              >
                <ArrowUpwardIcon fontSize="small" />
              </IconButton>
              <IconButton
                aria-label={t('optionalContent.moveDown')}
                onClick={() => moveItem(index, 1)}
                disabled={index === items.length - 1}
                size="small"
              >
                <ArrowDownwardIcon fontSize="small" />
              </IconButton>
              <IconButton
                aria-label={t('optionalContent.remove')}
                onClick={() => removeItem(item.clientKey)}
                size="small"
              >
                <DeleteOutlineIcon fontSize="small" />
              </IconButton>
            </Stack>
          </Box>
        ))}
      </Stack>

      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} sx={{ mb: addingSaved ? 2 : 0 }}>
        <Button
          type="button"
          variant="outlined"
          onClick={() => setAddingSaved((open) => !open)}
          sx={{ textTransform: 'none' }}
        >
          {addingSaved ? t('optionalContent.cancelAdd') : t('optionalContent.addSaved')}
        </Button>
      </Stack>

      {addingSaved && (
        <Box sx={{ mt: 2 }}>
          <ContentSelector
            key={pickerKey}
            selectedContent={null}
            showPreview={false}
            optional
            onContentSelected={handleLibrarySelected}
            onContentRemoved={() => setAddingSaved(false)}
          />
        </Box>
      )}

      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} sx={{ mt: 2 }} alignItems="flex-start">
        <TextField
          size="small"
          label={t('optionalContent.websiteTitle')}
          value={websiteTitle}
          onChange={(event) => setWebsiteTitle(event.target.value)}
          sx={{ flex: 1, width: { xs: '100%', sm: 'auto' } }}
        />
        <TextField
          size="small"
          label={t('optionalContent.websiteUrl')}
          value={websiteUrl}
          onChange={(event) => setWebsiteUrl(event.target.value)}
          sx={{ flex: 2, width: { xs: '100%', sm: 'auto' } }}
        />
        <Button type="button" variant="contained" onClick={addWebsite} sx={{ textTransform: 'none' }}>
          {t('optionalContent.addWebsite')}
        </Button>
      </Stack>
    </Paper>
  );
};

export default OptionalContentEditor;
