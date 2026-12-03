import React, { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import {
  Box,
  Typography,
  IconButton,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Paper,
  Button,
  Alert,
  Chip,
  Link as MuiLink,
  Divider,
  TextField,
  FormControlLabel,
  Switch,
  TablePagination,
} from '@mui/material';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import OpenInNewIcon from '@mui/icons-material/OpenInNew';
import AddIcon from '@mui/icons-material/Add';
import EditIcon from '@mui/icons-material/Edit';
import SaveIcon from '@mui/icons-material/Save';
import CancelIcon from '@mui/icons-material/Cancel';
import { useTranslation } from 'react-i18next';
import contentApi from '../api/contentApi';
import LibrarySelectMultiple from './LibrarySelectMultiple';

const DEFAULT_PAGE_SIZE = 24;

const CollectionEditContent = () => {
  const { t } = useTranslation('content');
  const { collectionId } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const [collectionData, setCollectionData] = useState([]);
  const [collectionName, setCollectionName] = useState('');
  const [collectionDescription, setCollectionDescription] = useState('');
  const [editingName, setEditingName] = useState(false);
  const [tempCollectionName, setTempCollectionName] = useState('');
  const [editingDescription, setEditingDescription] = useState(false);
  const [tempDescription, setTempDescription] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);
  const [savingName, setSavingName] = useState(false);
  const [savingDescription, setSavingDescription] = useState(false);
  const [savingPrivacy, setSavingPrivacy] = useState(false);
  const [isPublic, setIsPublic] = useState(false);
  const [bannerUrl, setBannerUrl] = useState('');
  const [bannerFile, setBannerFile] = useState(null);
  const [bannerPreview, setBannerPreview] = useState('');
  const [savingBanner, setSavingBanner] = useState(false);
  const [showAddContent, setShowAddContent] = useState(false);
  const [metaReady, setMetaReady] = useState(false);
  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(DEFAULT_PAGE_SIZE);
  const [totalCount, setTotalCount] = useState(0);

  useEffect(() => {
    const fetchCollectionMeta = async () => {
      try {
        const collectionInfo = await contentApi.getCollection(collectionId);
        if (collectionInfo.is_owner === false) {
          navigate(`/content/collections/${collectionId}`, {
            replace: true,
            state: location.state,
          });
          setLoading(false);
          return;
        }
        setCollectionName(collectionInfo.name || '');
        setCollectionDescription(collectionInfo.description || '');
        setIsPublic(!!collectionInfo.is_public);
        setBannerUrl(collectionInfo.banner || '');
        setMetaReady(true);
      } catch (err) {
        console.error('Error fetching collection data:', err);
        setError(t('collectionEdit.loadError'));
        setLoading(false);
      }
    };

    fetchCollectionMeta();
  }, [collectionId, navigate, location.state, t]);

  const loadContentPage = useCallback(async () => {
    if (!metaReady) return;
    try {
      setLoading(true);
      setError(null);
      const contentData = await contentApi.getCollectionContent(collectionId, {
        page: page + 1,
        page_size: rowsPerPage,
      });
      const results = Array.isArray(contentData?.results)
        ? contentData.results
        : Array.isArray(contentData)
          ? contentData
          : [];
      setCollectionData(results);
      setTotalCount(
        typeof contentData?.count === 'number' ? contentData.count : results.length
      );
    } catch (err) {
      console.error('Error fetching collection content:', err);
      setError(t('collectionEdit.loadError'));
    } finally {
      setLoading(false);
    }
  }, [collectionId, metaReady, page, rowsPerPage, t]);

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

  const handleContentRemove = async (contentProfileId) => {
    try {
      setSaving(true);
      await contentApi.removeContentFromCollection(contentProfileId);
      const remainingOnPage = collectionData.length - 1;
      if (remainingOnPage === 0 && page > 0) {
        setPage((prev) => prev - 1);
      } else {
        await loadContentPage();
      }
      setSaving(false);
    } catch (err) {
      console.error('Error removing content:', err);
      setError(t('collectionEdit.removeError'));
      setSaving(false);
    }
  };

  const handleCancelAdd = () => {
    setShowAddContent(false);
  };

  const handleSaveAdd = async (selectedContentProfileIds) => {
    try {
      setSaving(true);
      await contentApi.addContentToCollection(collectionId, selectedContentProfileIds);
      setShowAddContent(false);
      setPage(0);
      setSaving(false);
      // page=0 may already be current; force reload
      const contentData = await contentApi.getCollectionContent(collectionId, {
        page: 1,
        page_size: rowsPerPage,
      });
      const results = Array.isArray(contentData?.results)
        ? contentData.results
        : Array.isArray(contentData)
          ? contentData
          : [];
      setCollectionData(results);
      setTotalCount(
        typeof contentData?.count === 'number' ? contentData.count : results.length
      );
    } catch (error) {
      console.error('Error adding content:', error);
      setError(t('collectionEdit.addError'));
      setSaving(false);
    }
  };

  const handleStartEditName = () => {
    setTempCollectionName(collectionName);
    setEditingName(true);
  };

  const handleCancelEditName = () => {
    setEditingName(false);
    setTempCollectionName('');
  };

  const handleSaveName = async () => {
    if (!tempCollectionName.trim()) {
      setError(t('collectionEdit.nameEmpty'));
      return;
    }

    try {
      setSavingName(true);
      const updatedCollection = await contentApi.updateCollection(collectionId, {
        name: tempCollectionName.trim(),
      });
      setCollectionName(updatedCollection.name);
      setEditingName(false);
      setSavingName(false);
    } catch (err) {
      console.error('Error updating collection name:', err);
      setError(t('collectionEdit.nameUpdateError'));
      setSavingName(false);
    }
  };

  const handleStartEditDescription = () => {
    setTempDescription(collectionDescription);
    setEditingDescription(true);
  };

  const handleCancelEditDescription = () => {
    setEditingDescription(false);
    setTempDescription('');
  };

  const handleSaveDescription = async () => {
    const next = (tempDescription || '').trim();
    if (next.length > 300) {
      setError(t('collectionEdit.descriptionMax'));
      return;
    }

    try {
      setSavingDescription(true);
      setError(null);
      const updatedCollection = await contentApi.updateCollection(collectionId, {
        description: next,
      });
      setCollectionDescription(updatedCollection.description || '');
      setEditingDescription(false);
      setSavingDescription(false);
    } catch (err) {
      console.error('Error updating collection description:', err);
      setError(t('collectionEdit.descriptionUpdateError'));
      setSavingDescription(false);
    }
  };

  const handleBannerSelected = (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (file.size > 3 * 1024 * 1024) {
      setError(t('collectionEdit.bannerTooLarge'));
      event.target.value = '';
      return;
    }
    setError(null);
    setBannerFile(file);
    setBannerPreview(URL.createObjectURL(file));
  };

  const handleSaveBanner = async () => {
    if (!bannerFile) return;
    try {
      setSavingBanner(true);
      setError(null);
      const updated = await contentApi.updateCollectionBanner(collectionId, bannerFile);
      setBannerUrl(updated.banner || '');
      setBannerFile(null);
      setBannerPreview('');
    } catch (err) {
      console.error('Error updating collection banner:', err);
      const bannerMessage = err.response?.data?.banner;
      setError(
        Array.isArray(bannerMessage) ? bannerMessage[0] : t('collectionEdit.bannerError'),
      );
    } finally {
      setSavingBanner(false);
    }
  };

  const handleClearBanner = async () => {
    try {
      setSavingBanner(true);
      setError(null);
      await contentApi.clearCollectionBanner(collectionId);
      setBannerUrl('');
      setBannerFile(null);
      setBannerPreview('');
    } catch (err) {
      console.error('Error removing collection banner:', err);
      setError(t('collectionEdit.bannerError'));
    } finally {
      setSavingBanner(false);
    }
  };

  const handleTogglePublic = async (event) => {
    const next = event.target.checked;
    try {
      setSavingPrivacy(true);
      setError(null);
      const updated = await contentApi.updateCollection(collectionId, { is_public: next });
      setIsPublic(!!updated.is_public);
    } catch (err) {
      console.error('Error updating collection visibility:', err);
      setError(t('collectionEdit.visibilityError'));
    } finally {
      setSavingPrivacy(false);
    }
  };

  const filterContent = (content) => {
    const isInCollection = content.collection === parseInt(collectionId);
    return !isInCollection;
  };

  if (loading && collectionData.length === 0 && !error) {
    return <Typography>{t('collections.loadingContent')}</Typography>;
  }
  if (error && !metaReady) {
    return <Alert severity="error">{error}</Alert>;
  }

  if (showAddContent) {
    return (
      <LibrarySelectMultiple
        title={t('collectionEdit.addTitle')}
        description={t('collectionEdit.addDescription')}
        onCancel={handleCancelAdd}
        onSave={handleSaveAdd}
        filterFunction={filterContent}
        contextName={collectionName}
      />
    );
  }

  return (
    <Box sx={{ pt: 12, px: 3, maxWidth: 1200, mx: 'auto' }}>
      <Paper sx={{ p: 3 }}>
        <Box sx={{ display: 'flex', alignItems: 'center', mb: 3, flexWrap: 'wrap', gap: 2 }}>
          <IconButton
            onClick={() =>
              navigate(`/content/collections/${collectionId}`, {
                replace: true,
                state: location.state,
              })
            }
            sx={{ mr: 1 }}
          >
            <ArrowBackIcon />
          </IconButton>
          <Box sx={{ display: 'flex', alignItems: 'center', flexGrow: 1, gap: 1, minWidth: 300 }}>
            {editingName ? (
              <>
                <TextField
                  value={tempCollectionName}
                  onChange={(e) => setTempCollectionName(e.target.value)}
                  variant="outlined"
                  size="small"
                  sx={{ flexGrow: 1 }}
                  disabled={savingName}
                  autoFocus
                />
                <IconButton onClick={handleSaveName} disabled={savingName} color="primary">
                  <SaveIcon />
                </IconButton>
                <IconButton onClick={handleCancelEditName} disabled={savingName}>
                  <CancelIcon />
                </IconButton>
              </>
            ) : (
              <>
                <Typography variant="h4" sx={{ flexGrow: 1 }}>
                  {collectionName}
                </Typography>
                <IconButton onClick={handleStartEditName} size="small" sx={{ ml: 1 }}>
                  <EditIcon fontSize="small" />
                </IconButton>
              </>
            )}
          </Box>
          <Button
            variant="contained"
            color="primary"
            startIcon={<AddIcon />}
            onClick={() => setShowAddContent(true)}
            sx={{ ml: 'auto' }}
          >
            {t('collectionEdit.addFromLibrary')}
          </Button>
        </Box>

        {error && (
          <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError(null)}>
            {error}
          </Alert>
        )}

        <Box sx={{ mb: 2 }}>
          {editingDescription ? (
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
              <TextField
                label={t('collectionEdit.shortDescription')}
                value={tempDescription}
                onChange={(e) => setTempDescription(e.target.value)}
                multiline
                minRows={2}
                maxRows={4}
                fullWidth
                disabled={savingDescription}
                inputProps={{ maxLength: 300 }}
                helperText={`${(tempDescription || '').length}/300`}
                autoFocus
              />
              <Box sx={{ display: 'flex', gap: 1 }}>
                <IconButton
                  onClick={handleSaveDescription}
                  disabled={savingDescription}
                  color="primary"
                  size="small"
                >
                  <SaveIcon />
                </IconButton>
                <IconButton
                  onClick={handleCancelEditDescription}
                  disabled={savingDescription}
                  size="small"
                >
                  <CancelIcon />
                </IconButton>
              </Box>
            </Box>
          ) : (
            <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 1 }}>
              <Typography
                variant="body2"
                color={collectionDescription ? 'text.secondary' : 'text.disabled'}
                sx={{ flexGrow: 1 }}
              >
                {collectionDescription || t('collectionEdit.noDescription')}
              </Typography>
              <IconButton onClick={handleStartEditDescription} size="small">
                <EditIcon fontSize="small" />
              </IconButton>
            </Box>
          )}
        </Box>

        <Box sx={{ mb: 2 }}>
          <Typography variant="body2">{t('collectionEdit.banner')}</Typography>
          <Typography variant="caption" color="text.secondary" display="block" sx={{ mb: 1 }}>
            {t('collectionEdit.bannerHelp')}
          </Typography>
          {(bannerPreview || bannerUrl) ? (
            <Box
              component="img"
              src={bannerPreview || bannerUrl}
              alt={t('collections.bannerAlt', { name: collectionName })}
              sx={{
                width: '100%',
                maxHeight: 220,
                objectFit: 'cover',
                borderRadius: 1,
                mb: 1,
                display: 'block',
                bgcolor: 'action.hover',
              }}
            />
          ) : (
            <Typography variant="body2" color="text.disabled" sx={{ mb: 1 }}>
              {t('collectionEdit.bannerEmpty')}
            </Typography>
          )}
          <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
            <Button variant="outlined" component="label" disabled={savingBanner}>
              {(bannerUrl || bannerFile) ? t('collectionEdit.bannerReplace') : t('collectionEdit.bannerUpload')}
              <input
                type="file"
                accept="image/*"
                hidden
                onChange={handleBannerSelected}
              />
            </Button>
            {bannerFile && (
              <Button variant="contained" onClick={handleSaveBanner} disabled={savingBanner}>
                {savingBanner ? t('collectionEdit.bannerSaving') : t('collectionEdit.bannerSave')}
              </Button>
            )}
            {bannerUrl && !bannerFile && (
              <Button variant="text" color="inherit" onClick={handleClearBanner} disabled={savingBanner}>
                {t('collectionEdit.bannerRemove')}
              </Button>
            )}
          </Box>
        </Box>

        <Box sx={{ mb: 2 }}>
          <FormControlLabel
            control={
              <Switch
                checked={isPublic}
                onChange={handleTogglePublic}
                disabled={savingPrivacy}
                color="primary"
              />
            }
            label={
              <Box>
                <Typography variant="body2" component="span" display="block">
                  {t('collectionEdit.public')}
                </Typography>
                <Typography variant="caption" color="text.secondary" display="block">
                  {t('collectionEdit.publicHelp')}
                </Typography>
              </Box>
            }
          />
        </Box>

        <Divider sx={{ my: 3 }} />

        <Typography variant="h6" sx={{ mb: 2 }}>
          {t('collectionEdit.inCollection', { value: totalCount })}
        </Typography>

        <TableContainer>
          <Table>
            <TableHead>
              <TableRow>
                <TableCell>{t('common.title')}</TableCell>
                <TableCell>{t('common.type')}</TableCell>
                <TableCell>{t('common.author')}</TableCell>
                <TableCell>{t('actions.view')}</TableCell>
                <TableCell>{t('common.actions')}</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {collectionData.map((content) => (
                <TableRow key={content.id} hover sx={{ cursor: 'pointer' }}>
                  <TableCell>{content.title || t('common.untitled')}</TableCell>
                  <TableCell>
                    <Chip label={content.content.media_type} size="small" color="primary" />
                  </TableCell>
                  <TableCell>{content.author || t('common.unknownAuthor')}</TableCell>
                  <TableCell>
                    <MuiLink
                      href={`/content/${content.content.id}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      sx={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 0.5,
                        color: 'primary.main',
                        textDecoration: 'none',
                        '&:hover': {
                          textDecoration: 'underline',
                        },
                      }}
                    >
                      {t('actions.view')}
                      <OpenInNewIcon fontSize="small" />
                    </MuiLink>
                  </TableCell>
                  <TableCell>
                    <Button
                      variant="outlined"
                      color="error"
                      size="small"
                      onClick={() => handleContentRemove(content.id)}
                      disabled={saving}
                    >
                      {t('actions.remove')}
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
              {collectionData.length === 0 && (
                <TableRow>
                  <TableCell colSpan={5} align="center">
                    {t('collectionEdit.empty')}
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </TableContainer>

        {totalCount > 0 && (
          <TablePagination
            component="div"
            count={totalCount}
            page={page}
            onPageChange={handleChangePage}
            rowsPerPage={rowsPerPage}
            onRowsPerPageChange={handleChangeRowsPerPage}
            rowsPerPageOptions={[24, 48, 96]}
            labelRowsPerPage={t('pagination.perPage')}
            labelDisplayedRows={({ from, to, count }) =>
              count !== -1
                ? t('pagination.range', { from, to, total: count })
                : t('pagination.rangeMore', { from, to })
            }
            sx={{ mt: 1, borderTop: 1, borderColor: 'divider' }}
          />
        )}
      </Paper>
    </Box>
  );
};

export default CollectionEditContent;
