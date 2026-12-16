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
import knowledgePathsApi from '../api/knowledgePathsApi';
import CommentSection from '../comments/CommentSection';
import VoteComponent from '../votes/VoteComponent';
import { returnPathFromLocation, withReturnPath } from '../utils/urlUtils';

const OptionalContentList = ({
  pathId,
  nodeId,
  items,
  canReview,
  club,
  course,
}) => {
  const { t } = useTranslation('paths');
  const location = useLocation();
  const returnTo = returnPathFromLocation(location);
  const [rows, setRows] = useState(items || []);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState(null);

  useEffect(() => {
    setRows(items || []);
  }, [items]);

  if (!rows.length) {
    return null;
  }

  const access = { club, course };

  const patchRow = (id, patch) => {
    setRows((current) => current.map((row) => (
      row.id === id ? { ...row, ...patch } : row
    )));
  };

  const toggleReviewed = async (row) => {
    setError('');
    setBusyId(row.id);
    try {
      const result = await knowledgePathsApi.setOptionalContentReviewed(
        pathId,
        nodeId,
        row.id,
        !row.reviewed,
        access,
      );
      patchRow(row.id, { reviewed: result.reviewed });
    } catch (err) {
      setError(err?.response?.data?.error || err?.response?.data?.detail || t('optionalContent.reviewError'));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <Box sx={{ mt: 4 }}>
      <Typography variant="h6" sx={{ fontWeight: 650 }}>{t('optionalContent.title')}</Typography>
      <Typography variant="body2" color="text.secondary">
        {t('optionalContent.studentHint')}
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5, mb: 1 }}>
        {t('optionalContent.commentHint')}
      </Typography>
      {error && <Alert severity="error" sx={{ mb: 1 }}>{error}</Alert>}
      {!canReview && (
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
          {t('optionalContent.loginToReview')}
        </Typography>
      )}
      {rows.map((row) => {
        const external = row.kind === 'external';
        const rawHref = row.href || (external ? row.url : `/content/${row.content_id}/library`);
        const href = external ? rawHref : withReturnPath(rawHref, returnTo);
        return (
          <Box key={row.id} sx={{ py: 1.5, borderTop: 1, borderColor: 'divider' }}>
            <Stack
              direction={{ xs: 'column', sm: 'row' }}
              spacing={1}
              alignItems={{ sm: 'center' }}
              justifyContent="space-between"
            >
              {external ? (
                <Link href={href} target="_blank" rel="noopener noreferrer" sx={{ fontWeight: 600 }}>
                  {row.title}
                </Link>
              ) : (
                <Link component={RouterLink} to={href} sx={{ fontWeight: 600 }}>
                  {row.title}
                </Link>
              )}
              <FormControlLabel
                control={(
                  <Checkbox
                    checked={Boolean(row.reviewed)}
                    onChange={() => toggleReviewed(row)}
                    disabled={!canReview || busyId === row.id}
                  />
                )}
                label={t('optionalContent.reviewed')}
              />
            </Stack>
            <Box sx={{ pl: { sm: 0.5 } }}>
              <VoteComponent
                type="optional_content"
                ids={{ itemId: row.id, club, course }}
                initialVoteCount={Number(row.vote_count) || 0}
                initialUserVote={Number(row.user_vote) || 0}
              />
              <CommentSection
                optionalContentId={row.id}
                club={club}
                course={course}
                dense
                suppressEmptyState
                hideForm={canReview && !row.reviewed}
                hideFormNotice={t('optionalContent.reviewBeforeComment')}
              />
            </Box>
          </Box>
        );
      })}
    </Box>
  );
};

export default OptionalContentList;
