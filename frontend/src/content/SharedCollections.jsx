import React, { useEffect, useState } from 'react';
import { Link as RouterLink, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Alert,
  Box,
  Button,
  Card,
  CardActionArea,
  CardContent,
  CircularProgress,
  Container,
  Stack,
  Typography,
} from '@mui/material';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import contentApi from '../api/contentApi';

const PAGE_SIZE = 12;

const SharedCollections = () => {
  const { t } = useTranslation('content');
  const navigate = useNavigate();
  const [collections, setCollections] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const data = await contentApi.getPublicCollections({
          page,
          page_size: PAGE_SIZE,
        });
        if (cancelled) return;
        setCollections(Array.isArray(data?.results) ? data.results : []);
        setTotalPages(data?.total_pages || 1);
      } catch (err) {
        if (cancelled) return;
        setCollections([]);
        setTotalPages(1);
        setError(
          err.response?.data?.error ||
            err.message ||
            t('collections.sharedFailed'),
        );
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [page, t]);

  return (
    <Container maxWidth="lg" sx={{ py: 3 }}>
      <Button
        component={RouterLink}
        to="/search"
        startIcon={<ArrowBackIcon />}
        sx={{ mb: 2 }}
      >
        {t('collections.sharedBack')}
      </Button>

      <Typography variant="h4" sx={{ fontWeight: 600, mb: 0.5 }}>
        {t('collections.sharedTitle')}
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
        {t('collections.sharedHint')}
      </Typography>

      {loading && (
        <Box sx={{ py: 6, display: 'flex', justifyContent: 'center' }}>
          <Stack alignItems="center" spacing={1.5}>
            <CircularProgress size={28} />
            <Typography variant="body2" color="text.secondary">
              {t('collections.sharedLoading')}
            </Typography>
          </Stack>
        </Box>
      )}

      {!loading && error && (
        <Alert severity="error">{error}</Alert>
      )}

      {!loading && !error && collections.length === 0 && (
        <Typography variant="body1" color="text.secondary">
          {t('collections.sharedEmpty')}
        </Typography>
      )}

      {!loading && !error && collections.length > 0 && (
        <>
          <Box
            sx={{
              display: 'grid',
              gap: 2,
              gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' },
            }}
          >
            {collections.map((collection) => (
              <Card
                key={collection.id}
                variant="outlined"
                sx={{ bgcolor: 'background.paper', borderColor: 'divider' }}
              >
                <CardActionArea
                  onClick={() =>
                    navigate(`/content/collections/${collection.id}`, {
                      state: { from: '/content/collections/shared' },
                    })
                  }
                >
                  <Box
                    sx={{
                      aspectRatio: '21 / 8',
                      bgcolor: 'action.hover',
                      overflow: 'hidden',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    {collection.banner ? (
                      <Box
                        component="img"
                        src={collection.banner}
                        alt={t('collections.bannerAlt', { name: collection.name })}
                        sx={{
                          width: '100%',
                          height: '100%',
                          objectFit: 'cover',
                          display: 'block',
                        }}
                      />
                    ) : null}
                  </Box>
                  <CardContent sx={{ py: 2 }}>
                    <Typography variant="subtitle1" fontWeight={600} gutterBottom component="div">
                      {collection.name}
                    </Typography>
                    {collection.description && (
                      <Typography
                        variant="body2"
                        color="text.secondary"
                        sx={{
                          mb: 1,
                          display: '-webkit-box',
                          WebkitLineClamp: 2,
                          WebkitBoxOrient: 'vertical',
                          overflow: 'hidden',
                        }}
                      >
                        {collection.description}
                      </Typography>
                    )}
                    <Typography variant="body2" color="text.secondary">
                      {t('collections.byOwnerShort', { name: collection.owner_username })}
                    </Typography>
                    <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 1 }}>
                      {t('collections.visibleItems', { count: collection.visible_item_count })}
                    </Typography>
                  </CardContent>
                </CardActionArea>
              </Card>
            ))}
          </Box>

          {totalPages > 1 && (
            <Box
              sx={{
                display: 'flex',
                justifyContent: 'center',
                alignItems: 'center',
                gap: 2,
                mt: 3,
              }}
            >
              <Button
                variant="outlined"
                size="small"
                disabled={loading || page <= 1}
                onClick={() => setPage((current) => Math.max(1, current - 1))}
              >
                {t('collections.previousPage')}
              </Button>
              <Typography variant="body2" color="text.secondary">
                {page} / {totalPages}
              </Typography>
              <Button
                variant="outlined"
                size="small"
                disabled={loading || page >= totalPages}
                onClick={() => setPage((current) => current + 1)}
              >
                {t('collections.nextPage')}
              </Button>
            </Box>
          )}
        </>
      )}
    </Container>
  );
};

export default SharedCollections;
