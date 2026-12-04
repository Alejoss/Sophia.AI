import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link as RouterLink, useNavigate } from 'react-router-dom';
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  FormControl,
  InputLabel,
  MenuItem,
  Select,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import CommentSection from '../comments/CommentSection';
import {
  CLUB_ACCENT,
  CLUB_ACCENT_HOVER,
  CLUB_BG,
  CLUB_NESTED_FIELDS_SX,
  CLUB_TEXT_FIELD_SX,
} from '../bookClubs/clubTheme';

const CLUB_SELECT_SX = {
  color: '#fff',
  bgcolor: 'rgba(255,255,255,0.06)',
  '.MuiOutlinedInput-notchedOutline': { borderColor: 'rgba(255,255,255,0.28)' },
  '&:hover .MuiOutlinedInput-notchedOutline': { borderColor: 'rgba(255,255,255,0.45)' },
  '&.Mui-focused .MuiOutlinedInput-notchedOutline': { borderColor: CLUB_ACCENT },
  '.MuiSvgIcon-root': { color: 'rgba(255,255,255,0.7)' },
};

const accessRuleLabel = (t, question) => {
  if (question.node_access === 'first_n') {
    return t('forum.ruleFirst', { count: question.required_completed_nodes });
  }
  if (question.node_access === 'all') {
    return t('forum.ruleAll');
  }
  return '';
};

const lockedMessage = (t, question) => {
  const gate = question?.node_gate;
  if (!gate?.locked) return '';
  if (!gate.required) return t('forum.lockedUntilMissions');
  const key = question.node_access === 'all' ? 'forum.lockedAll' : 'forum.lockedFirst';
  return t(key, { completed: gate.completed, required: gate.required });
};

export const GuidedForumList = ({
  canManage,
  loadQuestions,
  createQuestion,
  questionPath,
  nextNodeId = null,
  reloadParent,
  showNodeAccess = false,
  pathNodeTotal = null,
}) => {
  const { t } = useTranslation('bookClubs');
  const navigate = useNavigate();
  const [questions, setQuestions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [newQuestion, setNewQuestion] = useState('');
  const [creating, setCreating] = useState(false);
  const [nodeAccess, setNodeAccess] = useState('everyone');
  const [requiredNodes, setRequiredNodes] = useState('5');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await loadQuestions();
      setQuestions(Array.isArray(data) ? data : []);
      setError('');
    } catch (err) {
      setError(err?.response?.data?.detail || t('errors.loadQuestions'));
    } finally {
      setLoading(false);
    }
  }, [loadQuestions, t]);

  useEffect(() => {
    load();
  }, [load]);

  const handleCreate = async () => {
    if (!newQuestion.trim()) return;
    let requiredCount = null;
    if (showNodeAccess && nodeAccess === 'first_n') {
      requiredCount = Number(requiredNodes);
      if (!Number.isInteger(requiredCount) || requiredCount < 1) {
        setError(t('forum.accessCountInvalid'));
        return;
      }
    }
    setCreating(true);
    try {
      await createQuestion(newQuestion.trim(), {
        order: (questions?.length || 0) + 1,
        node: nextNodeId || null,
        node_access: showNodeAccess ? nodeAccess : 'everyone',
        required_completed_nodes: showNodeAccess && nodeAccess === 'first_n' ? requiredCount : null,
      });
      setNewQuestion('');
      setNodeAccess('everyone');
      setRequiredNodes('5');
      await load();
      if (reloadParent) await reloadParent();
    } catch (err) {
      const data = err?.response?.data;
      setError(
        data?.required_completed_nodes?.[0]
        || data?.detail
        || t('errors.createQuestion'),
      );
    } finally {
      setCreating(false);
    }
  };

  const open = questions.filter((q) => q.status === 'open' || q.effective_status === 'open');
  const past = questions.filter((q) => q.status === 'closed' || q.effective_status === 'closed');
  const drafts = questions.filter((q) => q.status === 'draft');

  if (loading) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', py: 6 }}>
        <CircularProgress sx={{ color: CLUB_ACCENT }} />
      </Box>
    );
  }

  const renderGroup = (title, items) => (
    <Box sx={{ mb: 4 }}>
      <Typography variant="h6" sx={{ mb: 2, fontWeight: 600 }}>
        {title}
      </Typography>
      {!items.length ? (
        <Typography sx={{ color: 'rgba(255,255,255,0.6)' }}>{t('forum.noneYet')}</Typography>
      ) : (
        <Stack spacing={2}>
          {items.map((q) => (
            <Box
              key={q.id}
              onClick={() => navigate(questionPath(q))}
              sx={{
                cursor: 'pointer',
                p: 2,
                borderRadius: 1,
                border: '1px solid rgba(255,255,255,0.1)',
                '&:hover': { borderColor: CLUB_ACCENT },
              }}
            >
              {q.mission_label && (
                <Typography variant="caption" sx={{ color: CLUB_ACCENT, fontWeight: 600 }}>
                  {t('forum.afterMission', { label: q.mission_label })}
                </Typography>
              )}
              <Typography sx={{ fontWeight: 500 }}>{q.body}</Typography>
              {accessRuleLabel(t, q) && (
                <Typography variant="caption" sx={{ display: 'block', color: 'rgba(255,255,255,0.55)', mt: 0.5 }}>
                  {accessRuleLabel(t, q)}
                </Typography>
              )}
              {q.node_gate?.locked && (
                <Typography variant="body2" sx={{ color: CLUB_ACCENT, mt: 0.75 }}>
                  {lockedMessage(t, q)}
                </Typography>
              )}
              <Stack direction="row" spacing={1} sx={{ mt: 1 }}>
                <Chip
                  size="small"
                  label={
                    t(`questionStatus.${q.effective_status || q.status}`, {
                      defaultValue: q.effective_status || q.status,
                    })
                  }
                  sx={{ bgcolor: 'rgba(255,107,53,0.15)', color: CLUB_ACCENT }}
                />
                {q.can_see_answers && q.answer_count != null && (
                  <Typography variant="caption" sx={{ color: 'rgba(255,255,255,0.5)', alignSelf: 'center' }}>
                    {t('overview.answers', { count: q.answer_count })}
                  </Typography>
                )}
                {!q.node_gate?.locked && !q.can_see_answers && q.effective_status !== 'draft' && q.status !== 'draft' && (
                  <Typography variant="caption" sx={{ color: 'rgba(255,255,255,0.45)', alignSelf: 'center' }}>
                    {t('forum.answerToSee')}
                  </Typography>
                )}
              </Stack>
            </Box>
          ))}
        </Stack>
      )}
    </Box>
  );

  return (
    <Box>
      <Typography variant="h5" sx={{ fontWeight: 700, mb: 1 }}>
        {t('forum.title')}
      </Typography>
      <Typography sx={{ color: 'rgba(255,255,255,0.65)', mb: 3 }}>
        {t('forum.intro')}
      </Typography>
      {error && (
        <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError('')}>
          {error}
        </Alert>
      )}

      {canManage && (
        <Box
          sx={{
            mb: 4,
            p: 2.5,
            border: '1px solid rgba(255,107,53,0.35)',
            borderRadius: 1,
            bgcolor: 'rgba(255,107,53,0.05)',
          }}
        >
          <Typography variant="subtitle2" sx={{ mb: 1, color: 'rgba(255,255,255,0.9)' }}>
            {t('forum.startStaff')}
          </Typography>
          <TextField
            fullWidth
            multiline
            minRows={2}
            value={newQuestion}
            onChange={(e) => setNewQuestion(e.target.value)}
            placeholder={t('forum.placeholder')}
            sx={{ mb: 1.5, ...CLUB_TEXT_FIELD_SX }}
          />
          {showNodeAccess && (
            <Stack spacing={1.5} sx={{ mb: 1.5 }}>
              <FormControl fullWidth>
                <InputLabel id="forum-node-access" sx={{ color: 'rgba(255,255,255,0.65)', '&.Mui-focused': { color: CLUB_ACCENT }, '&.MuiInputLabel-shrink': { bgcolor: CLUB_BG, px: 0.75 } }}>
                  {t('forum.accessLabel')}
                </InputLabel>
                <Select
                  labelId="forum-node-access"
                  label={t('forum.accessLabel')}
                  value={nodeAccess}
                  onChange={(event) => setNodeAccess(event.target.value)}
                  sx={CLUB_SELECT_SX}
                >
                  <MenuItem value="everyone">{t('forum.accessEveryone')}</MenuItem>
                  <MenuItem value="first_n">{t('forum.accessFirst')}</MenuItem>
                  <MenuItem value="all">{t('forum.accessAll')}</MenuItem>
                </Select>
              </FormControl>
              {nodeAccess === 'first_n' && (
                <TextField
                  type="number"
                  label={t('forum.accessCount')}
                  value={requiredNodes}
                  onChange={(event) => setRequiredNodes(event.target.value)}
                  inputProps={{ min: 1, step: 1 }}
                  helperText={
                    pathNodeTotal
                      ? t('forum.accessCountHelp', { total: pathNodeTotal, count: Number(requiredNodes) || 0 })
                      : t('forum.accessCountHelpNoTotal')
                  }
                  sx={CLUB_TEXT_FIELD_SX}
                />
              )}
              {nodeAccess === 'all' && (
                <Typography variant="caption" sx={{ color: 'rgba(255,255,255,0.55)' }}>
                  {pathNodeTotal
                    ? t('forum.accessAllHelp', { total: pathNodeTotal })
                    : t('forum.accessAllHelpNoTotal')}
                </Typography>
              )}
            </Stack>
          )}
          <Button
            variant="contained"
            disabled={creating || !newQuestion.trim()}
            onClick={handleCreate}
            sx={{ bgcolor: CLUB_ACCENT, '&:hover': { bgcolor: CLUB_ACCENT_HOVER } }}
          >
            {t('forum.openQuestion')}
          </Button>
        </Box>
      )}

      {renderGroup(t('forum.openGroup'), open)}
      {drafts.length > 0 && renderGroup(t('forum.drafts'), drafts)}
      {renderGroup(t('forum.past'), past)}
    </Box>
  );
};

export const GuidedForumQuestion = ({
  questionId,
  canParticipate,
  loadQuestion,
  updateQuestion,
  listPath,
  accountUrl = null,
}) => {
  const { t } = useTranslation('bookClubs');
  const [question, setQuestion] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [updating, setUpdating] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await loadQuestion();
      setQuestion(data);
    } catch (err) {
      setError(err?.response?.data?.detail || t('errors.loadQuestion'));
      setQuestion(null);
    } finally {
      setLoading(false);
    }
  }, [loadQuestion, t]);

  useEffect(() => {
    load();
  }, [load]);

  const setStatus = async (status) => {
    setUpdating(true);
    try {
      const data = await updateQuestion(status);
      setQuestion(data);
    } catch (err) {
      setError(err?.response?.data?.detail || t('errors.updateQuestion'));
    } finally {
      setUpdating(false);
    }
  };

  if (loading) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', py: 6 }}>
        <CircularProgress sx={{ color: CLUB_ACCENT }} />
      </Box>
    );
  }

  if (error && !question) {
    return <Alert severity="error">{error}</Alert>;
  }

  const gateLocked = Boolean(question.node_gate?.locked);
  const canAnswer = Boolean(question.can_answer && canParticipate && !gateLocked);
  const canSeeAnswers = Boolean(question.can_see_answers && !gateLocked);
  const closed = question.status === 'closed' || question.effective_status === 'closed';

  return (
    <Box>
      <Stack
        direction="row"
        alignItems="flex-start"
        justifyContent="space-between"
        spacing={2}
        sx={{ mb: 2 }}
      >
        <Button
          component={RouterLink}
          to={listPath}
          sx={{ color: CLUB_ACCENT, px: 0, minWidth: 0, flexShrink: 0 }}
        >
          {t('forum.allQuestions')}
        </Button>
        {question.mission_label && (
          <Typography
            variant="overline"
            sx={{
              color: CLUB_ACCENT,
              fontWeight: 700,
              textAlign: 'right',
              lineHeight: 1.4,
              pt: 0.75,
            }}
          >
            {t('forum.afterMission', { label: question.mission_label })}
          </Typography>
        )}
      </Stack>

      {error && (
        <Alert severity="warning" sx={{ mb: 2 }} onClose={() => setError('')}>
          {error}
        </Alert>
      )}

      {!canParticipate && accountUrl && (
        <Alert
          severity="info"
          sx={{ mb: 2, bgcolor: 'rgba(255,107,53,0.1)', color: '#fff' }}
          action={
            <Button component={RouterLink} to={accountUrl} sx={{ color: CLUB_ACCENT, fontWeight: 700 }}>
              {t('createAccount')}
            </Button>
          }
        >
          {t('forum.readOnly')}
        </Alert>
      )}

      {gateLocked && (
        <Alert severity="info" sx={{ mb: 2, bgcolor: 'rgba(255,107,53,0.1)', color: '#fff' }}>
          {lockedMessage(t, question)}
        </Alert>
      )}

      {canParticipate && !canSeeAnswers && canAnswer && (
        <Alert severity="info" sx={{ mb: 2, bgcolor: 'rgba(255,107,53,0.1)', color: '#fff' }}>
          {t('forum.postToUnlock')}
        </Alert>
      )}

      <Typography variant="h4" component="h1" sx={{ fontWeight: 700, mb: 1 }}>
        {question.body}
      </Typography>
      <Stack direction="row" spacing={1} sx={{ mb: 3 }} flexWrap="wrap" useFlexGap>
        <Chip
          label={
            t(`questionStatus.${question.effective_status || question.status}`, {
              defaultValue: question.effective_status || question.status,
            })
          }
          size="small"
          sx={{ bgcolor: 'rgba(255,107,53,0.2)', color: CLUB_ACCENT }}
        />
        {accessRuleLabel(t, question) && (
          <Chip
            label={accessRuleLabel(t, question)}
            size="small"
            variant="outlined"
            sx={{ borderColor: 'rgba(255,255,255,0.25)', color: 'rgba(255,255,255,0.8)' }}
          />
        )}
        {canSeeAnswers && question.answer_count != null && (
          <Chip
            label={t('overview.answers', { count: question.answer_count })}
            size="small"
            variant="outlined"
            sx={{ borderColor: 'rgba(255,255,255,0.25)', color: 'rgba(255,255,255,0.8)' }}
          />
        )}
      </Stack>

      {question.can_manage && (
        <Stack direction="row" spacing={1} sx={{ mb: 3 }}>
          {question.status !== 'open' && (
            <Button
              size="small"
              variant="contained"
              disabled={updating}
              onClick={() => setStatus('open')}
              sx={{ bgcolor: CLUB_ACCENT }}
            >
              {t('forum.open')}
            </Button>
          )}
          {question.status === 'open' && (
            <Button
              size="small"
              variant="outlined"
              disabled={updating}
              onClick={() => setStatus('closed')}
              sx={{ borderColor: CLUB_ACCENT, color: CLUB_ACCENT }}
            >
              {t('forum.closeThread')}
            </Button>
          )}
        </Stack>
      )}

      <Box
        sx={{
          '& .MuiPaper-root': {
            bgcolor: 'rgba(255,255,255,0.04)',
            color: '#fff',
            backgroundImage: 'none',
          },
          '& .MuiTypography-root': { color: 'inherit' },
          '& .MuiAlert-root': {
            bgcolor: 'rgba(255,255,255,0.06)',
            color: 'rgba(255,255,255,0.9)',
          },
          ...CLUB_NESTED_FIELDS_SX,
        }}
      >
        {!gateLocked && (
        <CommentSection
          discussionQuestionId={Number(questionId)}
          readOnly={!canAnswer || closed}
          hideComments={!canSeeAnswers}
          hideForm={Boolean(question.has_answered)}
          hideFormNotice={t('forum.alreadyPosted')}
          onAfterMutate={load}
          title={t('forum.answersTitle')}
          placeholder={t('forum.answerPlaceholder')}
          submitLabel={t('forum.publish')}
          emptyLabel={t('forum.emptyAnswers')}
          lockedEmptyLabel={t('forum.lockedEmpty')}
        />
        )}
      </Box>
    </Box>
  );
};
