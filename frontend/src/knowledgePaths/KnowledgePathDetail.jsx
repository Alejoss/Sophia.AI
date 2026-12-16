import React, { useState, useEffect, useContext } from 'react';
import { useParams, Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Avatar,
  Container,
  Paper,
  Box,
  Typography,
  Button,
  Chip,
  LinearProgress,
  Card,
  CardContent,
  Alert,
  AlertTitle,
  Stack,
  Divider,
  IconButton,
  Tooltip,
  CircularProgress,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  TextField,
} from '@mui/material';
import {
  Lock,
  LockOpen,
  CheckCircle,
  Edit,
  School,
  Description,
  ArrowForward,
  NotificationsActive,
  Payments,
} from '@mui/icons-material';
import knowledgePathsApi from '../api/knowledgePathsApi';
import { EstimatedDurationChip, EstimatedDurationText } from './EstimatedDuration';
import certificatesApi from '../api/certificatesApi';
import commentsApi from '../api/commentsApi';
import { AuthContext } from '../context/AuthContext';
import useAuthErrorHandler, { AUTH_ERROR_STRATEGY } from '../hooks/useAuthErrorHandler';
import CommentSection from '../comments/CommentSection';
import VoteComponent from '../votes/VoteComponent';
import BookmarkButton from '../bookmarks/BookmarkButton';
import KnowledgePathDetailSkeleton from '../components/KnowledgePathDetailSkeleton';
import BookClubReturnLink from '../bookClubs/BookClubReturnLink';
import CourseReturnLink from '../courses/CourseReturnLink';
import LinkedBookClubBanner from '../bookClubs/LinkedBookClubBanner';
import PathCheckout from '../payments/adapters/PathCheckout';
import { useDateLocales } from '../hooks/useDateLocales';

// TODO: Add a progress bar to the knowledge path detail page
const KnowledgePathDetail = () => {
  const { t } = useTranslation('paths');
  const { intl } = useDateLocales();
  const { pathId } = useParams();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  // Book-club context: propagate ?club=<slug> into node links so members
  // keep the "back to club" navigation while working through missions.
  const clubSlug = searchParams.get('club');
  const courseCode = searchParams.get('course');
  const experienceParams = new URLSearchParams();
  if (clubSlug) experienceParams.set('club', clubSlug);
  if (courseCode) experienceParams.set('course', courseCode);
  const experienceQS = experienceParams.toString() ? `?${experienceParams.toString()}` : '';
  const { authState } = useContext(AuthContext);
  const { handleAuthError, getErrorMessage } = useAuthErrorHandler({
    strategy: AUTH_ERROR_STRATEGY.REDIRECT,
  });
  const user = authState.user;
  const [knowledgePath, setKnowledgePath] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [errorDetails, setErrorDetails] = useState(null);
  const [isCreator, setIsCreator] = useState(false);
  const [comments, setComments] = useState([]);
  const [newComment, setNewComment] = useState('');
  const [hasCompleted, setHasCompleted] = useState(false);
  const [requestingCertificate, setRequestingCertificate] = useState(false);
  const [certificateRequested, setCertificateRequested] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [requestNote, setRequestNote] = useState('');
  const [certificateStatus, setCertificateStatus] = useState(null);
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [pendingRequests, setPendingRequests] = useState(0);
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [pathPurchaseId, setPathPurchaseId] = useState(null);
  const [purchaseLoading, setPurchaseLoading] = useState(false);
  const [purchaseError, setPurchaseError] = useState(null);
  useEffect(() => {
    let cancelled = false;

    const loadSecondaryData = async (data) => {
      if (user?.username === data.author) {
        try {
          const requestsData = await certificatesApi.getKnowledgePathCertificateRequests(pathId);
          if (!cancelled) setPendingRequests(requestsData.count);
        } catch (error) {
          console.error('Error fetching pending certificate requests:', error);
        }
      }

      if (data.progress?.is_completed) {
        try {
          const commentsData = await commentsApi.getKnowledgePathComments(pathId);
          if (!cancelled) setComments(commentsData);
        } catch (error) {
          console.error('Error fetching knowledge path comments:', error);
        }

        try {
          const statusData = await certificatesApi.getCertificateRequestStatus(pathId);
          if (!cancelled) setCertificateStatus(statusData);
        } catch (error) {
          console.error('Error fetching certificate status:', error);
        }
      }

      if (!cancelled) setLoadingStatus(false);
    };

    const fetchKnowledgePath = async () => {
      setLoading(true);
      setLoadingStatus(true);
      setError(null);

      try {
        const data = await knowledgePathsApi.getKnowledgePath(pathId, { club: clubSlug, course: courseCode });
        if (cancelled) return;

        setKnowledgePath(data);
        setIsCreator(user?.username === data.author);
        setHasCompleted(data.progress?.is_completed || false);
        setPathPurchaseId(data.user_purchase_id || null);
        setLoading(false);

        await loadSecondaryData(data);
      } catch (err) {
        if (cancelled) return;
        if (handleAuthError(err).handled) {
          return;
        }
        setError(getErrorMessage(err, t('common.loadPathError')));
        setLoading(false);
        setLoadingStatus(false);
      }
    };

    fetchKnowledgePath();

    return () => {
      cancelled = true;
    };
  }, [pathId, clubSlug, courseCode, user?.username, authState.isAuthenticated, authState.user, handleAuthError, getErrorMessage, t]);

  const handleAddComment = async (e) => {
    e.preventDefault();
    if (!newComment.trim()) return;

    try {
      const response = await commentsApi.addKnowledgePathComment(pathId, newComment);
      setComments([...comments, response]);
      setNewComment('');
    } catch (err) {
      console.error('Failed to add comment:', err);
    }
  };

  const handleOpenModal = () => {
    setIsModalOpen(true);
  };

  const handleCloseModal = () => {
    setIsModalOpen(false);
    setRequestNote('');
  };

  const handleRequestCertificate = async () => {
    try {
      setRequestingCertificate(true);
      setError(null);
      setErrorDetails(null);
      await certificatesApi.requestCertificate(pathId, { notes: requestNote });
      setCertificateRequested(true);
      const statusData = await certificatesApi.getCertificateRequestStatus(pathId);
      setCertificateStatus(statusData);
      handleCloseModal();
    } catch (error) {
      console.error('Error requesting certificate:', error);
      const errorMessage = error.response?.data?.error || t('detail.requestError');
      const errorDetails = error.response?.data?.details || error.message;
      setError(errorMessage);
      setErrorDetails(errorDetails);
    } finally {
      setRequestingCertificate(false);
    }
  };

  const handleCancelRequest = async () => {
    try {
      setRequestingCertificate(true);
      setError(null);
      setErrorDetails(null);
      await certificatesApi.cancelCertificateRequest(certificateStatus.certificate_request.id);
      const statusData = await certificatesApi.getCertificateRequestStatus(pathId);
      setCertificateStatus(statusData);
    } catch (error) {
      console.error('Error cancelling certificate request:', error);
      const errorMessage = error.response?.data?.error || t('detail.cancelError');
      const errorDetails = error.response?.data?.details || error.message;
      setError(errorMessage);
      setErrorDetails(errorDetails);
    } finally {
      setRequestingCertificate(false);
    }
  };

  const handleAcceptRejectedRequest = async () => {
    try {
      setRequestingCertificate(true);
      setError(null);
      setErrorDetails(null);
      await certificatesApi.approveCertificateRequest(certificateStatus.certificate_request.id);
      const statusData = await certificatesApi.getCertificateRequestStatus(pathId);
      setCertificateStatus(statusData);
    } catch (error) {
      console.error('Error accepting certificate request:', error);
      const errorMessage = error.response?.data?.error || t('detail.acceptError');
      const errorDetails = error.response?.data?.details || error.message;
      setError(errorMessage);
      setErrorDetails(errorDetails);
    } finally {
      setRequestingCertificate(false);
    }
  };

  const handleStartPurchase = async () => {
    if (!authState.isAuthenticated) {
      navigate('/login');
      return;
    }
    try {
      setPurchaseLoading(true);
      setPurchaseError(null);
      const purchase = await knowledgePathsApi.createOrGetPurchase(pathId);
      setPathPurchaseId(purchase.id);
      if (purchase.is_paid || purchase.payment_status === 'PAID') {
        const data = await knowledgePathsApi.getKnowledgePath(pathId, { club: clubSlug, course: courseCode });
        setKnowledgePath(data);
        return;
      }
      setShowPaymentModal(true);
    } catch (err) {
      setPurchaseError(
        err?.response?.data?.error || err?.error || t('detail.purchaseError'),
      );
    } finally {
      setPurchaseLoading(false);
    }
  };

  const handlePaymentComplete = async () => {
    try {
      const data = await knowledgePathsApi.getKnowledgePath(pathId, { club: clubSlug, course: courseCode });
      setKnowledgePath(data);
      setPathPurchaseId(data.user_purchase_id || pathPurchaseId);
      setShowPaymentModal(false);
    } catch (err) {
      console.error('Error refreshing path after payment:', err);
    }
  };

  const needsPurchase = Boolean(
    knowledgePath?.is_paid_path && !knowledgePath?.user_has_access && !isCreator && !clubSlug && !courseCode,
  );

  const handleViewCertificateRequests = () => {
    navigate('/profiles/certificate-requests');
  };

  const renderCertificateStatus = () => {
    if (!hasCompleted) return null;

    const hasExistingRequest = Boolean(
      certificateStatus?.has_certificate || certificateStatus?.certificate_request
    );
    const certificatesEnabled = Boolean(knowledgePath?.certificates_enabled);

    // Hide entirely when certificates are off and the learner has no prior request/status.
    if (!certificatesEnabled && !hasExistingRequest) return null;

    // If there's an approved request, treat it as having a certificate
    if (certificateStatus?.certificate_request?.status === 'APPROVED' || certificateStatus?.has_certificate) {
      return (
        <Box sx={{ mt: 4 }}>
          <Alert 
            severity="success" 
            icon={<CheckCircle />}
            sx={{ borderRadius: 2 }}
          >
            <AlertTitle sx={{ fontWeight: 600 }}>{t('detail.certificateObtained')}</AlertTitle>
            {t('detail.certificateObtainedBody')}
          </Alert>
        </Box>
      );
    }

    if (certificateStatus?.certificate_request) {
      const request = certificateStatus.certificate_request;
      switch (request.status) {
        case 'PENDING':
          return (
            <Box sx={{ mt: 4 }}>
              <Alert 
                severity="warning" 
                sx={{ borderRadius: 2 }}
                action={
                  <Button
                    color="inherit"
                    size="small"
                    onClick={handleCancelRequest}
                    disabled={requestingCertificate}
                  >
                    {requestingCertificate ? t('detail.cancelling') : t('common.cancel')}
                  </Button>
                }
              >
                <AlertTitle sx={{ fontWeight: 600 }}>{t('detail.pendingTitle')}</AlertTitle>
                {t('detail.pendingBody')}
              </Alert>
            </Box>
          );
        case 'REJECTED':
          return (
            <Box sx={{ mt: 4 }}>
              <Alert 
                severity="error" 
                sx={{ borderRadius: 2 }}
              >
                <AlertTitle sx={{ fontWeight: 600 }}>{t('detail.rejectedTitle')}</AlertTitle>
                {request.rejection_reason && (
                  <Typography variant="body2" sx={{ mt: 1 }}>
                    <strong>{t('detail.reason')}</strong> {request.rejection_reason}
                  </Typography>
                )}
                <Box sx={{ mt: 2 }}>
                  {isCreator ? (
                    <Button
                      variant="contained"
                      color="success"
                      size="small"
                      onClick={handleAcceptRejectedRequest}
                      disabled={requestingCertificate}
                      startIcon={<CheckCircle />}
                    >
                      {requestingCertificate ? t('detail.accepting') : t('detail.accept')}
                    </Button>
                  ) : certificatesEnabled ? (
                    <Button
                      variant="outlined"
                      color="primary"
                      size="small"
                      onClick={handleOpenModal}
                      disabled={requestingCertificate}
                    >
                      {requestingCertificate ? t('detail.requesting') : t('detail.requestAgain')}
                    </Button>
                  ) : null}
                </Box>
              </Alert>
            </Box>
          );
        case 'CANCELLED':
          return (
            <Box sx={{ mt: 4 }}>
              <Alert severity="info" sx={{ borderRadius: 2 }}>
                <AlertTitle sx={{ fontWeight: 600 }}>{t('detail.cancelledTitle')}</AlertTitle>
                {t('detail.cancelledBody')}
                <Box sx={{ mt: 2 }}>
                  {certificatesEnabled && (
                    <Button
                      variant="outlined"
                      color="primary"
                      size="small"
                      onClick={handleOpenModal}
                      disabled={requestingCertificate}
                    >
                      {requestingCertificate ? t('detail.requesting') : t('detail.requestAgain')}
                    </Button>
                  )}
                </Box>
              </Alert>
            </Box>
          );
        default:
          return null;
      }
    }

    if (!certificatesEnabled) return null;

    return (
      <Box sx={{ mt: 4, display: 'flex', justifyContent: 'center' }}>
        <Button
          variant="contained"
          color="success"
          size="large"
          onClick={handleOpenModal}
          disabled={requestingCertificate}
          startIcon={<School />}
          sx={{ 
            px: 4,
            py: 1.5,
            borderRadius: 2,
            textTransform: 'none',
            fontSize: '1rem',
            fontWeight: 600
          }}
        >
          {requestingCertificate ? t('detail.requesting') : t('detail.requestCertificate')}
        </Button>
      </Box>
    );
  };

  // Memoize the certificate status section to prevent unnecessary re-renders
  const certificateStatusSection = React.useMemo(() => renderCertificateStatus(), [
    hasCompleted,
    certificateStatus,
    requestingCertificate,
    knowledgePath?.certificates_enabled,
    isCreator,
  ]);

  if (loading) {
    return <KnowledgePathDetailSkeleton />;
  }

  if (error) {
    return (
      <Container maxWidth="lg" sx={{ py: 4 }}>
        <Alert severity="error" sx={{ borderRadius: 2 }}>
          <AlertTitle>{t('detail.errorTitle')}</AlertTitle>
          {error}
        </Alert>
      </Container>
    );
  }

  if (!knowledgePath && !error) {
    return (
      <Container maxWidth="lg" sx={{ py: 4 }}>
        <Alert severity="info" sx={{ borderRadius: 2 }}>
          <AlertTitle>{t('detail.notFoundTitle')}</AlertTitle>
          {t('detail.notFound')}
        </Alert>
      </Container>
    );
  }

  const linkedBookClubs = knowledgePath.linked_book_clubs || [];
  const linkedClubSlugs = new Set(linkedBookClubs.map((club) => club.slug));
  // Prefer the discovery banner over "back to club" when the path already
  // exposes its linked reading club(s).
  const showReturnLink = Boolean(clubSlug) && !linkedClubSlugs.has(clubSlug);

  return (
    <Container maxWidth="lg" sx={{ py: { xs: 2, md: 4 } }}>
      {showReturnLink && <BookClubReturnLink sx={{ mb: 3 }} />}
      {courseCode && <CourseReturnLink sx={{ mb: 3 }} />}
      <LinkedBookClubBanner clubs={linkedBookClubs} sx={{ mb: 3 }} />

      {/* Hero Header Section */}
      <Paper 
        elevation={3} 
        sx={{ 
          mb: 4,
          borderRadius: 3,
          overflow: 'hidden',
          position: 'relative',
          minHeight: { xs: 200, md: 300 },
        }}
      >
        {/* Cover Image */}
        {knowledgePath.image ? (
          <Box
            component="img"
            src={knowledgePath.image}
            alt={knowledgePath.title}
            loading="eager"
            fetchPriority="high"
            sx={{
              width: '100%',
              height: { xs: 200, md: 300 },
              objectFit: 'cover',
              objectPosition: knowledgePath.image_focal_x != null && knowledgePath.image_focal_y != null
                ? `${(knowledgePath.image_focal_x * 100).toFixed(1)}% ${(knowledgePath.image_focal_y * 100).toFixed(1)}%`
                : '50% 50%',
              display: 'block',
            }}
          />
        ) : (
          <Box
            sx={{
              width: '100%',
              height: { xs: 200, md: 300 },
              background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: { xs: '4rem', md: '6rem' },
              color: 'white',
              fontWeight: 700,
            }}
          >
            {knowledgePath.title.charAt(0).toUpperCase()}
          </Box>
        )}
        
        {/* Content Overlay */}
        <Box 
          sx={{ 
            position: 'absolute',
            bottom: 0,
            left: 0,
            right: 0,
            p: { xs: 3, md: 4 },
            background: knowledgePath.image 
              ? 'linear-gradient(to top, rgba(0,0,0,0.8) 0%, rgba(0,0,0,0.4) 50%, transparent 100%)'
              : 'transparent',
            color: 'white',
          }}
        >
          <Stack direction={{ xs: 'column', md: 'row' }} spacing={3} alignItems={{ xs: 'flex-start', md: 'flex-end' }}>
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Typography 
                variant="h3" 
                component="h1" 
                sx={{ 
                  fontWeight: 700,
                  mb: 1.5,
                  fontSize: { xs: '1.75rem', md: '2.5rem' },
                  textShadow: '0 2px 8px rgba(0,0,0,0.8)',
                  color: 'white',
                }}
              >
                {knowledgePath.title}
              </Typography>
              <Typography variant="body1" sx={{ mb: 2, opacity: 0.95, textShadow: '0 1px 4px rgba(0,0,0,0.8)' }}>
                {t('detail.createdBy')}{' '}
                <Link 
                  to={`/profiles/user_profile/${knowledgePath.author_id}`}
                  style={{ 
                    color: 'white', 
                    fontWeight: 600,
                    textDecoration: 'underline',
                    textDecorationColor: 'rgba(255, 255, 255, 0.7)'
                  }}
                >
                  {knowledgePath.author}
                </Link>
              </Typography>
              {knowledgePath.estimated_minutes ? (
                <EstimatedDurationText
                  minutes={knowledgePath.estimated_minutes}
                  complete={Boolean(knowledgePath.estimated_minutes_complete)}
                  sx={{ mb: 1, color: 'white', opacity: 0.95, textShadow: '0 1px 4px rgba(0,0,0,0.8)' }}
                />
              ) : null}
              {isCreator && pendingRequests > 0 && (
                <Button
                  variant="contained"
                  color="warning"
                  size="small"
                  startIcon={<NotificationsActive />}
                  onClick={handleViewCertificateRequests}
                  sx={{ 
                    mt: 1,
                    bgcolor: 'warning.main',
                    color: 'white',
                    boxShadow: '0 2px 8px rgba(0,0,0,0.3)',
                    '&:hover': {
                      bgcolor: 'warning.dark',
                      boxShadow: '0 4px 12px rgba(0,0,0,0.4)',
                    }
                  }}
                >
                  {t('detail.pendingRequests', { count: pendingRequests })}
                </Button>
              )}
            </Box>
            <Stack direction="row" spacing={1.5} alignItems="center" sx={{ flexWrap: 'wrap', gap: 1.5 }}>
              <Box
                sx={{
                  bgcolor: (theme) =>
                    theme.palette.mode === 'dark'
                      ? 'rgba(18, 18, 18, 0.9)'
                      : 'rgba(255, 255, 255, 0.95)',
                  borderRadius: 2,
                  p: 0.5,
                  boxShadow: '0 2px 8px rgba(0,0,0,0.2)',
                }}
              >
                <BookmarkButton 
                  contentId={pathId}
                  contentType="knowledgepath"
                />
              </Box>
              <Box
                sx={{
                  bgcolor: (theme) =>
                    theme.palette.mode === 'dark'
                      ? 'rgba(18, 18, 18, 0.9)'
                      : 'rgba(255, 255, 255, 0.95)',
                  borderRadius: 2,
                  p: 0.5,
                  boxShadow: '0 2px 8px rgba(0,0,0,0.2)',
                  display: 'flex',
                  alignItems: 'center',
                }}
              >
                <VoteComponent 
                  type="knowledge_path"
                  ids={{ pathId }}
                  initialVoteCount={Number(knowledgePath.vote_count) || 0}
                  initialUserVote={Number(knowledgePath.user_vote) || 0}
                />
              </Box>
              {isCreator && (
                <Button
                  component={Link}
                  to={`/knowledge_path/${pathId}/edit`}
                  variant="contained"
                  color="secondary"
                  startIcon={<Edit />}
                  sx={{ 
                    bgcolor: 'secondary.main',
                    color: 'white',
                    boxShadow: '0 2px 8px rgba(0,0,0,0.3)',
                    '&:hover': {
                      bgcolor: 'secondary.dark',
                      boxShadow: '0 4px 12px rgba(0,0,0,0.4)',
                    }
                  }}
                >
                  {t('common.edit')}
                </Button>
              )}
            </Stack>
          </Stack>
        </Box>
      </Paper>

      {/* Progress Section */}
      {!isCreator && knowledgePath.progress && (
        <Paper elevation={2} sx={{ p: 3, mb: 4, borderRadius: 2 }}>
          <Box sx={{ mb: 2 }}>
            <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1 }}>
              <Typography variant="subtitle1" component="div" sx={{ fontWeight: 600, fontSize: '1.25rem' }}>
                {t('detail.progress')}
              </Typography>
              <Typography variant="body2" color="text.secondary">
                {t('detail.progressNodes', {
                  completed: knowledgePath.progress.completed_nodes,
                  total: knowledgePath.progress.total_nodes,
                })}
              </Typography>
            </Stack>
            <LinearProgress 
              variant="determinate" 
              value={knowledgePath.progress.percentage || 0} 
              sx={{ 
                height: 10, 
                borderRadius: 5,
                bgcolor: 'grey.200',
                '& .MuiLinearProgress-bar': {
                  borderRadius: 5,
                  background: 'linear-gradient(90deg, #667eea 0%, #764ba2 100%)'
                }
              }} 
            />
          </Box>
        </Paper>
      )}

      {/* Description Section */}
      <Paper elevation={2} sx={{ p: 3, mb: 4, borderRadius: 2 }}>
        <Stack direction="row" alignItems="center" spacing={1} sx={{ mb: 2 }}>
          <Description color="primary" />
          <Typography variant="h5" sx={{ fontWeight: 600 }}>
            {t('common.description')}
          </Typography>
        </Stack>
        <Typography
          variant="body1"
          sx={{ color: 'text.secondary', lineHeight: 1.8, whiteSpace: 'pre-line', wordBreak: 'break-word' }}
        >
          {knowledgePath.description}
        </Typography>
      </Paper>

      {needsPurchase && (
        <Paper elevation={2} sx={{ p: 3, mb: 4, borderRadius: 2 }}>
          <Stack spacing={2}>
            <Stack direction="row" alignItems="center" spacing={1}>
              <Lock color="warning" />
              <Typography variant="h5" sx={{ fontWeight: 600 }}>
                {t('detail.paidTitle')}
              </Typography>
            </Stack>
            <Typography variant="body1" color="text.secondary">
              {t('detail.paidBefore')}{' '}
              <strong>${Number(knowledgePath.reference_price).toFixed(2)} USD</strong>{' '}
              {t('detail.paidAfter')}
            </Typography>
            {purchaseError && <Alert severity="error">{purchaseError}</Alert>}
            <Button
              variant="contained"
              color="primary"
              startIcon={<Payments />}
              onClick={handleStartPurchase}
              disabled={purchaseLoading}
              sx={{ alignSelf: 'flex-start', textTransform: 'none' }}
            >
              {purchaseLoading ? t('detail.preparing') : t('detail.buy')}
            </Button>
          </Stack>
        </Paper>
      )}

      {/* Nodes Section */}
      <Paper elevation={2} sx={{ p: 3, mb: 4, borderRadius: 2 }}>
          <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 3 }}>
          <Stack direction="row" alignItems="center" spacing={1} flexWrap="wrap" useFlexGap>
            <School color="primary" />
            <Typography variant="h5" sx={{ fontWeight: 600 }}>
              {t('detail.nodesTitle')}
            </Typography>
            <EstimatedDurationChip
              minutes={knowledgePath.estimated_minutes}
              complete={Boolean(knowledgePath.estimated_minutes_complete)}
            />
          </Stack>
          {knowledgePath.progress?.is_completed && (
            <Chip 
              icon={<CheckCircle />}
              label={t('detail.completed')} 
              color="success" 
              sx={{ fontWeight: 600 }}
            />
          )}
        </Stack>

        {knowledgePath.nodes?.length > 0 ? (
          <Stack spacing={2}>
            {knowledgePath.nodes.map((node, index) => {
              const isLocked = (!node.is_available && !isCreator) || needsPurchase;
              const isCompleted = node.is_completed;
              const quizCount = Array.isArray(node.quizzes) ? node.quizzes.length : 0;
              const optionalCount = Number(node.optional_content_count) || 0;
              
              return (
                <Card
                  key={node.id}
                  elevation={isLocked ? 1 : 2}
                  sx={{
                    borderRadius: 2,
                    transition: 'all 0.3s ease',
                    opacity: isLocked ? 0.7 : 1,
                    '&:hover': {
                      elevation: isLocked ? 1 : 4,
                      transform: isLocked ? 'none' : 'translateY(-2px)',
                    }
                  }}
                >
                  <CardContent>
                    <Stack direction="row" spacing={2} alignItems="center">
                      <Box
                        sx={{
                          minWidth: 40,
                          height: 40,
                          borderRadius: '50%',
                          bgcolor: isCompleted ? 'success.main' : isLocked ? 'grey.300' : 'primary.main',
                          color: 'white',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontWeight: 700,
                          fontSize: '1.1rem'
                        }}
                      >
                        {index + 1}
                      </Box>
                      <Box sx={{ flex: 1, minWidth: 0 }}>
                        {node.is_available ? (
                          <Link 
                            to={`/knowledge_path/${pathId}/nodes/${node.id}${experienceQS}`}
                            style={{ 
                              textDecoration: 'none',
                              color: 'inherit'
                            }}
                          >
                            <Typography 
                              variant="subtitle1" 
                              component="div"
                              sx={{ 
                                fontWeight: 600,
                                mb: 0.5,
                                color: 'primary.main',
                                fontSize: '1.25rem',
                                '&:hover': {
                                  textDecoration: 'underline'
                                }
                              }}
                            >
                              {node.title}
                            </Typography>
                          </Link>
                        ) : (
                          <Typography 
                            variant="subtitle1" 
                            component="div"
                            sx={{ 
                              fontWeight: 600,
                              mb: 0.5,
                              fontSize: '1.25rem',
                              color: 'text.disabled'
                            }}
                          >
                            {node.title}
                          </Typography>
                        )}
                        <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap sx={{ mt: 0.5 }}>
                          <Chip
                            label={node.media_type}
                            size="small"
                            variant="outlined"
                          />
                          <EstimatedDurationChip minutes={node.estimated_minutes} />
                          {quizCount > 0 && (
                            <Chip
                              label="quiz"
                              size="small"
                              color="secondary"
                            />
                          )}
                          {optionalCount > 0 && (
                            <Chip
                              label={`+${optionalCount}`}
                              size="small"
                              color="secondary"
                            />
                          )}
                          {node.club_schedule_locked && (
                            <Chip
                              label={
                                node.club_opens_at
                                  ? t('detail.availableOn', {
                                      date: new Date(node.club_opens_at).toLocaleString(intl, {
                                        day: 'numeric',
                                        month: 'short',
                                        hour: '2-digit',
                                        minute: '2-digit',
                                      }),
                                    })
                                  : t('detail.dateTbd')
                              }
                              size="small"
                              color="warning"
                              variant="outlined"
                            />
                          )}
                        </Stack>
                      </Box>
                      <Stack direction="row" spacing={1} alignItems="center">
                        {isCompleted && (
                          <Tooltip title={t('detail.completed')}>
                            <CheckCircle color="success" sx={{ fontSize: 28 }} />
                          </Tooltip>
                        )}
                        {isLocked && (
                          <Tooltip title={t('detail.locked')}>
                            <Lock color="disabled" sx={{ fontSize: 28 }} />
                          </Tooltip>
                        )}
                        {node.is_available && !isCompleted && (
                          <Tooltip title={t('detail.available')}>
                            <LockOpen color="primary" sx={{ fontSize: 28 }} />
                          </Tooltip>
                        )}
                        {node.is_available && (
                          <IconButton
                            component={Link}
                            to={`/knowledge_path/${pathId}/nodes/${node.id}${experienceQS}`}
                            color="primary"
                            size="small"
                          >
                            <ArrowForward />
                          </IconButton>
                        )}
                      </Stack>
                    </Stack>
                  </CardContent>
                </Card>
              );
            })}
          </Stack>
        ) : (
          <Alert severity="info" sx={{ borderRadius: 2 }}>
            {t('detail.emptyNodes')}
          </Alert>
        )}

        {/* Certificate Status Section */}
        {certificateStatusSection}
      </Paper>

        {/* Certificate Request Modal */}
        <Dialog 
          open={isModalOpen} 
          onClose={handleCloseModal}
          maxWidth="sm"
          fullWidth
        >
          <DialogTitle>{t('detail.requestCertificate')}</DialogTitle>
          <DialogContent>
            <Box sx={{ mt: 2 }}>
              <TextField
                fullWidth
                multiline
                rows={4}
                label={t('detail.optionalMessage')}
                placeholder={t('detail.notePlaceholder')}
                value={requestNote}
                onChange={(e) => setRequestNote(e.target.value)}
                variant="outlined"
              />
              {error && (
                <Box sx={{ mt: 2, color: 'error.main' }}>
                  <Typography variant="body2" color="error">
                    {error}
                  </Typography>
                  {errorDetails && (
                    <Typography variant="caption" color="error">
                      {typeof errorDetails === 'object' 
                        ? JSON.stringify(errorDetails, null, 2)
                        : errorDetails}
                    </Typography>
                  )}
                </Box>
              )}
            </Box>
          </DialogContent>
          <DialogActions>
            <Button onClick={handleCloseModal}>{t('common.cancel')}</Button>
            <Button 
              onClick={handleRequestCertificate}
              variant="contained"
              color="primary"
              disabled={requestingCertificate}
            >
              {requestingCertificate ? t('detail.sending') : t('detail.sendRequest')}
            </Button>
          </DialogActions>
        </Dialog>

      {/* Comments Section */}
      {(hasCompleted || isCreator) && (
        <Paper elevation={2} sx={{ p: 3, borderRadius: 2 }}>
          <CommentSection 
            knowledgePathId={pathId}
          />
        </Paper>
      )}

      <PathCheckout
        open={showPaymentModal}
        onClose={() => setShowPaymentModal(false)}
        purchaseId={pathPurchaseId}
        title={knowledgePath?.title}
        priceUsd={knowledgePath?.reference_price}
        isForSale={Boolean(knowledgePath?.is_for_sale)}
        bchDirectAvailable={Boolean(knowledgePath?.bch_direct_available)}
        onPaid={handlePaymentComplete}
      />
    </Container>
  );
};

export default KnowledgePathDetail; 