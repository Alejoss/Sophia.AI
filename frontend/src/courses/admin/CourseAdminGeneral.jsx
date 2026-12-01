import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link as RouterLink, useNavigate, useOutletContext, useParams } from 'react-router-dom';
import {
  Alert,
  Box,
  Button,
  FormControl,
  FormControlLabel,
  InputLabel,
  MenuItem,
  Select,
  Stack,
  Switch,
  TextField,
  Typography,
} from '@mui/material';
import coursesAdminApi from '../../api/coursesAdminApi';
import { extractApiError, toDatetimeLocal, toIsoOrNull } from '../../bookClubs/clubTheme';
import { resolveMediaUrl } from '../../utils/fileUtils';

const MAX_COVER_BYTES = 3 * 1024 * 1024;

const CourseAdminGeneral = ({ mode = 'edit' }) => {
  const { t } = useTranslation('courses');
  const isCreate = mode === 'create';
  const { code } = useParams();
  const navigate = useNavigate();
  const outlet = useOutletContext() || {};
  const course = outlet.course;
  const reload = outlet.reload;

  const [form, setForm] = useState({
    title: '',
    code: '',
    description: '',
    status: 'active',
    starts_at: '',
    ends_at: '',
    price_usd: '0',
    sales_enabled: true,
    public_landing: false,
  });
  const [saving, setSaving] = useState(false);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [coverFile, setCoverFile] = useState(null);
  const [coverPreviewUrl, setCoverPreviewUrl] = useState(null);
  const [coverCleared, setCoverCleared] = useState(false);
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(null);
  const localPreviewRef = useRef(null);

  const revokeLocalPreview = () => {
    if (localPreviewRef.current) {
      URL.revokeObjectURL(localPreviewRef.current);
      localPreviewRef.current = null;
    }
  };

  useEffect(() => () => revokeLocalPreview(), []);

  useEffect(() => {
    if (isCreate || !course) return;
    setForm({
      title: course.title || '',
      code: course.code || '',
      description: course.description || '',
      status: course.status || 'active',
      starts_at: toDatetimeLocal(course.starts_at),
      ends_at: toDatetimeLocal(course.ends_at),
      price_usd: course.price_usd == null ? '0' : String(course.price_usd),
      sales_enabled: Boolean(course.sales_enabled),
      public_landing: Boolean(course.public_landing),
    });
  }, [
    isCreate,
    course?.id,
    course?.updated_at,
    course?.title,
    course?.code,
    course?.description,
    course?.status,
    course?.starts_at,
    course?.ends_at,
    course?.price_usd,
    course?.sales_enabled,
    course?.public_landing,
  ]);

  const handleField = (field) => (event) => {
    setForm((prev) => ({ ...prev, [field]: event.target.value }));
  };

  const handleSave = async () => {
    if (!form.title.trim()) {
      setError(t('manage.general.titleRequired'));
      return;
    }
    const price = Number(form.price_usd);
    if (!Number.isFinite(price) || price < 0) {
      setError(t('manage.general.priceInvalid'));
      return;
    }
    let startsAt = null;
    let endsAt = null;
    if (form.starts_at) {
      startsAt = toIsoOrNull(form.starts_at);
      if (!startsAt) {
        setError(t('manage.general.startInvalid'));
        return;
      }
    }
    if (form.ends_at) {
      endsAt = toIsoOrNull(form.ends_at);
      if (!endsAt) {
        setError(t('manage.general.endInvalid'));
        return;
      }
    }
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const payload = {
        title: form.title.trim(),
        description: form.description,
        status: form.status,
        price_usd: price,
        sales_enabled: form.sales_enabled,
        public_landing: form.public_landing,
        starts_at: form.starts_at ? startsAt : null,
        ends_at: form.ends_at ? endsAt : null,
      };
      if (isCreate && form.code.trim()) {
        payload.code = form.code.trim();
      }
      if (isCreate && coverFile instanceof File) {
        payload.cover_image = coverFile;
      }
      if (isCreate) {
        const created = await coursesAdminApi.createCourse(payload);
        navigate(`/dashboard/cursos/${created.code}/conexiones`, { replace: true });
      } else {
        await coursesAdminApi.updateCourse(code, payload);
        setSuccess(t('manage.general.saved'));
        await reload?.({ silent: true });
      }
    } catch (err) {
      setError(extractApiError(err, t('manage.errors.save')));
    } finally {
      setSaving(false);
    }
  };

  const handleCoverSelect = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError(t('manage.general.coverInvalid'));
      return;
    }
    if (file.size > MAX_COVER_BYTES) {
      setError(t('manage.general.coverTooLarge'));
      return;
    }
    setError(null);
    setSuccess(null);
    revokeLocalPreview();
    const localUrl = URL.createObjectURL(file);
    localPreviewRef.current = localUrl;
    setCoverPreviewUrl(localUrl);
    setCoverFile(file);
    setCoverCleared(false);
    if (isCreate || !code) return;

    setUploadingCover(true);
    try {
      const updated = await coursesAdminApi.updateCourse(code, { cover_image: file });
      setCoverFile(null);
      revokeLocalPreview();
      setCoverPreviewUrl(resolveMediaUrl(updated?.cover_image));
      setSuccess(t('manage.general.coverUpdated'));
      await reload?.({ silent: true });
    } catch (err) {
      setError(extractApiError(err, t('manage.errors.save')));
    } finally {
      setUploadingCover(false);
    }
  };

  const handleRemoveCover = async () => {
    setError(null);
    setSuccess(null);
    setCoverFile(null);
    revokeLocalPreview();
    setCoverPreviewUrl(null);
    setCoverCleared(true);
    if (isCreate || !code || !course?.cover_image) return;
    setUploadingCover(true);
    try {
      await coursesAdminApi.updateCourse(code, { cover_image: null });
      setSuccess(t('manage.general.coverRemoved'));
      await reload?.({ silent: true });
    } catch (err) {
      setError(extractApiError(err, t('manage.errors.save')));
    } finally {
      setUploadingCover(false);
    }
  };

  const serverCover = !coverCleared && course?.cover_image ? resolveMediaUrl(course.cover_image) : null;
  const displayCover = coverPreviewUrl || serverCover;

  return (
    <Box>
      {isCreate && (
        <>
          <Button component={RouterLink} to="/dashboard/programas" sx={{ mb: 2 }}>
            {t('manage.editor.back')}
          </Button>
          <Typography variant="h4" gutterBottom>
            {t('manage.general.newTitle')}
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
            {t('manage.general.newIntro')}
          </Typography>
        </>
      )}

      {!isCreate && (
        <Typography variant="h6" gutterBottom>
          {t('manage.general.heading')}
        </Typography>
      )}

      {error && (
        <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError(null)}>
          {error}
        </Alert>
      )}
      {success && (
        <Alert severity="success" sx={{ mb: 2 }} onClose={() => setSuccess(null)}>
          {success}
        </Alert>
      )}

      <Stack spacing={2} maxWidth={640}>
        <TextField
          label={t('manage.general.title')}
          required
          fullWidth
          value={form.title}
          onChange={handleField('title')}
        />
        <TextField
          label={t('manage.general.description')}
          fullWidth
          multiline
          minRows={3}
          value={form.description}
          onChange={handleField('description')}
        />
        <Box>
          <Typography variant="body2" sx={{ mb: 1 }}>{t('manage.general.cover')}</Typography>
          {displayCover && (
            <Box
              sx={{
                width: 96,
                height: 144,
                borderRadius: 1,
                overflow: 'hidden',
                mb: 1,
                bgcolor: 'action.hover',
              }}
            >
              <Box
                component="img"
                src={displayCover}
                alt={form.title || t('manage.general.cover')}
                onError={(event) => {
                  event.currentTarget.style.display = 'none';
                }}
                sx={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
              />
            </Box>
          )}
          <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
            <Button variant="outlined" component="label" disabled={saving || uploadingCover}>
              {displayCover ? t('manage.general.replaceCover') : t('manage.general.chooseCover')}
              <input hidden type="file" accept="image/*" onChange={handleCoverSelect} />
            </Button>
            {displayCover && (
              <Button
                variant="text"
                color="error"
                disabled={saving || uploadingCover}
                onClick={handleRemoveCover}
              >
                {t('manage.general.removeCover')}
              </Button>
            )}
          </Stack>
          <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 0.5 }}>
            {t('manage.general.coverHint')}
          </Typography>
        </Box>
        <FormControl fullWidth>
          <InputLabel id="course-status-label">{t('manage.general.status')}</InputLabel>
          <Select
            labelId="course-status-label"
            label={t('manage.general.status')}
            value={form.status}
            onChange={handleField('status')}
          >
            <MenuItem value="draft">{t('manage.general.statusDraft')}</MenuItem>
            <MenuItem value="active">{t('manage.general.statusActive')}</MenuItem>
            <MenuItem value="closed">{t('manage.general.statusClosed')}</MenuItem>
          </Select>
        </FormControl>
        <TextField
          label={t('manage.general.starts')}
          type="datetime-local"
          fullWidth
          value={form.starts_at}
          onChange={handleField('starts_at')}
          InputLabelProps={{ shrink: true }}
          helperText={t('manage.general.startsHelp')}
        />
        <TextField
          label={t('manage.general.ends')}
          type="datetime-local"
          fullWidth
          value={form.ends_at}
          onChange={handleField('ends_at')}
          InputLabelProps={{ shrink: true }}
        />
        <TextField
          label={t('manage.general.code')}
          fullWidth
          value={form.code}
          onChange={handleField('code')}
          disabled={!isCreate}
          helperText={t('manage.general.codeHelp')}
        />
        <TextField
          label={t('manage.general.price')}
          type="number"
          fullWidth
          value={form.price_usd}
          onChange={handleField('price_usd')}
          inputProps={{ min: 0, step: '0.01' }}
          helperText={t('manage.general.priceHelp')}
        />
        <FormControlLabel
          control={(
            <Switch
              checked={form.sales_enabled}
              onChange={(event) => setForm((prev) => ({
                ...prev,
                sales_enabled: event.target.checked,
              }))}
            />
          )}
          label={t('manage.general.sales')}
        />
        <FormControlLabel
          control={(
            <Switch
              checked={form.public_landing}
              onChange={(event) => setForm((prev) => ({
                ...prev,
                public_landing: event.target.checked,
              }))}
            />
          )}
          label={t('manage.general.publicLanding')}
        />
        <Typography variant="body2" color="text.secondary" sx={{ mt: -1 }}>
          {t('manage.general.publicLandingHelp')}
        </Typography>
        <Button variant="contained" onClick={handleSave} disabled={saving || uploadingCover} sx={{ alignSelf: 'flex-start' }}>
          {saving
            ? t(isCreate ? 'manage.general.creating' : 'manage.general.saving')
            : t(isCreate ? 'manage.general.create' : 'manage.general.save')}
        </Button>
      </Stack>
    </Box>
  );
};

export default CourseAdminGeneral;
