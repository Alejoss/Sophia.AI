import React, { useState, useEffect, useCallback, useContext, useRef } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import {
    Box,
    Typography,
    IconButton,
    Button,
    TablePagination,
    TextField,
    InputAdornment,
    FormControl,
    InputLabel,
    Select,
    MenuItem,
    ToggleButton,
    ToggleButtonGroup,
} from '@mui/material';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import SearchIcon from '@mui/icons-material/Search';
import { useTranslation } from 'react-i18next';
import contentApi from '../api/contentApi';
import { AuthContext } from '../context/AuthContext';
import { returnPathFromLocation, withReturnPath } from '../utils/urlUtils';
import ContentCard from './watch/ContentCard';
import InlineContentStage from './watch/InlineContentStage';
import { useWatchSession } from './watch/useWatchSession';
import { getContentId } from './watch/contentItem';

const DEFAULT_PAGE_SIZE = 24;
const DEFAULT_SORT_FIELD = 'date';
const DEFAULT_SORT_ORDER = 'desc';

const Collection = () => {
    const { t } = useTranslation('content');
    const { collectionId } = useParams();
    const navigate = useNavigate();
    const location = useLocation();
    const { authState } = useContext(AuthContext) || {};
    const isAuthenticated = Boolean(authState?.isAuthenticated);
    const [content, setContent] = useState([]);
    const [collectionName, setCollectionName] = useState('');
    const [collectionDescription, setCollectionDescription] = useState('');
    const [isOwner, setIsOwner] = useState(false);
    const [ownerUsername, setOwnerUsername] = useState('');
    const [bannerUrl, setBannerUrl] = useState('');
    const [metaLoading, setMetaLoading] = useState(true);
    const [metaError, setMetaError] = useState(null);
    const [contentLoading, setContentLoading] = useState(true);
    const [contentError, setContentError] = useState(null);
    const [page, setPage] = useState(0);
    const [rowsPerPage, setRowsPerPage] = useState(DEFAULT_PAGE_SIZE);
    const [totalCount, setTotalCount] = useState(0);
    const [searchQuery, setSearchQuery] = useState('');
    const [searchDebounced, setSearchDebounced] = useState('');
    const [sortField, setSortField] = useState(DEFAULT_SORT_FIELD);
    const [sortOrder, setSortOrder] = useState(DEFAULT_SORT_ORDER);
    const appliedSearch = useRef('');
    const contentRequestId = useRef(0);
    const [filtersForCollectionId, setFiltersForCollectionId] = useState(collectionId);

    if (collectionId !== filtersForCollectionId) {
        setFiltersForCollectionId(collectionId);
        appliedSearch.current = '';
        setSearchQuery('');
        setSearchDebounced('');
        setSortField(DEFAULT_SORT_FIELD);
        setSortOrder(DEFAULT_SORT_ORDER);
        setPage(0);
    }

    useEffect(() => {
        const timer = setTimeout(() => {
            const next = searchQuery.trim();
            if (appliedSearch.current === next) return;
            appliedSearch.current = next;
            setSearchDebounced(next);
            setPage(0);
        }, 400);
        return () => clearTimeout(timer);
    }, [searchQuery]);

    const fetchWatchPage = useCallback(async (page) => {
        const contentData = await contentApi.getCollectionContent(collectionId, {
            page,
            page_size: 24,
            search: searchDebounced,
            sort: sortField,
            order: sortOrder,
        });
        const results = Array.isArray(contentData?.results) ? contentData.results : [];
        return {
            items: results,
            totalPages: contentData?.total_pages ?? 1,
        };
    }, [collectionId, searchDebounced, sortField, sortOrder]);
    const watch = useWatchSession({ fetchPage: fetchWatchPage });

    useEffect(() => {
        const fetchCollectionMeta = async () => {
            try {
                setMetaLoading(true);
                setMetaError(null);
                const collectionInfo = await contentApi.getCollection(collectionId);
                setCollectionName(collectionInfo.name || t('collections.untitled'));
                setCollectionDescription(collectionInfo.description || '');
                setIsOwner(!!collectionInfo.is_owner);
                setOwnerUsername(collectionInfo.owner_username || '');
                setBannerUrl(collectionInfo.banner || '');
            } catch (err) {
                console.error('Error fetching collection metadata:', err);
                setMetaError(err.response?.data?.error || t('collections.fetchError'));
            } finally {
                setMetaLoading(false);
            }
        };

        fetchCollectionMeta();
    }, [collectionId, t]);

    const loadContentPage = useCallback(async () => {
        const requestId = ++contentRequestId.current;
        try {
            setContentLoading(true);
            setContentError(null);
            const contentData = await contentApi.getCollectionContent(collectionId, {
                page: page + 1,
                page_size: rowsPerPage,
                search: searchDebounced,
                sort: sortField,
                order: sortOrder,
            });
            if (requestId !== contentRequestId.current) return;
            const results = Array.isArray(contentData?.results)
                ? contentData.results
                : Array.isArray(contentData)
                  ? contentData
                  : [];
            setContent(results);
            setTotalCount(
                typeof contentData?.count === 'number' ? contentData.count : results.length
            );
        } catch (err) {
            if (requestId !== contentRequestId.current) return;
            console.error('Error fetching collection content:', err);
            setContentError(
                err.response?.data?.error || t('collections.fetchContentError')
            );
        } finally {
            if (requestId === contentRequestId.current) {
                setContentLoading(false);
            }
        }
    }, [collectionId, page, rowsPerPage, searchDebounced, sortField, sortOrder, t]);

    useEffect(() => {
        loadContentPage();
    }, [loadContentPage]);

    const handleChangePage = (event, newPage) => {
        setPage(newPage);
    };

    const handleChangeRowsPerPage = (event) => {
        setRowsPerPage(parseInt(event.target.value, 10));
        setPage(0);
    };

    const handleSortFieldChange = (event) => {
        setSortField(event.target.value);
        setPage(0);
    };

    const handleSortOrderChange = (event, value) => {
        if (!value) return;
        setSortOrder(value);
        setPage(0);
    };

    if (metaLoading) {
        return <Typography>{t('collections.loadingContent')}</Typography>;
    }
    if (metaError) return <Typography color="error">{metaError}</Typography>;

    const handleBack = () => {
        const returnTo = location.state?.from;
        if (returnTo) {
            navigate(returnTo);
            return;
        }
        if (isOwner) {
            navigate('/content/collections');
            return;
        }
        navigate(-1);
    };

    return (
        <Box sx={{ pt: 12, px: 3 }}>
            {bannerUrl && (
                <Box
                    component="img"
                    src={bannerUrl}
                    alt={t('collections.bannerAlt', { name: collectionName })}
                    sx={{
                        width: '100%',
                        maxHeight: 320,
                        objectFit: 'cover',
                        borderRadius: 1,
                        mb: 3,
                        display: 'block',
                        bgcolor: 'action.hover',
                    }}
                />
            )}
            <Box sx={{ display: 'flex', alignItems: 'center', mb: 3, flexWrap: 'wrap', gap: 1 }}>
                <IconButton onClick={handleBack} sx={{ mr: 2 }}>
                    <ArrowBackIcon />
                </IconButton>
                <Box sx={{ flexGrow: 1, minWidth: 200 }}>
                    <Typography variant="h1" sx={{ fontSize: '2.5rem' }}>
                        {collectionName}
                    </Typography>
                    {collectionDescription && (
                        <Typography variant="body1" color="text.secondary" sx={{ mt: 1, maxWidth: 720 }}>
                            {collectionDescription}
                        </Typography>
                    )}
                    {!isOwner && ownerUsername && (
                        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
                            {t('collections.byOwner', { name: ownerUsername })}
                        </Typography>
                    )}
                    {totalCount > 0 && (
                        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
                            {searchDebounced
                                ? t('collections.searchResultCount', { count: totalCount })
                                : t('collections.elementCount', { value: totalCount })}
                        </Typography>
                    )}
                </Box>
                {isOwner ? (
                    <Button
                        variant="contained"
                        color="primary"
                        onClick={() =>
                            navigate(`/content/collections/${collectionId}/edit`, {
                                state: location.state,
                            })
                        }
                    >
                        {t('collections.edit')}
                    </Button>
                ) : isAuthenticated ? (
                    <Button
                        variant="contained"
                        color="primary"
                        onClick={() => navigate('/content/collections')}
                    >
                        {t('collections.mineButton')}
                    </Button>
                ) : null}
            </Box>

            <Box
                sx={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    gap: 2,
                    mb: 3,
                }}
            >
                <TextField
                    placeholder={t('collections.searchPlaceholder')}
                    value={searchQuery}
                    onChange={(event) => setSearchQuery(event.target.value)}
                    size="small"
                    inputProps={{ 'aria-label': t('collections.searchAria') }}
                    InputProps={{
                        startAdornment: (
                            <InputAdornment position="start">
                                <SearchIcon color="action" />
                            </InputAdornment>
                        ),
                    }}
                    sx={{
                        width: { xs: '100%', sm: 360 },
                        '& .MuiOutlinedInput-root': {
                            backgroundColor: 'background.paper',
                        },
                    }}
                />
                <FormControl size="small" sx={{ minWidth: { xs: '100%', sm: 180 } }}>
                    <InputLabel id="collection-sort-label">{t('collections.sortBy')}</InputLabel>
                    <Select
                        labelId="collection-sort-label"
                        value={sortField}
                        label={t('collections.sortBy')}
                        onChange={handleSortFieldChange}
                    >
                        <MenuItem value="name">{t('collections.sortName')}</MenuItem>
                        <MenuItem value="date">{t('collections.sortDate')}</MenuItem>
                    </Select>
                </FormControl>
                <ToggleButtonGroup
                    exclusive
                    size="small"
                    value={sortOrder}
                    onChange={handleSortOrderChange}
                    aria-label={t('collections.orderAria')}
                    sx={{
                        '& .MuiToggleButton-root': {
                            color: 'text.primary',
                            backgroundColor: 'background.paper',
                            borderColor: 'divider',
                            px: 1.5,
                            '&.Mui-selected': {
                                backgroundColor: 'primary.main',
                                color: 'primary.contrastText',
                                '&:hover': {
                                    backgroundColor: 'primary.dark',
                                },
                            },
                        },
                    }}
                >
                    <ToggleButton value="asc">{t('collections.orderAsc')}</ToggleButton>
                    <ToggleButton value="desc">{t('collections.orderDesc')}</ToggleButton>
                </ToggleButtonGroup>
            </Box>

            {contentError && (
                <Typography color="error" sx={{ mb: 2 }}>
                    {contentError}
                </Typography>
            )}

            {contentLoading ? (
                <Typography>{t('collections.loadingContent')}</Typography>
            ) : (
                <>
                    <Box display="grid" gridTemplateColumns="repeat(12, 1fr)" gap={3}>
                        {content.map((contentProfile) => (
                            <Box
                                gridColumn={{ xs: 'span 12', sm: 'span 6', md: 'span 4' }}
                                key={contentProfile.id}
                            >
                                <ContentCard
                                    item={contentProfile}
                                    watch={watch}
                                    onOpenDetails={() =>
                                        navigate(
                                            withReturnPath(
                                                `/content/${getContentId(contentProfile)}/library?context=library&id=${contentProfile.user}`,
                                                returnPathFromLocation(location),
                                            ),
                                        )
                                    }
                                />
                            </Box>
                        ))}
                    </Box>

                    {content.length === 0 && (
                        <Typography variant="body1" color="text.secondary" align="center" sx={{ mt: 4 }}>
                            {searchDebounced
                                ? t('collections.emptySearch')
                                : t('collections.emptyContent')}
                        </Typography>
                    )}

                    {totalCount > 0 && (
                        <TablePagination
                            component="div"
                            count={totalCount}
                            page={page}
                            onPageChange={handleChangePage}
                            rowsPerPage={rowsPerPage}
                            onRowsPerPageChange={handleChangeRowsPerPage}
                            rowsPerPageOptions={[24, 48, 96]}
                            labelRowsPerPage={t('pagination.rowsPerPage')}
                            sx={{ mt: 2 }}
                        />
                    )}
                </>
            )}
            <InlineContentStage
                watch={watch}
                onOpenDetails={(item) =>
                    navigate(
                        withReturnPath(
                            `/content/${getContentId(item)}/library?context=library&id=${item.user}`,
                            returnPathFromLocation(location),
                        ),
                    )
                }
            />
        </Box>
    );
};

export default Collection;
