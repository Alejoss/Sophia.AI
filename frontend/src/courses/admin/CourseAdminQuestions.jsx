import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link as RouterLink, useOutletContext, useParams } from 'react-router-dom';
import {
  Alert,
  Box,
  Button,
  Chip,
  FormControl,
  InputLabel,
  MenuItem,
  Select,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import courseAulaApi from '../../api/courseAulaApi';
import coursesAdminApi from '../../api/coursesAdminApi';
import knowledgePathsApi from '../../api/knowledgePathsApi';
import {
  extractApiError,
  formatClubDate,
  QUESTION_STATUSES,
  toDatetimeLocal,
  toIsoOrNull,
} from '../../bookClubs/clubTheme';

const emptyForm = {
  body: '',
  status: 'open',
  node: '',
  event: '',
  opens_at: '',
  closes_at: '',
  order: '',
  node_access: 'everyone',
  required_nodes: '5',
};

const CourseAdminQuestions = () => {
  const { t } = useTranslation('courses');
  const { t: tq } = useTranslation('bookClubs');
  const { code } = useParams();
  const { course } = useOutletContext();
  const [questions, setQuestions] = useState([]);
  const [nodes, setNodes] = useState([]);
  const [events, setEvents] = useState([]);
  const [form, setForm] = useState(emptyForm);
  const [editingId, setEditingId] = useState(null);
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const [qs, courseEvents] = await Promise.all([
        courseAulaApi.listDiscussionQuestions(code),
        coursesAdminApi.listEvents(code).catch(() => []),
      ]);
      setQuestions(Array.isArray(qs) ? qs : []);
      setEvents(Array.isArray(courseEvents) ? courseEvents : []);
      setError(null);
    } catch (err) {
      setError(extractApiError(err, t('manage.forum.loadError')));
    }
  }, [code, t]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!course?.knowledge_path) {
      setNodes([]);
      return;
    }
    knowledgePathsApi
      .getKnowledgePath(course.knowledge_path)
      .then((path) => setNodes(Array.isArray(path?.nodes) ? path.nodes : []))
      .catch(() => setNodes([]));
  }, [course?.knowledge_path]);

  const setField = (field) => (event) => {
    setForm((prev) => ({ ...prev, [field]: event.target.value }));
  };

  const startEdit = (q) => {
    setEditingId(q.id);
    setForm({
      body: q.body || '',
      status: q.status || 'open',
      node: q.node != null ? String(q.node) : '',
      event: q.event != null ? String(q.event) : '',
      opens_at: toDatetimeLocal(q.opens_at),
      closes_at: toDatetimeLocal(q.closes_at),
      order: q.order != null ? String(q.order) : '',
      node_access: q.node_access || 'everyone',
      required_nodes: q.required_completed_nodes != null ? String(q.required_completed_nodes) : '5',
    });
    setSuccess(null);
    setError(null);
  };

  const cancelEdit = () => {
    setEditingId(null);
    setForm(emptyForm);
  };

  const buildPayload = () => {
    if (!form.body.trim()) {
      throw new Error(tq('questionAdmin.bodyRequired'));
    }
    let requiredCount = null;
    if (form.node_access === 'first_n') {
      requiredCount = Number(form.required_nodes);
      if (!Number.isInteger(requiredCount) || requiredCount < 1) {
        throw new Error(tq('questionAdmin.accessCountInvalid'));
      }
    }
    const payload = {
      body: form.body.trim(),
      status: form.status,
      node: form.node === '' ? null : Number(form.node),
      event: form.event === '' ? null : Number(form.event),
      node_access: form.node_access || 'everyone',
      required_completed_nodes: requiredCount,
    };
    if (form.order !== '') payload.order = Number(form.order);
    if (form.opens_at) {
      const iso = toIsoOrNull(form.opens_at);
      if (!iso) throw new Error(tq('questionAdmin.opensInvalid'));
      payload.opens_at = iso;
    } else if (editingId) {
      payload.opens_at = null;
    }
    if (form.closes_at) {
      const iso = toIsoOrNull(form.closes_at);
      if (!iso) throw new Error(tq('questionAdmin.closesInvalid'));
      payload.closes_at = iso;
    } else if (editingId) {
      payload.closes_at = null;
    }
    return payload;
  };

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const payload = buildPayload();
      if (editingId) {
        await courseAulaApi.updateDiscussionQuestion(code, editingId, payload);
        setSuccess(tq('questionAdmin.updated'));
      } else {
        await courseAulaApi.createDiscussionQuestion(code, {
          ...payload,
          order: payload.order ?? questions.length + 1,
        });
        setSuccess(
          payload.status === 'draft'
            ? tq('questionAdmin.draftSaved')
            : tq('questionAdmin.published'),
        );
      }
      cancelEdit();
      await load();
    } catch (err) {
      setError(
        err?.message && !err?.response
          ? err.message
          : extractApiError(err, tq('errors.saveQuestion')),
      );
    } finally {
      setSaving(false);
    }
  };

  const quickStatus = async (q, status) => {
    setError(null);
    try {
      await courseAulaApi.updateDiscussionQuestion(code, q.id, { status });
      await load();
    } catch (err) {
      setError(extractApiError(err, tq('errors.changeStatus')));
    }
  };

  const handleDelete = async (q) => {
    if (!window.confirm(tq('questionAdmin.confirmDelete'))) return;
    setError(null);
    try {
      await courseAulaApi.deleteDiscussionQuestion(code, q.id);
      if (editingId === q.id) cancelEdit();
      setSuccess(tq('questionAdmin.deleted'));
      await load();
    } catch (err) {
      setError(extractApiError(err, tq('errors.deleteQuestion')));
    }
  };

  const statusLabel = (q) =>
    tq(`questionStatus.${q.effective_status || q.status}`, {
      defaultValue: q.effective_status || q.status,
    });

  return (
    <Box>
      <Typography variant="h6" gutterBottom>
        {t('manage.forum.title')}
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
        {t('manage.forum.intro')}
      </Typography>
      {!course?.knowledge_path && (
        <Alert severity="info" sx={{ mb: 2 }}>
          {t('manage.forum.noPath')}
        </Alert>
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

      <Stack
        spacing={2}
        sx={{ mb: 4, maxWidth: 720, p: 2, border: 1, borderColor: 'divider', borderRadius: 1 }}
      >
        <Typography variant="subtitle1" fontWeight={700}>
          {editingId ? tq('questionAdmin.editing', { id: editingId }) : tq('questionAdmin.new')}
        </Typography>
        <TextField
          label={tq('questionAdmin.body')}
          fullWidth
          multiline
          minRows={2}
          value={form.body}
          onChange={setField('body')}
          required
        />
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
          <FormControl fullWidth>
            <InputLabel id="course-q-status">{tq('questionAdmin.status')}</InputLabel>
            <Select
              labelId="course-q-status"
              label={tq('questionAdmin.status')}
              value={form.status}
              onChange={setField('status')}
            >
              {QUESTION_STATUSES.map((value) => (
                <MenuItem key={value} value={value}>
                  {tq(`questionStatus.${value}`)}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
          <TextField
            label={tq('questionAdmin.order')}
            type="number"
            fullWidth
            value={form.order}
            onChange={setField('order')}
            helperText={tq('questionAdmin.optional')}
          />
        </Stack>
        <FormControl fullWidth>
          <InputLabel id="course-q-access">{tq('questionAdmin.accessLabel')}</InputLabel>
          <Select
            labelId="course-q-access"
            label={tq('questionAdmin.accessLabel')}
            value={form.node_access}
            onChange={setField('node_access')}
          >
            <MenuItem value="everyone">{tq('questionAdmin.accessEveryone')}</MenuItem>
            <MenuItem value="first_n">{tq('questionAdmin.accessFirst')}</MenuItem>
            <MenuItem value="all">{tq('questionAdmin.accessAll')}</MenuItem>
          </Select>
        </FormControl>
        {form.node_access === 'first_n' && (
          <TextField
            label={tq('questionAdmin.accessCount')}
            type="number"
            fullWidth
            value={form.required_nodes}
            onChange={setField('required_nodes')}
            helperText={
              nodes.length
                ? `${tq('questionAdmin.accessCountHelp')} ${t('manage.forum.pathCount', { count: nodes.length })}`
                : tq('questionAdmin.accessCountHelp')
            }
            inputProps={{ min: 1, step: 1 }}
          />
        )}
        {form.node_access === 'all' && (
          <Typography variant="body2" color="text.secondary">
            {tq('questionAdmin.accessAllHelp')}
            {nodes.length ? ` (${nodes.length})` : ''}
          </Typography>
        )}
        <FormControl fullWidth>
          <InputLabel id="course-q-node">{tq('questionAdmin.afterMission')}</InputLabel>
          <Select
            labelId="course-q-node"
            label={tq('questionAdmin.afterMission')}
            value={form.node}
            onChange={setField('node')}
          >
            <MenuItem value="">{tq('questionAdmin.noMission')}</MenuItem>
            {nodes.map((n) => (
              <MenuItem key={n.id} value={String(n.id)}>
                {tq('questionAdmin.missionOption', { order: n.order, title: n.title })}
              </MenuItem>
            ))}
          </Select>
        </FormControl>
        <FormControl fullWidth>
          <InputLabel id="course-q-event">{tq('questionAdmin.afterLive')}</InputLabel>
          <Select
            labelId="course-q-event"
            label={tq('questionAdmin.afterLive')}
            value={form.event}
            onChange={setField('event')}
          >
            <MenuItem value="">{tq('questionAdmin.noMeeting')}</MenuItem>
            {events.map((ev) => (
              <MenuItem key={ev.event_id} value={String(ev.event_id)}>
                {ev.title}
              </MenuItem>
            ))}
          </Select>
        </FormControl>
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
          <TextField
            label={tq('questionAdmin.opensAt')}
            type="datetime-local"
            fullWidth
            InputLabelProps={{ shrink: true }}
            value={form.opens_at}
            onChange={setField('opens_at')}
            helperText={tq('questionAdmin.opensHelper')}
          />
          <TextField
            label={tq('questionAdmin.closesAt')}
            type="datetime-local"
            fullWidth
            InputLabelProps={{ shrink: true }}
            value={form.closes_at}
            onChange={setField('closes_at')}
            helperText={tq('questionAdmin.closesHelper')}
          />
        </Stack>
        <Stack direction="row" spacing={1}>
          <Button variant="contained" onClick={handleSave} disabled={saving || !form.body.trim()}>
            {saving
              ? tq('questionAdmin.saving')
              : editingId
                ? tq('questionAdmin.saveChanges')
                : tq('questionAdmin.create')}
          </Button>
          {editingId && (
            <Button onClick={cancelEdit} disabled={saving}>
              {tq('questionAdmin.cancel')}
            </Button>
          )}
        </Stack>
      </Stack>

      <Typography variant="subtitle1" sx={{ mb: 1, fontWeight: 600 }}>
        {t('manage.forum.list', { count: questions.length })}
      </Typography>
      {!questions.length ? (
        <Typography color="text.secondary">{t('manage.forum.empty')}</Typography>
      ) : (
        <Stack spacing={1.5}>
          {questions.map((q) => (
            <Box key={q.id} sx={{ py: 1.5, borderBottom: 1, borderColor: 'divider' }}>
              <Stack
                direction={{ xs: 'column', sm: 'row' }}
                justifyContent="space-between"
                alignItems={{ sm: 'flex-start' }}
                spacing={1}
              >
                <Box>
                  <Typography fontWeight={600}>{q.body}</Typography>
                  <Stack direction="row" spacing={1} sx={{ mt: 0.75 }} flexWrap="wrap" useFlexGap>
                    <Chip size="small" label={statusLabel(q)} />
                    {q.node_access === 'first_n' && (
                      <Chip
                        size="small"
                        variant="outlined"
                        label={tq('questionAdmin.accessFirstChip', { count: q.required_completed_nodes })}
                      />
                    )}
                    {q.node_access === 'all' && (
                      <Chip size="small" variant="outlined" label={tq('questionAdmin.accessAllChip')} />
                    )}
                    {q.mission_label && (
                      <Chip size="small" variant="outlined" label={q.mission_label} />
                    )}
                  </Stack>
                  <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 0.5 }}>
                    {q.opens_at ? tq('questionAdmin.opens', { date: formatClubDate(q.opens_at) }) : ''}
                    {q.closes_at ? tq('questionAdmin.closes', { date: formatClubDate(q.closes_at) }) : ''}
                  </Typography>
                </Box>
                <Stack direction="row" spacing={0.5} flexWrap="wrap" useFlexGap>
                  {q.status !== 'open' && (
                    <Button size="small" onClick={() => quickStatus(q, 'open')}>
                      {tq('questionAdmin.open')}
                    </Button>
                  )}
                  {q.status === 'open' && (
                    <Button size="small" onClick={() => quickStatus(q, 'closed')}>
                      {tq('questionAdmin.close')}
                    </Button>
                  )}
                  <Button size="small" onClick={() => startEdit(q)}>
                    {tq('questionAdmin.edit')}
                  </Button>
                  <Button
                    size="small"
                    component={RouterLink}
                    to={`/cursos/${code}/aula/foro/${q.id}`}
                  >
                    {t('manage.forum.viewInForum')}
                  </Button>
                  <Button size="small" color="error" onClick={() => handleDelete(q)}>
                    {tq('questionAdmin.delete')}
                  </Button>
                </Stack>
              </Stack>
            </Box>
          ))}
        </Stack>
      )}
    </Box>
  );
};

export default CourseAdminQuestions;
