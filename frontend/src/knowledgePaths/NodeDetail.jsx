import React, { useState, useEffect, useLayoutEffect } from 'react';
import { useParams, Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import knowledgePathsApi from '../api/knowledgePathsApi';
import contentApi from '../api/contentApi';
import ContentDisplay from '../content/ContentDisplay';
import OptionalContentList from './OptionalContentList';
import BookClubReturnLink from '../bookClubs/BookClubReturnLink';
import CourseReturnLink from '../courses/CourseReturnLink';
import LinkedText from '../components/LinkedText';
import { getUserFromLocalStorage } from '../context/localStorageUtils';
import { Box, Typography, Alert, Chip, CircularProgress, Button, Stack, Paper, Container, Link as MuiLink } from '@mui/material';
import ImageIcon from '@mui/icons-material/Image';
import VideoFileIcon from '@mui/icons-material/VideoFile';
import TextSnippetIcon from '@mui/icons-material/TextSnippet';
import AudioFileIcon from '@mui/icons-material/AudioFile';
import { useDateLocales } from '../hooks/useDateLocales';
import { EstimatedDurationChip } from './EstimatedDuration';
const NodeDetail = () => {
  const { t } = useTranslation('paths');
  const { intl } = useDateLocales();
  const { pathId, nodeId } = useParams();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  // Book-club context: keep ?club=<slug> across node navigation so members
  // can always return to the club hub.
  const clubSlug = searchParams.get('club');
  const courseCode = searchParams.get('course');
  const experienceParams = new URLSearchParams();
  if (clubSlug) experienceParams.set('club', clubSlug);
  if (courseCode) experienceParams.set('course', courseCode);
  const experienceQS = experienceParams.toString() ? `?${experienceParams.toString()}` : '';
  const [node, setNode] = useState(null);
  const [nodeContent, setNodeContent] = useState(null);
  const [knowledgePath, setKnowledgePath] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [nextNode, setNextNode] = useState(null);
  const [prevNode, setPrevNode] = useState(null);
  const user = getUserFromLocalStorage();

  // The same screen stays mounted when the learner advances, so the window
  // would otherwise keep the scroll position from the previous node or quiz.
  useLayoutEffect(() => {
    window.scrollTo(0, 0);
  }, [pathId, nodeId]);

  useEffect(() => {

    let isMounted = true;

    const fetchData = async () => {
      try {
        // Fetch node and path data first
        const [nodeData, pathData] = await Promise.all([
        knowledgePathsApi.getNode(pathId, nodeId, { club: clubSlug, course: courseCode }),
        knowledgePathsApi.getKnowledgePath(pathId, { club: clubSlug, course: courseCode })]
        );

        if (!isMounted) return;

        setNode(nodeData);
        setKnowledgePath(pathData);

        // Find next and previous nodes by order
        const nextAvailableNode = pathData.nodes.find((n) =>
        n.order === nodeData.order + 1
        );
        const previousNode = pathData.nodes.find((n) =>
        n.order === nodeData.order - 1
        );

        setNextNode(nextAvailableNode);
        setPrevNode(previousNode);

        // If content_profile_id exists, fetch content details using the same endpoint as ContentDetailsTopic
        if (nodeData.content_profile_id) {
          // Get the content ID from the content profile
          const contentProfile = await knowledgePathsApi.getNodeContent(nodeData.content_profile_id);
          if (contentProfile && contentProfile.content && contentProfile.content.id) {
            const contentId = contentProfile.content.id;


            // Use the same endpoint as ContentDetailsTopic but with knowledge_path context
            const contentData = await contentApi.getContentPreview(contentId, 'knowledge_path', pathId);
            if (isMounted) {

              setNodeContent(contentData);
            }
          }
        }

      } catch (err) {
        console.error('❌ Error fetching data:', err);
        if (isMounted) {
          if (err?.response?.data?.code === 'club_mission_not_released') {
            const opensAt = err.response.data.opens_at;
            setError(
              opensAt
                ? t('node.missionOpens', { date: new Date(opensAt).toLocaleString(intl) })
                : t('node.missionNoDate')
            );
          } else {
            setError(t('node.loadError'));
          }
        }
      } finally {
        if (isMounted) {

          setLoading(false);
        }
      }
    };

    fetchData();

    // Cleanup function
    return () => {

      isMounted = false;
    };
  }, [pathId, nodeId, clubSlug, courseCode, t, intl]);

  const handleComplete = async () => {

    let response;
    try {
      response = await knowledgePathsApi.markNodeCompleted(pathId, nodeId, { club: clubSlug, course: courseCode });


      // Backend returns {"message": "Node completed successfully"}
      // If we get a successful response, mark the node as completed
      setNode((prev) => ({ ...prev, is_completed: true }));
    } catch (error) {
      console.error('Error marking node as completed:', error);
      setError(t('node.completeError'));
      return;
    }

    // Check if there's a quiz for this node
    if (node.quizzes && node.quizzes.length > 0) {
      navigate(`/quizzes/${node.quizzes[0].id}${experienceQS}`);
      return;
    }
    if (nextNode) {
      navigate(`/knowledge_path/${pathId}/nodes/${nextNode.id}${experienceQS}`);
    } else {
      navigate(`/knowledge_path/${pathId}${experienceQS}`);
    }
  };


  if (loading) return <Box display="flex" justifyContent="center" alignItems="center" minHeight="80vh"><CircularProgress /></Box>;
  if (error) {
    return (
      <Container maxWidth="md" sx={{ py: 3 }}>
        <BookClubReturnLink sx={{ mb: 2.5 }} />
        <CourseReturnLink sx={{ mb: 2.5 }} />
        <Alert severity="error">{error}</Alert>
      </Container>);

  }
  if (!node) {
    return (
      <Container maxWidth="md" sx={{ py: 3 }}>
        <Alert severity="warning">{t('node.notFound')}</Alert>
      </Container>);

  }


  // Helper function to get media type icon
  const getMediaTypeIcon = (mediaType) => {
    const type = (mediaType || '').toUpperCase();
    switch (type) {
      case 'IMAGE':return <ImageIcon />;
      case 'VIDEO':return <VideoFileIcon />;
      case 'TEXT':return <TextSnippetIcon />;
      case 'AUDIO':return <AudioFileIcon />;
      default:return null;
    }
  };

  return (
    <Container sx={{ py: { xs: 2, md: 4 }, px: { xs: 1, md: 3 } }}>
      <Box sx={{ maxWidth: 672, mx: 'auto' }}>
        <BookClubReturnLink sx={{ mb: 2.5 }} />
        <CourseReturnLink sx={{ mb: 2.5 }} />

        {/* Breadcrumb Navigation */}
        <Typography variant="body2" sx={{ mb: 2 }}>
          <MuiLink
            component={Link}
            to={`/knowledge_path/${pathId}${experienceQS}`}
            underline="hover"
            color="primary"
            sx={{ fontWeight: 500 }}>
            
            {knowledgePath?.title}
          </MuiLink>
          <Typography component="span" sx={{ mx: 1 }}>›</Typography>
          <Typography component="span" color="text.secondary">{node.title}</Typography>
        </Typography>

        {/* Node Content */}
        <Paper elevation={1} sx={{ p: 3, borderRadius: 2 }}>
          <Typography variant="h4" component="h1" sx={{ fontWeight: 700, mb: node.estimated_minutes ? 1 : 3 }}>
            {node.title}
          </Typography>
          {node.estimated_minutes ? (
            <Box sx={{ mb: 3 }}>
              <EstimatedDurationChip minutes={node.estimated_minutes} />
            </Box>
          ) : null}
          
          {/* Content Display */}
          <Box sx={{ mb: 3 }}>
            {nodeContent ?
            <>
                
                <ContentDisplay
                content={nodeContent}
                variant="preview"
                showAuthor={true} />
              
              </> :

            <Alert severity="info" sx={{ mb: 2 }}>
                <div>
                  <Typography variant="body1" gutterBottom>
                    {t('node.noContent')}
                  </Typography>
                  {node.media_type &&
                <Chip
                  icon={getMediaTypeIcon(node.media_type)}
                  label={t('node.mediaType', { type: node.media_type })}
                  color="primary"
                  variant="outlined" />

                }
                </div>
              </Alert>
            }
          </Box>

          {/* Description */}
          {node.description &&
          <Box sx={{ mt: 3 }}>
              <Typography
              variant="body1"
              sx={{ whiteSpace: 'pre-line', wordBreak: 'break-word', lineHeight: 1.8 }}>
              
                <LinkedText text={node.description} />
              </Typography>
            </Box>
          }

          {/* Quiz Information */}
          {node.quizzes && node.quizzes.length > 0 &&
          <Alert severity="info" sx={{ mt: 3 }}>
              <Typography variant="subtitle2" sx={{ fontWeight: 600 }}>
                {t('node.quizTitle', { title: node.quizzes[0].title || t('node.quizFallback') })}
              </Typography>
              <Typography variant="body2">{t('node.quizHint')}</Typography>
            </Alert>
          }

          {/* Action Buttons */}
          <Stack
            direction={{ xs: 'column', sm: 'row' }}
            flexWrap="wrap"
            gap={2}
            sx={{ mt: 4 }}>
            
            {prevNode &&
            <Button
              variant="outlined"
              onClick={() => navigate(`/knowledge_path/${pathId}/nodes/${prevNode.id}${experienceQS}`)}
              sx={{ textTransform: 'none', minWidth: { xs: '100%', sm: 'auto' } }}>
              
                {t('node.previous')}
              </Button>
            }
            {user && user.username === knowledgePath?.author &&
            <Button
              component={Link}
              to={`/knowledge_path/${pathId}/nodes/${nodeId}/edit`}
              variant="outlined"
              sx={{ textTransform: 'none', minWidth: { xs: '100%', sm: 'auto' } }}>
              
                {t('node.edit')}
              </Button>
            }
            <Button
              component={Link}
              to={`/knowledge_path/${pathId}${experienceQS}`}
              variant="outlined"
              color="inherit"
              sx={{ textTransform: 'none', minWidth: { xs: '100%', sm: 'auto' } }}>
              
              {t('node.backToPath')}
            </Button>
            {node.is_completed ?
            <Button
              variant="contained"
              color="primary"
              onClick={() => {
                if (node.quizzes && node.quizzes.length > 0) {
                  navigate(`/quizzes/${node.quizzes[0].id}${experienceQS}`);
                } else if (nextNode) {
                  navigate(`/knowledge_path/${pathId}/nodes/${nextNode.id}${experienceQS}`);
                }
              }}
              disabled={!nextNode && !node.quizzes?.length}
              sx={{ textTransform: 'none', minWidth: { xs: '100%', sm: 'auto' } }}>
              
                {nextNode ? t('node.completedNext') : t('node.completed')}
              </Button> :

            <Button
              variant="contained"
              color="primary"
              onClick={handleComplete}
              sx={{ textTransform: 'none', minWidth: { xs: '100%', sm: 'auto' } }}>
              
                {t('node.markComplete')}
              </Button>
            }
          </Stack>

          <OptionalContentList
            pathId={pathId}
            nodeId={nodeId}
            items={node.optional_contents}
            canReview={Boolean(user)}
            club={clubSlug}
            course={courseCode}
          />
        </Paper>
      </Box>
    </Container>);

};

export default NodeDetail;