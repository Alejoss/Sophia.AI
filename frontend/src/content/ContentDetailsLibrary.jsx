import React, { useState, useEffect, useContext } from 'react';
import { Link as RouterLink, useNavigate, useParams, useLocation, useNavigationType } from 'react-router-dom';
import { Card, Typography, Box, Button, Alert, Link } from '@mui/material';
import EditIcon from '@mui/icons-material/Edit';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import { useTranslation } from 'react-i18next';
import contentApi from '../api/contentApi';
import { AuthContext } from '../context/AuthContext';
import ContentReferences from './ContentReferences';
import ContentDisplay from './ContentDisplay';
import ContentTranscriptLink from './ContentTranscriptLink';
import ContentBitcoinAnchor from './ContentBitcoinAnchor';
import AddToLibraryModal from '../components/AddToLibraryModal';
import FileSuggestionUploadDialog from './FileSuggestionUploadDialog';
import ContentDetailSkeleton from '../components/ContentDetailSkeleton';
import { isSameLibraryDetail, safeInternalPath } from '../utils/urlUtils';

// ContentDisplay Mode: "detailed" - Full content detail view in library context
const ContentDetailsLibrary = () => {
    const { t } = useTranslation('content');
    const [content, setContent] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [references, setReferences] = useState(null);
    const [fileSuggestions, setFileSuggestions] = useState([]);
    const [suggestDialogOpen, setSuggestDialogOpen] = useState(false);
    const [suggestionError, setSuggestionError] = useState('');
    const [suggestionSuccess, setSuggestionSuccess] = useState('');
    const { contentId } = useParams();
    const navigate = useNavigate();
    const location = useLocation();
    const navigationType = useNavigationType();
    const { authState } = useContext(AuthContext);
    const currentUser = authState.user;

    useEffect(() => {
        let cancelled = false;

        const fetchData = async () => {
            setLoading(true);
            setError(null);
            setReferences(null);
            setFileSuggestions([]);

            try {
                const searchParams = new URLSearchParams(location.search);
                const context = searchParams.get('context') || 'library';
                const contextId = searchParams.get('id') || searchParams.get('userId') || currentUser?.id;

                const contentData = await contentApi.getContentDetails(contentId, context, contextId);
                if (cancelled) return;

                setContent(contentData);
                setLoading(false);

                contentApi.getContentReferences(contentId)
                    .then((referencesData) => {
                        if (!cancelled) setReferences(referencesData);
                    })
                    .catch((refErr) => {
                        console.warn('Error loading content references:', refErr);
                    });

                contentApi.listFileSuggestions(contentId)
                    .then((suggestions) => {
                        if (!cancelled) {
                            setFileSuggestions(Array.isArray(suggestions) ? suggestions : []);
                        }
                    })
                    .catch((listErr) => {
                        console.warn('Error loading file suggestions:', listErr);
                    });
            } catch (err) {
                if (cancelled) return;
                console.error('Error in ContentDetailsLibrary:', err);
                console.error('Error response:', err.response);
                setError(err.message);
                setLoading(false);
            }
        };

        fetchData();

        return () => {
            cancelled = true;
        };
    }, [contentId, location.search, currentUser]);

    if (loading) return <ContentDetailSkeleton />;
    if (error) return <div>Error: {error}</div>;
    if (!content) return <div>{t('detailsLibrary.notFound')}</div>;

    const profile = content.selected_profile;
    const isOwner = profile?.user && currentUser && parseInt(profile.user) === parseInt(currentUser.id);

    // Determine if we are viewing this content from the current user's own library context.
    const searchParams = new URLSearchParams(location.search);
    const contextParam = searchParams.get('context');
    const contextUserId = searchParams.get('id') || searchParams.get('userId');
    const isOwnLibraryView =
        contextParam === 'library' &&
        currentUser &&
        (
            !contextUserId || // when no user id is provided, the API call defaults to the current user
            parseInt(contextUserId) === parseInt(currentUser.id)
        );

    const isInUserLibrary = isOwner || isOwnLibraryView;

    const recordedOrigin = safeInternalPath(searchParams.get('from'))
        || safeInternalPath(typeof location.state?.from === 'string' ? location.state.from : null);
    const origin = recordedOrigin && !isSameLibraryDetail(recordedOrigin, contentId)
        ? recordedOrigin
        : null;
    // Same-tab clicks keep the previous page in history. A new tab (the
    // magnifying glass) has no history, so it records the origin in `from`.
    const canReturnInHistory = navigationType === 'PUSH' || navigationType === 'REPLACE';
    const returnsToOrigin = canReturnInHistory || Boolean(origin);

    const handleBack = () => {
        if (canReturnInHistory) {
            navigate(-1);
            return;
        }
        if (origin) {
            navigate(origin);
            return;
        }
        navigate('/content/library_user');
    };
    const isOriginalUploader = !!content?.is_original_uploader;
    const hasFileAvailable = !!(content?.has_file_available || content?.file_details?.file);
    const canSuggestFile = !!(content?.can_suggest_file && !hasFileAvailable);
    const pendingSuggestions = fileSuggestions.filter(s => s.status === 'PENDING');

    const refreshFileSuggestions = async () => {
        try {
            const suggestions = await contentApi.listFileSuggestions(contentId);
            setFileSuggestions(Array.isArray(suggestions) ? suggestions : []);
        } catch (err) {
            console.warn('Error refreshing file suggestions:', err);
        }
    };

    const refreshContentData = async () => {
        const searchParams = new URLSearchParams(location.search);
        const context = searchParams.get('context') || 'library';
        const contextId = searchParams.get('id') || searchParams.get('userId') || currentUser?.id;
        const updatedContent = await contentApi.getContentDetails(contentId, context, contextId);
        setContent(updatedContent);
    };

    const handleAcceptSuggestion = async (suggestionId) => {
        try {
            await contentApi.acceptFileSuggestion(suggestionId);
            await Promise.all([refreshFileSuggestions(), refreshContentData()]);
        } catch (err) {
            setSuggestionError(err?.response?.data?.error || t('detailsLibrary.acceptError'));
        }
    };

    const handleRejectSuggestion = async (suggestionId) => {
        try {
            await contentApi.rejectFileSuggestion(suggestionId, '');
            await refreshFileSuggestions();
        } catch (err) {
            setSuggestionError(err?.response?.data?.error || t('detailsLibrary.rejectError'));
        }
    };

    return (
        <Box sx={{ maxWidth: 800, margin: '0 auto', padding: 2 }}>
            <Link
                component={RouterLink}
                to="/como-funciona/archivo-y-preservacion"
                target="_blank"
                rel="noopener noreferrer"
                variant="caption"
                sx={{ display: 'inline-block', mb: 2 }}
            >
                {t('detailsLibrary.whyDownload')}
            </Link>
            {/* Action Buttons */}
            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 2, mb: 2 }}>
                {(returnsToOrigin || isInUserLibrary) && (
                    <Button
                        variant="outlined"
                        startIcon={<ArrowBackIcon />}
                        onClick={handleBack}
                    >
                        {returnsToOrigin ? t('actions.back') : t('detailsLibrary.goToLibrary')}
                    </Button>
                )}
                {isInUserLibrary ? (
                    <Button
                        variant="outlined"
                        startIcon={<EditIcon />}
                        onClick={() => navigate(`/content/${contentId}/edit`)}
                    >
                        {t('detailsLibrary.editProfile')}
                    </Button>
                ) : (
                    <AddToLibraryModal
                        content={content}
                        onSuccess={() => {}}
                        buttonProps={{
                            variant: 'outlined',
                            size: 'medium'
                        }}
                    />
                )}
            </Box>

            {suggestionError && (
                <Alert severity="error" sx={{ mb: 2 }}>
                    {suggestionError}
                </Alert>
            )}
            {suggestionSuccess && (
                <Alert severity="success" sx={{ mb: 2 }}>
                    {suggestionSuccess}
                </Alert>
            )}

            <Card sx={{ padding: 3 }}>
                {/* Content Display */}
                <ContentDisplay 
                    content={content}
                    variant="detailed"
                    showAuthor={true}
                    showSuggestFileButton={canSuggestFile}
                    onSuggestFile={() => {
                        setSuggestionError('');
                        setSuggestDialogOpen(true);
                    }}
                />

                <Typography
                    variant="caption"
                    color="text.secondary"
                    sx={{ display: "block", mt: 1 }}
                >
                    {t('detailsLibrary.editThumbnailLater')}
                </Typography>

                <ContentTranscriptLink contentId={contentId} context="library" />
                <ContentBitcoinAnchor contentId={contentId} />

                {/* Content References Section */}
                {references && (
                    <Box sx={{ mt: 4 }}>
                        <ContentReferences references={references} />
                    </Box>
                )}

                {isOriginalUploader && !hasFileAvailable && pendingSuggestions.length > 0 && (
                    <Box sx={{ mt: 3 }}>
                        <Typography variant="h6" gutterBottom>
                            {t('detailsLibrary.pendingSuggestions')}
                        </Typography>
                        {pendingSuggestions.map((suggestion) => (
                            <Box
                                key={suggestion.id}
                                sx={{
                                    p: 2,
                                    mb: 1,
                                    border: '1px solid',
                                    borderColor: 'divider',
                                    borderRadius: 1,
                                }}
                            >
                                <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
                                    {t('detailsLibrary.suggestedBy', {
                                        name: suggestion?.suggested_by?.username || t('common.userFallback'),
                                    })}
                                </Typography>
                                {suggestion?.message && (
                                    <Typography variant="body2" sx={{ mb: 1 }}>
                                        {suggestion.message}
                                    </Typography>
                                )}
                                <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
                                    {suggestion?.file && (
                                        <Button
                                            size="small"
                                            variant="outlined"
                                            onClick={() => window.open(suggestion.file, '_blank')}
                                        >
                                            {t('detailsLibrary.viewSuggestedFile')}
                                        </Button>
                                    )}
                                    <Button
                                        size="small"
                                        variant="contained"
                                        onClick={() => handleAcceptSuggestion(suggestion.id)}
                                    >
                                        {t('actions.accept')}
                                    </Button>
                                    <Button
                                        size="small"
                                        variant="outlined"
                                        color="error"
                                        onClick={() => handleRejectSuggestion(suggestion.id)}
                                    >
                                        {t('actions.reject')}
                                    </Button>
                                </Box>
                            </Box>
                        ))}
                    </Box>
                )}
            </Card>

            <FileSuggestionUploadDialog
                open={suggestDialogOpen}
                onClose={() => setSuggestDialogOpen(false)}
                contentId={contentId}
                onSuccess={async () => {
                    setSuggestionSuccess(t('fileSuggestion.sent'));
                    setSuggestionError('');
                    await refreshFileSuggestions();
                }}
            />
        </Box>
    );
};

export default ContentDetailsLibrary; 