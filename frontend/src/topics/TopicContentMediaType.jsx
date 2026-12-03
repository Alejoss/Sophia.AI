import React, { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  Box,
  Typography,
  Grid,
  Button,
} from '@mui/material';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import { useTranslation } from 'react-i18next';
import contentApi from '../api/contentApi';
import CommentSection from '../comments/CommentSection';
import TopicHeader from './TopicHeader';
import ContentCard from '../content/watch/ContentCard';
import InlineContentStage from '../content/watch/InlineContentStage';
import { useWatchSession } from '../content/watch/useWatchSession';
import { getContentId } from '../content/watch/contentItem';

const TopicContentMediaType = () => {
  const { topicId, mediaType } = useParams();
  const navigate = useNavigate();
  const { t } = useTranslation('topics');
  const [topic, setTopic] = useState(null);
  const [contents, setContents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    const fetchTopicAndContents = async () => {
      try {

        const [topicData, contentsData] = await Promise.all([
        contentApi.getTopicDetails(topicId),
        contentApi.getTopicContentByType(topicId, mediaType)]
        );


        setTopic(topicData);
        setContents(contentsData.contents || []);
        setLoading(false);
      } catch (err) {
        console.error('Error fetching data:', err);
        console.error('Error details:', {
          message: err.message,
          status: err.response?.status,
          data: err.response?.data
        });
        setError(t('media.loadError'));
        setLoading(false);
      }
    };

    fetchTopicAndContents();
  }, [topicId, mediaType, t]);

  const fetchWatchPage = useCallback(async (page) => {
    const data = await contentApi.getTopicContentByType(topicId, mediaType, {
      page,
      page_size: 24,
    });
    return {
      items: data.contents || data.results || [],
      totalPages: data.total_pages ?? 1,
    };
  }, [topicId, mediaType]);
  const watch = useWatchSession({ fetchPage: fetchWatchPage });

  if (loading) return <Typography>{t('media.loading')}</Typography>;
  if (error) return <Typography color="error">{error}</Typography>;
  if (!topic) return <Typography>{t('media.notFound')}</Typography>;

  return (
    <Box sx={{ pt: { xs: 2, md: 4 }, px: { xs: 1, md: 3 }, maxWidth: 1200, mx: 'auto' }}>
            <TopicHeader
        topic={topic}
        onEdit={() => navigate(`/content/topics/${topicId}/edit`)}
        size="small" />
      

            <Box sx={{ mb: 4 }}>
                <Button
          onClick={() => navigate(`/content/topics/${topicId}`)}
          startIcon={<ArrowBackIcon />}
          sx={{ mb: 2, textTransform: 'none' }}>
          
                    {t('media.backToTopic')}
                </Button>
                <Typography
          variant="h5"
          sx={{
            mb: 2,
            fontFamily: "Inter, system-ui, Avenir, Helvetica, Arial, sans-serif",
            fontWeight: 400,
            fontSize: "20px"
          }}
          color="text.primary">
          
                    {mediaType === 'image' ? t('media.allImages') : mediaType === 'text' ? t('media.allTexts') : t('media.allOfType', { type: `${mediaType}s` })}
                </Typography>

                <Grid container spacing={3}>
                    {contents.map((content) =>
          <Grid item xs={12} sm={6} md={4} key={content.id}>
                            <ContentCard
              item={content}
              watch={watch}
              showAuthor
              showTitle={mediaType !== 'image'}
              topicId={topicId}
              onOpenDetails={() => navigate(`/content/${getContentId(content)}/topic/${topicId}`)}
            />
            
                        </Grid>
          )}
                </Grid>
            </Box>

            <CommentSection topicId={topicId} />
            <InlineContentStage
              watch={watch}
              onOpenDetails={(item) => navigate(`/content/${getContentId(item)}/topic/${topicId}`)}
            />
        </Box>);

};

export default TopicContentMediaType;