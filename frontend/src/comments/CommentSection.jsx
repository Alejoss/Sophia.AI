import React, { useState, useEffect, useContext } from 'react';
import { useTranslation } from 'react-i18next';
import i18n from '../i18n';
import { useForm } from 'react-hook-form';
import * as yup from 'yup';
import { yupResolver } from '@hookform/resolvers/yup';
import {
    Box,
    Typography,
    TextField,
    Button,
    Paper,
    Divider,
    Alert,
    Snackbar,
    CircularProgress,
} from '@mui/material';
import { AuthContext } from '../context/AuthContext';
import commentsApi from '../api/commentsApi';
import { Comment } from './Comment';
import { applyApiErrorsToForm } from '../utils/apiFormErrors.js';

const commentSchema = yup.object({
    body: yup
        .string()
        .trim()
        .required(() => i18n.t('comments:validation.writeBeforePost')),
});

const CommentSection = ({
    topicId = null,
    contentId = null,
    knowledgePathId = null,
    discussionQuestionId = null,
    optionalContentId = null,
    club = null,
    course = null,
    dense = false,
    readOnly = false,
    hideComments = false,
    hideForm = false,
    hideFormNotice = null,
    suppressEmptyState = false,
    onAfterMutate = null,
    title,
    placeholder,
    submitLabel,
    emptyLabel,
    lockedEmptyLabel = null,
}) => {
    const { t } = useTranslation('comments');
    const resolvedTitle = title === undefined
        ? (optionalContentId ? t('section.optionalTitle') : t('section.title'))
        : title;
    const commentParams = {};
    if (club) commentParams.club = club;
    if (course) commentParams.course = course;
    const commentQuery = Object.keys(commentParams).length ? commentParams : undefined;
    const resolvedPlaceholder = placeholder === undefined ? t('section.placeholder') : placeholder;
    const resolvedSubmitLabel = submitLabel === undefined ? t('section.submit') : submitLabel;
    const resolvedEmptyLabel = emptyLabel === undefined ? t('section.empty') : emptyLabel;
    const [comments, setComments] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [generalError, setGeneralError] = useState('');
    const { authState } = useContext(AuthContext);

    const {
        register,
        handleSubmit,
        reset,
        setError: setFormError,
        formState: { errors, isSubmitting },
    } = useForm({
        resolver: yupResolver(commentSchema),
        defaultValues: { body: '' },
    });

    useEffect(() => {
        if (hideComments) {
            setComments([]);
            setLoading(false);
            return;
        }
        loadComments();
    }, [topicId, contentId, knowledgePathId, discussionQuestionId, optionalContentId, club, course, hideComments]);

    const loadComments = async () => {
        try {
            setLoading(true);
            let fetchedComments;

            if (optionalContentId) {
                fetchedComments = await commentsApi.getOptionalContentComments(optionalContentId, commentQuery);
            } else if (discussionQuestionId) {
                fetchedComments = await commentsApi.getDiscussionQuestionComments(discussionQuestionId);
            } else if (knowledgePathId) {
                fetchedComments = await commentsApi.getKnowledgePathComments(knowledgePathId);
            } else if (contentId) {
                fetchedComments = await commentsApi.getContentComments(topicId, contentId);
            } else if (topicId) {
                fetchedComments = await commentsApi.getTopicComments(topicId);
            } else {
                throw new Error('No valid comment context provided');
            }

            setComments(fetchedComments);
        } catch (err) {
            if (err.response?.status !== 404) {
                setError(t('section.loadFailed'));
            }
            setComments([]);
        } finally {
            setLoading(false);
        }
    };

    const notifyMutate = async () => {
        if (typeof onAfterMutate === 'function') {
            await onAfterMutate();
        }
    };

    const onSubmit = async ({ body }) => {
        if (!authState.user) {
            setError(t('section.loginToComment'));
            return;
        }

        setGeneralError('');

        try {
            if (optionalContentId) {
                await commentsApi.addOptionalContentComment(optionalContentId, body, commentQuery);
            } else if (discussionQuestionId) {
                await commentsApi.addDiscussionQuestionComment(discussionQuestionId, body);
            } else if (knowledgePathId) {
                await commentsApi.addKnowledgePathComment(knowledgePathId, body);
            } else if (contentId) {
                await commentsApi.addContentComment(topicId, contentId, body);
            } else if (topicId) {
                await commentsApi.addTopicComment(topicId, body);
            }

            reset({ body: '' });
            await notifyMutate();
            if (!hideComments) {
                await loadComments();
            }
        } catch (err) {
            const { generalError: parsed } = applyApiErrorsToForm(
                err,
                setFormError,
                t('section.addFailed'),
                { text: 'body', content: 'body' },
            );
            if (parsed) {
                setGeneralError(parsed);
            }
        }
    };

    const handleDeleteComment = async (commentId) => {
        try {
            await commentsApi.deleteComment(commentId);
            await notifyMutate();
            await loadComments();
        } catch {
            setError(t('section.deleteFailed'));
        }
    };

    const handleUpdateComment = async (commentId, body) => {
        try {
            await commentsApi.updateComment(commentId, body);
            await loadComments();
        } catch {
            setError(t('section.updateFailed'));
        }
    };

    const handleReplySubmit = async (parentId, body) => {
        if (!authState.user) {
            setError(t('section.loginToReply'));
            return;
        }

        try {
            await commentsApi.addCommentReply(parentId, body, commentQuery);
            await loadComments();
        } catch {
            setError(t('reply.addFailed'));
        }
    };

    if (loading && !hideComments) {
        if (suppressEmptyState) return null;
        return <Typography>{t('section.loading')}</Typography>;
    }

    const hasComments = comments.length > 0;
    const showComposer = authState.isAuthenticated && !readOnly && !hideForm;
    const errorSnackbar = (
        <Snackbar
            open={!!error}
            autoHideDuration={6000}
            onClose={() => setError(null)}
        >
            <Alert severity="error" onClose={() => setError(null)}>
                {error}
            </Alert>
        </Snackbar>
    );
    const composer = (
        <Box
            component="form"
            onSubmit={handleSubmit(onSubmit)}
            noValidate
            sx={{ mb: suppressEmptyState && !hasComments ? 0 : 3 }}
        >
            {generalError && (
                <Alert severity="error" sx={{ mb: 2 }}>
                    {generalError}
                </Alert>
            )}
            <TextField
                fullWidth
                multiline
                rows={suppressEmptyState ? 2 : 3}
                placeholder={resolvedPlaceholder}
                error={!!errors.body}
                helperText={errors.body?.message}
                disabled={isSubmitting}
                sx={{
                    '& .MuiOutlinedInput-root.MuiInputBase-multiline': {
                        padding: '12px 14px',
                    },
                    '& textarea': {
                        padding: 0,
                        backgroundColor: 'transparent !important',
                    },
                }}
                {...register('body')}
            />
            <Button
                type="submit"
                variant="contained"
                sx={{ mt: 1 }}
                disabled={isSubmitting}
                startIcon={isSubmitting ? <CircularProgress size={18} color="inherit" /> : null}
            >
                {isSubmitting ? t('section.submitting') : resolvedSubmitLabel}
            </Button>
        </Box>
    );
    const commentList = (
        <Box>
            {comments.map(comment => (
                <Comment
                    key={comment.id}
                    comment={comment}
                    depth={0}
                    allComments={comments}
                    setAllComments={setComments}
                    onReplySubmit={handleReplySubmit}
                    onEditComment={handleUpdateComment}
                    onDeleteComment={handleDeleteComment}
                />
            ))}
        </Box>
    );

    if (suppressEmptyState && !hasComments && !showComposer) {
        return error ? errorSnackbar : null;
    }

    if (suppressEmptyState && !hasComments) {
        return (
            <Box sx={{ mt: 1 }}>
                {composer}
                {errorSnackbar}
            </Box>
        );
    }

    return (
        <Paper
            variant={dense ? 'outlined' : 'elevation'}
            sx={{ p: dense ? 2 : 3, mt: dense ? 1.5 : 3 }}
        >
            {(!suppressEmptyState || hasComments) && (
                <Typography variant="h6" gutterBottom>
                    {resolvedTitle}
                </Typography>
            )}

            {showComposer ? composer : null}

            {!suppressEmptyState && authState.isAuthenticated && !readOnly && hideForm && hideFormNotice ? (
                <Alert severity="info" sx={{ mb: 2 }}>
                    {hideFormNotice}
                </Alert>
            ) : null}

            {!suppressEmptyState && !showComposer && readOnly ? (
                <Typography color="text.secondary" sx={{ mb: 2 }}>
                    {t('section.closed')}
                    {hideComments
                        ? t('section.closedHidden')
                        : t('section.closedReadable')}
                </Typography>
            ) : null}

            {!suppressEmptyState && !showComposer && !readOnly && !authState.isAuthenticated ? (
                <Typography color="text.secondary" sx={{ mb: 2 }}>
                    {t('section.loginPrompt')}
                </Typography>
            ) : null}

            {!suppressEmptyState && <Divider sx={{ my: 2 }} />}

            {hideComments ? (
                <Typography color="text.secondary">
                    {lockedEmptyLabel || t('section.lockedEmpty')}
                </Typography>
            ) : hasComments ? (
                commentList
            ) : (
                <Typography color="text.secondary">{resolvedEmptyLabel}</Typography>
            )}

            {errorSnackbar}
        </Paper>
    );
};

export default CommentSection;
