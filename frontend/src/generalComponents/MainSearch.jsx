import React, { useState, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import i18n from '../i18n';
import { useNavigate, Link as RouterLink } from 'react-router-dom';
import { useForm, Controller } from 'react-hook-form';
import * as yup from 'yup';
import { yupResolver } from '@hookform/resolvers/yup';
import {
  Box,
  Button,
  Typography,
  Card,
  CardContent,
  CardActionArea,
  Container,
  TextField,
  RadioGroup,
  FormControlLabel,
  Radio,
  CircularProgress,
  Alert,
  Stack,
  Paper,
  IconButton,
} from '@mui/material';
import generalApi from '../api/generalApi';
import contentApi from '../api/contentApi';
import ContentDisplay from '../content/ContentDisplay';
import FeaturedEventBanner from '../events/FeaturedEventBanner';

import TopicIcon from '@mui/icons-material/Label';
import KnowledgePathIcon from '@mui/icons-material/AccountTree';
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';

const searchSchema = yup.object({
  query: yup
    .string()
    .trim()
    .required(() => i18n.t('misc:search.queryRequired')),
  searchType: yup
    .string()
    .oneOf(['all', 'content', 'topics', 'knowledge_paths'])
    .default('all'),
});

const MainSearch = () => {
  const { t } = useTranslation('misc');
  const [searchResults, setSearchResults] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [searchError, setSearchError] = useState(null);
  const [lastSubmittedQuery, setLastSubmittedQuery] = useState('');
  const [hasSearched, setHasSearched] = useState(false);
  const [pagination, setPagination] = useState({
    currentPage: 1,
    totalPages: 1,
    totalResults: 0,
  });
  const [publicCollections, setPublicCollections] = useState([]);
  const [publicLoading, setPublicLoading] = useState(false);
  const [publicError, setPublicError] = useState(null);
  const [featuredTexts, setFeaturedTexts] = useState([]);
  const [featuredLoading, setFeaturedLoading] = useState(false);
  const [featuredError, setFeaturedError] = useState(null);
  const [featuredPage, setFeaturedPage] = useState(1);
  const [featuredTotalPages, setFeaturedTotalPages] = useState(1);
  const FEATURED_PAGE_SIZE = 20;
  const featuredSeedRef = useRef(String(Math.floor(Math.random() * 2_147_483_647)));
  const collectionsScrollerRef = useRef(null);
  const [canScrollCollectionsPrev, setCanScrollCollectionsPrev] = useState(false);
  const [canScrollCollectionsNext, setCanScrollCollectionsNext] = useState(false);
  const navigate = useNavigate();

  const updateCollectionScroll = () => {
    const node = collectionsScrollerRef.current;
    if (!node) return;
    const maxScroll = node.scrollWidth - node.clientWidth;
    setCanScrollCollectionsPrev(node.scrollLeft > 4);
    setCanScrollCollectionsNext(maxScroll > 4 && node.scrollLeft < maxScroll - 4);
  };

  const scrollCollections = (direction) => {
    const node = collectionsScrollerRef.current;
    if (!node) return;
    const card = node.firstElementChild;
    const styles = window.getComputedStyle(node);
    const gap = Number.parseFloat(styles.columnGap || styles.gap) || 16;
    const distance = (card?.getBoundingClientRect().width || node.clientWidth) + gap;
    node.scrollBy({ left: direction * distance, behavior: 'smooth' });
  };

  const loadFeaturedTexts = async (page = 1, { cancelled } = {}) => {
    setFeaturedLoading(true);
    setFeaturedError(null);
    try {
      const data = await contentApi.getFeaturedTextThumbnails({
        page,
        page_size: FEATURED_PAGE_SIZE,
        seed: featuredSeedRef.current,
      });
      if (cancelled?.()) return;
      setFeaturedTexts(Array.isArray(data?.results) ? data.results : []);
      setFeaturedPage(data?.current_page || page);
      setFeaturedTotalPages(data?.total_pages || 1);
    } catch (err) {
      if (cancelled?.()) return;
      setFeaturedError(
        err.response?.data?.error ||
          err.message ||
          t('search.featuredFailed'),
      );
      setFeaturedTexts([]);
      setFeaturedTotalPages(1);
    } finally {
      if (!cancelled?.()) setFeaturedLoading(false);
    }
  };

  const {
    register,
    handleSubmit,
    control,
    getValues,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: yupResolver(searchSchema),
    defaultValues: { query: '', searchType: 'all' },
  });

  useEffect(() => {
    let cancelled = false;
    const isCancelled = () => cancelled;
    const loadDiscovery = async () => {
      setPublicLoading(true);
      setPublicError(null);

      const collectionsPromise = contentApi
        .getPublicCollections({ page: 1, page_size: 12 })
        .then((data) => {
          if (!cancelled) {
            setPublicCollections(Array.isArray(data?.results) ? data.results : []);
          }
        })
        .catch((err) => {
          if (!cancelled) {
            setPublicError(
              err.response?.data?.error || err.message || t('search.collectionsFailed'),
            );
            setPublicCollections([]);
          }
        })
        .finally(() => {
          if (!cancelled) setPublicLoading(false);
        });

      await Promise.all([
        collectionsPromise,
        loadFeaturedTexts(1, { cancelled: isCancelled }),
      ]);
    };
    loadDiscovery();
    return () => {
      cancelled = true;
    };
  }, [t]);

  useEffect(() => {
    updateCollectionScroll();
    const node = collectionsScrollerRef.current;
    if (!node || typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(() => updateCollectionScroll());
    observer.observe(node);
    return () => observer.disconnect();
  }, [publicCollections]);

  const runSearch = async (query, searchType, page = 1) => {
    setIsLoading(true);
    setSearchError(null);
    setHasSearched(true);
    setLastSubmittedQuery(query);

    try {
      const response = await generalApi.search(query, searchType, page);
      setSearchResults(response.results);
      setPagination({
        currentPage: response.current_page,
        totalPages: response.total_pages,
        totalResults: response.count,
      });
    } catch (error) {
      console.error('Search error:', error);
      setSearchResults([]);
      setSearchError(t('search.searchFailed'));
    } finally {
      setIsLoading(false);
    }
  };

  const onSubmit = async ({ query, searchType }) => {
    await runSearch(query.trim(), searchType, 1);
  };

  const handlePageChange = (newPage) => {
    if (newPage < 1 || newPage > pagination.totalPages) return;
    const { query, searchType } = getValues();
    if (!query?.trim()) return;
    runSearch(query.trim(), searchType, newPage);
  };

  const handleResultClick = (result) => {
    let url;

    if (result.type === 'content') {
      if (result.source === 'profile' && result.profile_id) {
        url = `/content/search/${result.content.id}?profile=${result.profile_id}`;
      } else {
        url = `/content/search/${result.content.id}`;
      }
    } else if (result.type === 'topic') {
      url = `/content/topics/${result.id}`;
    } else if (result.type === 'knowledge_path') {
      url = `/knowledge_path/${result.id}`;
    }

    if (url) {
      navigate(url, { state: { searchQuery: lastSubmittedQuery } });
    }
  };

  const getResultTypeIcon = (type) => {
    if (type === 'topic') {
      return <TopicIcon sx={{ fontSize: 18 }} />;
    }
    if (type === 'knowledge_path') {
      return <KnowledgePathIcon sx={{ fontSize: 18 }} />;
    }
    return null;
  };

  const renderResultItem = (result) => {
    if (result.type === 'content') {
      return (
        <Box component="li" key={result.id} sx={{ listStyle: 'none' }}>
          <ContentDisplay
            content={result}
            variant="simple"
            onClick={() => handleResultClick(result)}
            showActions={false}
          />
        </Box>
      );
    }

    return (
      <Paper
        component="li"
        key={result.id}
        variant="outlined"
        onClick={() => handleResultClick(result)}
        sx={{ listStyle: 'none', p: 2, cursor: 'pointer', '&:hover': { boxShadow: 2 } }}
      >
        <Box sx={{ mb: 1 }}>
          <Box
            sx={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 0.75,
              px: 1,
              py: 0.5,
              borderRadius: 1,
              bgcolor: 'action.hover',
            }}
          >
            {getResultTypeIcon(result.type)}
            <Typography variant="caption" sx={{ textTransform: 'capitalize' }}>
              {result.type}
            </Typography>
          </Box>
        </Box>

        <Typography variant="h6" sx={{ mb: 0.5 }}>
          {result.title}
        </Typography>

        {result.description && (
          <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
            {result.description}
          </Typography>
        )}

        <Button size="small" variant="outlined">
          {t('search.details')}
        </Button>
      </Paper>
    );
  };

  const busy = isLoading || isSubmitting;

  return (
    <Container maxWidth="lg" sx={{ py: 3 }}>
      <FeaturedEventBanner />
      <Typography variant="h4" sx={{ fontWeight: 600, mb: 2 }}>
        {t('search.title')}
      </Typography>

      <Box component="form" onSubmit={handleSubmit(onSubmit)} noValidate sx={{ mb: 3 }}>
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} alignItems="flex-start">
          <TextField
            {...register('query')}
            placeholder={t('search.placeholder')}
            fullWidth
            error={!!errors.query}
            helperText={errors.query?.message}
          />
          <Button type="submit" variant="contained" disabled={busy} sx={{ flexShrink: 0 }}>
            {busy ? t('search.searching') : t('search.submit')}
          </Button>
        </Stack>

        <Controller
          name="searchType"
          control={control}
          render={({ field }) => (
            <RadioGroup row {...field} sx={{ mt: 1 }}>
              <FormControlLabel value="all" control={<Radio size="small" />} label={t('search.typeAll')} />
              <FormControlLabel value="content" control={<Radio size="small" />} label={t('search.typeContent')} />
              <FormControlLabel value="topics" control={<Radio size="small" />} label={t('search.typeTopics')} />
              <FormControlLabel
                value="knowledge_paths"
                control={<Radio size="small" />}
                label={t('search.typePaths')}
              />
            </RadioGroup>
          )}
        />
      </Box>

      <Box component="section" aria-labelledby="search-collections-heading" sx={{ mb: 3 }}>
        <Box
          sx={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            gap: 2,
            flexWrap: 'wrap',
          }}
        >
          <Box>
            <Typography id="search-collections-heading" variant="h6">
              {t('search.collectionsTitle')}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              {t('search.collectionsHint')}
            </Typography>
          </Box>
          <Button
            component={RouterLink}
            to="/content/collections/shared"
            size="small"
            sx={{ flexShrink: 0 }}
          >
            {t('search.viewAllCollections')}
          </Button>
        </Box>
        {publicLoading && (
          <Typography variant="body2" sx={{ mt: 1 }}>
            {t('search.collectionsLoading')}
          </Typography>
        )}
        {publicError && !publicLoading && (
          <Alert severity="error" sx={{ mt: 1 }}>
            {publicError}
          </Alert>
        )}
        {!publicLoading && !publicError && publicCollections.length === 0 && (
          <Typography variant="body2" sx={{ mt: 1 }}>
            {t('search.collectionsEmpty')}
          </Typography>
        )}
        {!publicLoading && publicCollections.length > 0 && (
          <Stack direction="row" spacing={0.5} alignItems="center" sx={{ mt: 1.5 }}>
            {publicCollections.length > 1 && (
              <IconButton
                aria-label={t('search.previousCollections')}
                onClick={() => scrollCollections(-1)}
                disabled={!canScrollCollectionsPrev}
                size="small"
              >
                <ChevronLeftIcon />
              </IconButton>
            )}
            <Box
              ref={collectionsScrollerRef}
              onScroll={updateCollectionScroll}
              sx={{
                flex: 1,
                minWidth: 0,
                display: 'flex',
                gap: 2,
                overflowX: 'auto',
                scrollSnapType: 'x mandatory',
                WebkitOverflowScrolling: 'touch',
                scrollbarWidth: 'none',
                '&::-webkit-scrollbar': { display: 'none' },
              }}
            >
            {publicCollections.map((c) => (
              <Card
                key={c.id}
                data-collection-card
                variant="outlined"
                sx={{
                  flex: {
                    xs: '0 0 85%',
                    sm: '0 0 calc((100% - 16px) / 2)',
                    md: '0 0 calc((100% - 32px) / 3)',
                  },
                  scrollSnapAlign: 'start',
                  bgcolor: 'background.paper',
                  borderColor: 'divider',
                }}
              >
                <CardActionArea
                  onClick={() =>
                    navigate(`/content/collections/${c.id}`, { state: { from: '/search' } })
                  }
                >
                  <Box
                    sx={{
                      aspectRatio: '21 / 8',
                      bgcolor: 'action.hover',
                      overflow: 'hidden',
                    }}
                  >
                    {c.banner ? (
                      <Box
                        component="img"
                        src={c.banner}
                        alt=""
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
                      {c.name}
                    </Typography>
                    {c.description && (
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
                        {c.description}
                      </Typography>
                    )}
                    <Typography variant="body2" color="text.secondary">
                      {t('search.byOwner', { name: c.owner_username })}
                    </Typography>
                    <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 1 }}>
                      {t('search.visibleItems', { count: c.visible_item_count })}
                    </Typography>
                  </CardContent>
                </CardActionArea>
              </Card>
            ))}
            </Box>
            {publicCollections.length > 1 && (
              <IconButton
                aria-label={t('search.nextCollections')}
                onClick={() => scrollCollections(1)}
                disabled={!canScrollCollectionsNext}
                size="small"
              >
                <ChevronRightIcon />
              </IconButton>
            )}
          </Stack>
        )}
      </Box>

      {!hasSearched && (
        <Box component="section" aria-labelledby="search-featured-books-heading" sx={{ mb: 3 }}>
          <Typography id="search-featured-books-heading" variant="h6">
            {t('search.featuredTitle')}
          </Typography>
          {featuredLoading && (
            <Typography variant="body2" sx={{ mt: 1 }}>
              {t('search.booksLoading')}
            </Typography>
          )}
          {featuredError && !featuredLoading && (
            <Alert severity="error" sx={{ mt: 1 }}>
              {featuredError}
            </Alert>
          )}
          {!featuredLoading && !featuredError && featuredTexts.length === 0 && (
            <Typography variant="body2" sx={{ mt: 1 }}>
              {t('search.booksEmpty')}
            </Typography>
          )}
          {!featuredLoading && featuredTexts.length > 0 && (
            <>
              <Box
                sx={{
                  mt: 1.5,
                  display: 'grid',
                  gap: 1.5,
                  gridTemplateColumns: {
                    xs: 'repeat(2, minmax(0, 1fr))',
                    sm: 'repeat(3, minmax(0, 1fr))',
                    md: 'repeat(5, minmax(0, 1fr))',
                  },
                }}
              >
                {featuredTexts.map((item) => {
                  const cover = item.thumbnail_preview || item.thumbnail;
                  const title = item.title || t('search.untitled');
                  return (
                    <Card
                      key={item.id}
                      variant="outlined"
                      sx={{ bgcolor: 'background.paper', borderColor: 'divider' }}
                    >
                      <CardActionArea
                        onClick={() =>
                          navigate(`/content/search/${item.content_id}?profile=${item.id}`, {
                            state: { from: '/search' },
                          })
                        }
                        sx={{
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'stretch',
                          height: '100%',
                        }}
                      >
                        <Box
                          sx={{
                            aspectRatio: '2 / 3',
                            bgcolor: 'grey.100',
                            overflow: 'hidden',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                          }}
                        >
                          {cover ? (
                            <Box
                              component="img"
                              src={cover}
                              alt={title}
                              loading="lazy"
                              sx={{
                                width: '100%',
                                height: '100%',
                                objectFit: 'cover',
                                display: 'block',
                              }}
                            />
                          ) : null}
                        </Box>
                        <CardContent sx={{ py: 1.25, px: 1.25, width: '100%' }}>
                          <Typography
                            variant="body2"
                            fontWeight={600}
                            component="div"
                            sx={{
                              display: '-webkit-box',
                              WebkitLineClamp: 2,
                              WebkitBoxOrient: 'vertical',
                              overflow: 'hidden',
                              minHeight: '2.5em',
                            }}
                          >
                            {title}
                          </Typography>
                        </CardContent>
                      </CardActionArea>
                    </Card>
                  );
                })}
              </Box>
              {featuredTotalPages > 1 && (
                <Box
                  sx={{
                    display: 'flex',
                    justifyContent: 'center',
                    alignItems: 'center',
                    gap: 2,
                    mt: 2,
                  }}
                >
                  <Button
                    variant="outlined"
                    size="small"
                    disabled={featuredLoading || featuredPage <= 1}
                    onClick={() => loadFeaturedTexts(featuredPage - 1)}
                  >
                    {t('search.previousBooks')}
                  </Button>
                  <Button
                    variant="outlined"
                    size="small"
                    disabled={featuredLoading || featuredPage >= featuredTotalPages}
                    onClick={() => loadFeaturedTexts(featuredPage + 1)}
                  >
                    {t('search.nextBooks')}
                  </Button>
                </Box>
              )}
            </>
          )}
        </Box>
      )}

      {searchError && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {searchError}
        </Alert>
      )}

      {isLoading ? (
        <Box sx={{ py: 6, display: 'flex', justifyContent: 'center' }}>
          <Stack alignItems="center" spacing={1.5}>
            <CircularProgress size={28} />
            <Typography variant="body2" color="text.secondary">
              {t('search.resultsLoading')}
            </Typography>
          </Stack>
        </Box>
      ) : (
        <Box>
          {searchResults.length > 0 ? (
            <>
              <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
                {t('search.showing', { shown: searchResults.length, total: pagination.totalResults })}
              </Typography>
              <Stack component="ul" spacing={2} sx={{ pl: 0, m: 0 }}>
                {searchResults.map(renderResultItem)}
              </Stack>

              {pagination.totalPages > 1 && (
                <Box
                  sx={{
                    display: 'flex',
                    justifyContent: 'center',
                    alignItems: 'center',
                    gap: 2,
                    mt: 4,
                  }}
                >
                  <Button
                    onClick={() => handlePageChange(pagination.currentPage - 1)}
                    disabled={pagination.currentPage === 1}
                    variant="contained"
                    color={pagination.currentPage > 1 ? 'primary' : 'inherit'}
                    sx={{
                      bgcolor: pagination.currentPage > 1 ? 'primary.main' : 'grey.300',
                      color: pagination.currentPage > 1 ? 'white' : 'text.disabled',
                      textTransform: 'none',
                      '&:disabled': {
                        bgcolor: 'grey.300',
                        color: 'text.disabled',
                      },
                    }}
                  >
                    {t('search.previousPage')}
                  </Button>

                  <Typography variant="body2" color="text.secondary">
                    {t('search.page', { current: pagination.currentPage, total: pagination.totalPages })}
                  </Typography>

                  <Button
                    onClick={() => handlePageChange(pagination.currentPage + 1)}
                    disabled={pagination.currentPage === pagination.totalPages}
                    variant="contained"
                    color={pagination.currentPage < pagination.totalPages ? 'primary' : 'inherit'}
                    sx={{
                      bgcolor:
                        pagination.currentPage < pagination.totalPages ? 'primary.main' : 'grey.300',
                      color:
                        pagination.currentPage < pagination.totalPages ? 'white' : 'text.disabled',
                      textTransform: 'none',
                      '&:disabled': {
                        bgcolor: 'grey.300',
                        color: 'text.disabled',
                      },
                    }}
                  >
                    {t('search.nextPage')}
                  </Button>
                </Box>
              )}
            </>
          ) : (
            hasSearched &&
            !searchError && (
              <Alert severity="info">
                {t('search.noResults', { query: lastSubmittedQuery })}
              </Alert>
            )
          )}
        </Box>
      )}
    </Container>
  );
};

export default MainSearch;
