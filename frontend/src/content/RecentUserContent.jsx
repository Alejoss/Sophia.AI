import React, { useState, useEffect } from 'react';
import { Grid, Typography, Box, CircularProgress } from '@mui/material';
import { useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import contentApi from '../api/contentApi';
import ContentDisplay from './ContentDisplay';
import { returnPathFromLocation, withReturnPath } from '../utils/urlUtils';

// ContentDisplay Mode: "simple" - Uses SimpleContentProfileSerializer for optimized performance
const RecentUserContent = () => {
  const { t } = useTranslation('content');
  const location = useLocation();
  const [recentContent, setRecentContent] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    const fetchRecentContent = async () => {
      try {

        const data = await contentApi.getRecentContent();

        setRecentContent(data);
        setLoading(false);
      } catch (err) {
        console.error('\nError fetching recent content:', err);
        setError(t('recent.loadError'));
        setLoading(false);
      }
    };

    fetchRecentContent();
  }, [t]);

  const handleContentClick = (contentId) => {
    window.open(
      withReturnPath(
        `/content/${contentId}/library?context=library`,
        returnPathFromLocation(location),
      ),
      '_blank',
      'noopener,noreferrer',
    );
  };

  if (loading) {
    return (
      <Box display="flex" justifyContent="center" alignItems="center" minHeight="200px">
        <CircularProgress />
      </Box>);

  }

  if (error) {
    return (
      <Typography color="error" align="center">
        {error}
      </Typography>);

  }

  return (
    <Box>
      <Typography variant="h6" gutterBottom>
        {t('recent.title')}
      </Typography>
      <Grid container spacing={2}>
        {recentContent.map((profile) => {
          return (
            <Grid item xs={12} key={profile.id}>
              <ContentDisplay
                content={profile.content}
                variant="simple"
                showAuthor={false}
                maxImageHeight={150}
                onClick={() => handleContentClick(profile.content.id)} />
              
            </Grid>);

        })}
        {recentContent.length === 0 &&
        <Grid item xs={12}>
            <Typography color="text.secondary" align="center">
              {t('recent.empty')}
            </Typography>
          </Grid>
        }
      </Grid>
    </Box>);

};

export default RecentUserContent;