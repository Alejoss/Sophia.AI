import React, { useEffect, useState } from 'react';
import { Link as RouterLink, useLocation } from 'react-router-dom';
import {
  Alert,
  Box,
  Checkbox,
  FormControlLabel,
  Link,
  Stack,
  Typography,
} from '@mui/material';
import { useTranslation } from 'react-i18next';
import knowledgePathsApi from '../../api/knowledgePathsApi';
import CommentSection from '../../comments/CommentSection';
import VoteComponent from '../../votes/VoteComponent';
import { CLUB_ACCENT, CLUB_NESTED_FIELDS_SX } from '../../bookClubs/clubTheme';
import { returnPathFromLocation, withReturnPath } from '../../utils/urlUtils';

const groupByMission = (items) => {
  const groups = [];
  const indexByNode = new Map();
  (items || []).forEach((item) => {
    const key = item.node_id;
    if (!indexByNode.has(key)) {
      indexByNode.set(key, groups.length);
      groups.push({
        nodeId: item.node_id,
        nodeOrder: item.node_order,
        nodeTitle: item.node_title,
        items: [],
      });
    }
    groups[indexByNode.get(key)].items.push(item);
  });
  return groups;
};

const CourseAulaOptionalMissions = ({
  pathId,
  course,
  items,
}) => {
  const { t } = useTranslation('courses');
  const location = useLocation();
  const returnTo = returnPathFromLocation(location);
  const { t: tPaths } = useTranslation('paths');
  const [rows, setRows] = useState(items || []);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState(null);

  useEffect(() => {
    setRows(items || []);
  }, [items]);

  const patchRow = (id, patch) => {
    setRows((current) => current.map((row) => (
      row.id === id ? { ...row, ...patch } : row
    )));
  };

  const toggleReviewed = async (row) => {
    if (!pathId || !row.node_id) return;
    setError('');
    setBusyId(row.id);
    try {
      const result = await knowledgePathsApi.setOptionalContentReviewed(
        pathId,
        row.node_id,
        row.id,
        !row.reviewed,
        { course },
      );
      patchRow(row.id, { reviewed: result.reviewed });
    } catch (err) {
      setError(err?.response?.data?.error || err?.response?.data?.detail || tPaths('optionalContent.reviewError'));
    } finally {
      setBusyId(null);
    }
  };

  const groups = groupByMission(rows);

  return (
    <Stack spacing={2} sx={{ pt: 1, borderTop: '1px solid rgba(255,255,255,0.08)' }}>
      <Box>
        <Typography variant="h5" sx={{ fontWeight: 700, mb: 1 }}>{t('aula.optionalTitle')}</Typography>
        <Typography sx={{ color: 'rgba(255,255,255,0.65)' }}>{t('aula.optionalIntro')}</Typography>
        <Typography variant="body2" sx={{ color: 'rgba(255,255,255,0.5)', mt: 0.5 }}>
          {t('aula.optionalCommentHint')}
        </Typography>
      </Box>
      {error && <Alert severity="error">{error}</Alert>}
      {groups.length === 0 ? (
        <Typography sx={{ color: 'rgba(255,255,255,0.65)' }}>{t('aula.optionalEmpty')}</Typography>
      ) : groups.map((group) => (
        <Stack key={group.nodeId} spacing={1.5}>
          <Typography variant="overline" sx={{ color: CLUB_ACCENT, fontWeight: 700 }}>
            {t('aula.optionalFromMission', { order: group.nodeOrder, title: group.nodeTitle })}
          </Typography>
          {group.items.map((row) => {
            const external = row.kind === 'external' || /^https?:\/\//i.test(row.href || row.url || '');
            const rawHref = row.href || row.url || (row.content_id ? `/content/${row.content_id}/library` : '');
            const href = external ? rawHref : withReturnPath(rawHref, returnTo);
            return (
              <Box
                key={row.id}
                sx={{
                  p: 2,
                  border: '1px solid rgba(255,255,255,0.1)',
                  borderRadius: 1,
                  ...CLUB_NESTED_FIELDS_SX,
                }}
              >
                <Stack
                  direction="row"
                  spacing={1}
                  alignItems="center"
                  justifyContent="space-between"
                  flexWrap="wrap"
                  useFlexGap
                >
                  <Stack
                    direction="row"
                    spacing={0.5}
                    alignItems="center"
                    sx={{ minWidth: 0, flex: 1 }}
                  >
                    {external ? (
                      <Link href={href} target="_blank" rel="noopener noreferrer" sx={{ color: '#fff', fontWeight: 650, minWidth: 0 }}>
                        {row.title}
                      </Link>
                    ) : (
                      <Link
                        component={RouterLink}
                        to={course ? `${href}${href.includes('?') ? '&' : '?'}course=${encodeURIComponent(course)}` : href}
                        sx={{ color: '#fff', fontWeight: 650, minWidth: 0 }}
                      >
                        {row.title}
                      </Link>
                    )}
                    <Box sx={{ flexShrink: 0 }}>
                      <VoteComponent
                        compact
                        type="optional_content"
                        ids={{ itemId: row.id, course }}
                        initialVoteCount={Number(row.vote_count) || 0}
                        initialUserVote={Number(row.user_vote) || 0}
                      />
                    </Box>
                  </Stack>
                  <FormControlLabel
                    control={(
                      <Checkbox
                        checked={Boolean(row.reviewed)}
                        onChange={() => toggleReviewed(row)}
                        disabled={!pathId || busyId === row.id}
                        sx={{ color: 'rgba(255,255,255,0.7)', '&.Mui-checked': { color: CLUB_ACCENT } }}
                      />
                    )}
                    label={tPaths('optionalContent.reviewed')}
                    sx={{ color: 'rgba(255,255,255,0.85)', mr: 0, flexShrink: 0 }}
                  />
                </Stack>
                <CommentSection
                  optionalContentId={row.id}
                  course={course}
                  dense
                  suppressEmptyState
                  hideForm={!row.reviewed}
                  hideFormNotice={tPaths('optionalContent.reviewBeforeComment')}
                />
              </Box>
            );
          })}
        </Stack>
      ))}
    </Stack>
  );
};

export default CourseAulaOptionalMissions;
