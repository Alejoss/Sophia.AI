import React, { useState, useContext } from "react";
import {
  Box,
  Typography,
  Paper,
  Card,
  CardContent,
  CardMedia,
  Button,
  Chip,
  Stack,
  CardActions,
  Avatar,
  Divider,
  IconButton,
  Tooltip,
  Snackbar,
  Alert } from
"@mui/material";
import { useNavigate, Link, useLocation } from "react-router-dom";
import { resolveMediaUrl } from "../utils/fileUtils";
import { returnPathFromLocation, withReturnPath } from "../utils/urlUtils";
import DescriptionIcon from "@mui/icons-material/Description";
import PictureAsPdfIcon from "@mui/icons-material/PictureAsPdf";
import ArticleIcon from "@mui/icons-material/Article";
import OpenInNewIcon from "@mui/icons-material/OpenInNew";
import VideocamIcon from "@mui/icons-material/Videocam";
import AudiotrackIcon from "@mui/icons-material/Audiotrack";
import LinkIcon from "@mui/icons-material/Link";
import ImageIcon from "@mui/icons-material/Image";
import PersonIcon from "@mui/icons-material/Person";
import VisibilityIcon from "@mui/icons-material/Visibility";
import VisibilityOffIcon from "@mui/icons-material/VisibilityOff";
import ThumbUpIcon from "@mui/icons-material/ThumbUp";
import ThumbDownIcon from "@mui/icons-material/ThumbDown";
import CalendarTodayIcon from "@mui/icons-material/CalendarToday";
import AccessTimeIcon from "@mui/icons-material/AccessTime";
import StorageIcon from "@mui/icons-material/Storage";
import FolderIcon from "@mui/icons-material/Folder";
import SearchIcon from "@mui/icons-material/Search";
import CloseIcon from "@mui/icons-material/Close";
import SubtitlesIcon from "@mui/icons-material/Subtitles";
import VerifiedIcon from "@mui/icons-material/Verified";
import { formatFileSize } from "../utils/fileUtils";
import { LOGIN_PATH } from "../utils/authErrorHandler";
import { useTranslation } from "react-i18next";
import { useDateLocales } from "../hooks/useDateLocales";
import { AuthContext } from "../context/AuthContext";
import VoteComponent from "../votes/VoteComponent";
import {
  SequentialThumbnail,
  buildListingThumbnailSources,
  buildMediaPreviewThumbnailSources } from
"./ContentListingThumbnail";
import DurationBadge from "./DurationBadge";
import { formatDurationMs } from "./formatDuration";

const ContentDisplay = ({
  content,
  variant = "simple", // 'simple', 'preview', 'card', 'detailed'
  showActions = false,
  onRemove,
  onEdit,
  onClick,
  onOpen,
  onOpenDetails,
  maxImageHeight = 300,
  showAuthor = true,
  showTitle = true,
  additionalActions,
  topicId = null,
  showSuggestFileButton = false,
  onSuggestFile = null
}) => {
  const { t } = useTranslation("content");
  const { intl } = useDateLocales();
  const [renderError, setRenderError] = useState(null);
  const [snackbar, setSnackbar] = useState({
    open: false,
    message: "",
    severity: "success"
  });
  const navigate = useNavigate();
  const location = useLocation();
  const { authState } = useContext(AuthContext) || {};
  const isAuthenticated = Boolean(authState?.isAuthenticated);
  const loginHref = `${LOGIN_PATH}?next=${encodeURIComponent(
    `${location.pathname}${location.search || ""}`
  )}`;

  if (!content) {
    return null;
  }

  // Get appropriate data from either content or content_profile
  const profile = content.selected_profile || content;
  const title = profile.title || content.original_title || t("common.untitled");
  const author = profile.author || content.original_author;

  // For preview mode, expect the PreviewContentProfileSerializer structure
  // which has a nested 'content' field. Merge file_details from root when API flattens them.
  const contentData = content.content || content;
  const mediaType = contentData.media_type || "";
  const fileDetails = content.file_details || contentData.file_details;
  /** External page URL (YouTube, etc.). Never use file_details.url here — the API sets that to the storage file URL. */
  const contentExternalUrl = content.url ?? contentData?.url ?? null;
  const favicon = contentData.favicon;
  const selectedProfileThumbnail = content?.selected_profile?.thumbnail;
  const selectedProfileThumbnailPreview = content?.selected_profile?.thumbnail_preview;
  const previewProfileThumbnail = content?.thumbnail;
  const previewProfileThumbnailPreview = content?.thumbnail_preview;
  const customThumbnail = selectedProfileThumbnail || previewProfileThumbnail;
  /** Downsized WebP when available; falls back to full custom thumbnail or OG. */
  const customThumbnailForDisplay =
  selectedProfileThumbnailPreview ||
  previewProfileThumbnailPreview ||
  customThumbnail;
  const hasFileAvailable = Boolean(
    fileDetails?.file || content?.has_file_available || contentData?.has_file_available
  );
  const hasTranscript = Boolean(
    contentData?.has_transcript ?? content?.has_transcript
  );
  const transcriptBtcAnchored = Boolean(
    contentData?.transcript_btc_anchored ?? content?.transcript_btc_anchored
  );

  // Debug logging for preview mode (moved after variable declarations)


  // Helper function to format date
  const formatDate = (dateString) => {
    if (!dateString) return null;
    try {
      const raw = String(dateString);
      // Date-only values are calendar dates. Parsing them as UTC shifts the day
      // for timezones behind UTC.
      const dateOnly = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
      const date = dateOnly
        ? new Date(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3]))
        : new Date(raw);
      return date.toLocaleDateString(intl);
    } catch (error) {
      console.error("Error formatting date:", error);
      return null;
    }
  };

  // Shown date: the work's own date, then the catalog record, then the file row.
  const cardDate =
    contentData.authored_on ||
    contentData.created_at ||
    fileDetails?.uploaded_at;
  const durationLabel = formatDurationMs(contentData.duration_ms);

  const formatDateTime = (dateString) => {
    if (!dateString) return null;
    try {
      return new Date(dateString).toLocaleString(intl);
    } catch (error) {
      console.error("Error formatting datetime:", error);
      return null;
    }
  };

  /** Friendly site name for "Copiar URL - YouTube" style labels (from full or partial URL). */
  const getSourceSiteLabel = (urlString) => {
    if (!urlString || typeof urlString !== "string") return t("display.sourceFallback");
    const trimmed = urlString.trim();
    if (!trimmed) return t("display.sourceFallback");
    try {
      const href = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
      const hostname = new URL(href).hostname.replace(/^www\./i, "").toLowerCase();
      const map = {
        "youtube.com": "YouTube",
        "youtu.be": "YouTube",
        "m.youtube.com": "YouTube",
        "vimeo.com": "Vimeo",
        "player.vimeo.com": "Vimeo",
        "dailymotion.com": "Dailymotion",
        "dai.ly": "Dailymotion",
        "facebook.com": "Facebook",
        "fb.watch": "Facebook",
        "instagram.com": "Instagram",
        "twitter.com": "X",
        "x.com": "X",
        "soundcloud.com": "SoundCloud",
        "spotify.com": "Spotify",
        "open.spotify.com": "Spotify",
        "archive.org": "Internet Archive",
        "drive.google.com": "Google Drive",
        "docs.google.com": "Google Docs",
        "twitch.tv": "Twitch",
        "tiktok.com": "TikTok"
      };
      if (map[hostname]) return map[hostname];
      const parts = hostname.split(".").filter(Boolean);
      const base = parts.length >= 2 ? parts[parts.length - 2] : parts[0] || hostname;
      if (!base) return t("display.sourceFallback");
      return base.charAt(0).toUpperCase() + base.slice(1);
    } catch {
      return t("display.sourceFallback");
    }
  };

  const getCopyUrlTarget = () => {
    const external = contentExternalUrl && String(contentExternalUrl).trim();
    if (external) return resolveMediaUrl(external);
    if (isAuthenticated && fileDetails?.file) {
      return resolveMediaUrl(fileDetails.file);
    }
    return null;
  };

  const renderMediaTypeRow = () => {
    const mt = (contentData.media_type || "").toUpperCase();
    const label = ["VIDEO", "AUDIO", "IMAGE", "TEXT"].includes(mt)
      ? t(`mediaType.${mt}`)
      : (mt ? mt.charAt(0) + mt.slice(1).toLowerCase() : t("common.contentFallback"));
    const iconSx = { fontSize: 28, color: "primary.main", opacity: 0.9 };
    let icon = <DescriptionIcon sx={iconSx} />;
    if (mt === "VIDEO") icon = <VideocamIcon sx={iconSx} />;else
    if (mt === "AUDIO") icon = <AudiotrackIcon sx={iconSx} />;else
    if (mt === "IMAGE") icon = <ImageIcon sx={iconSx} />;else
    if (mt === "TEXT")
    icon = contentExternalUrl ? <LinkIcon sx={iconSx} /> : <ArticleIcon sx={iconSx} />;

    return (
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          gap: 1.5,
          py: 0.75,
          px: 1,
          borderRadius: 1,
          bgcolor: "action.hover",
          width: "fit-content",
          maxWidth: "100%"
        }}>
        
        {icon}
        <Typography variant="body2" fontWeight={600} color="text.primary">
          {label}
        </Typography>
      </Box>);

  };

  const getFileUrlFromContent = () => {
    try {
      if (isAuthenticated && fileDetails?.file) {
        return resolveMediaUrl(fileDetails.url ?? fileDetails.file);
      }
      const external = contentExternalUrl && String(contentExternalUrl).trim();
      if (external) return resolveMediaUrl(external);
      return null;
    } catch (error) {
      console.error("Error getting file URL:", error);
      setRenderError(t("display.fileUrlError", { message: error.message }));
      return null;
    }
  };

  /** File URL when available; otherwise external page URL. */
  const getOpenableContentUrl = () => getFileUrlFromContent();

  const openContentInNewTab = () => {
    const url = getOpenableContentUrl();
    if (url) window.open(url, "_blank", "noopener,noreferrer");
  };

  const getMediaTypeIcon = (content) => {
    const iconProps = {
      fontSize: "large",
      sx: { opacity: 0.7, color: "text.secondary" }
    };

    // Use media_type from serializer
    const mediaType = content.media_type?.toUpperCase();

    switch (mediaType) {
      case "VIDEO":
        return <VideocamIcon {...iconProps} />;
      case "AUDIO":
        return <AudiotrackIcon {...iconProps} />;
      case "TEXT":
        // If content has URL, show link icon; otherwise show article icon
        // PDF detection should come from serializer if needed
        return content.url ? <LinkIcon {...iconProps} /> : <ArticleIcon {...iconProps} />;
      case "IMAGE":
        return <ImageIcon {...iconProps} />;
      default:
        return <DescriptionIcon {...iconProps} />;
    }
  };

  const showSnackbar = (message, severity = "success") => {
    setSnackbar({ open: true, message, severity });
  };

  const handleCopyUrl = async (valueToCopy) => {
    if (!valueToCopy) {
      showSnackbar(t("display.noUrlToCopy"), "warning");
      return;
    }

    try {
      await navigator.clipboard.writeText(valueToCopy);
      showSnackbar(t("display.urlCopied"), "success");
    } catch (error) {
      console.error("Failed to copy URL:", error);
      showSnackbar(t("display.urlCopyError"), "error");
    }
  };

  const handleCloseSnackbar = (_, reason) => {
    if (reason === "clickaway") return;
    setSnackbar((prev) => ({ ...prev, open: false }));
  };

  const renderLoginToAccessFile = (message) => (
    <Box
      sx={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: 1,
        width: "100%",
        py: 3,
        px: 2,
        bgcolor: "grey.100",
        borderRadius: 0.5,
      }}
    >
      <Typography color="text.secondary" align="center">
        {message}
      </Typography>
      <Button component={Link} to={loginHref} size="small" variant="outlined">
        {t("display.signIn")}
      </Button>
    </Box>
  );

  const renderContentByType = () => {
    const mediaTypeUpper = contentData.media_type?.toUpperCase();
    const fileUrl = getFileUrlFromContent();

    // Debug logging for detailed mode


    // Function to handle content clicks
    const handleContentClick = () => {
      if (fileUrl) window.open(fileUrl, "_blank");
    };

    // Check if content is clickable
    const isClickable = Boolean(fileUrl);

    switch (mediaTypeUpper) {
      case "IMAGE":{
          const thumbUrl = customThumbnailForDisplay || fileUrl;
          if (!thumbUrl) {
            console.warn("No file URL found for image content:", contentData);
            if (!isAuthenticated && hasFileAvailable) {
              return renderLoginToAccessFile(t("display.signInImage"));
            }
            return (
              <Box
                sx={{
                  display: "flex",
                  justifyContent: "center",
                  alignItems: "center",
                  width: "100%",
                  height: 200,
                  bgcolor: "grey.100",
                  borderRadius: 0.5
                }}>
                
              <Typography color="text.secondary">
                {t("display.imageUnavailable")}
              </Typography>
            </Box>);

          }

          return (
            <Box
              sx={{
                display: "flex",
                justifyContent: "center",
                alignItems: "center",
                width: "100%",
                maxHeight: maxImageHeight,
                overflow: "hidden",
                borderRadius: 1,
                border: "1px solid",
                borderColor: "divider",
                cursor: isClickable ? "pointer" : "default",
                "&:hover": isClickable ?
                {
                  boxShadow: 2,
                  borderColor: "primary.main"
                } :
                {}
              }}
              onClick={isClickable ? handleContentClick : undefined}
              title={isClickable ? t("display.openImage") : undefined}>
              
            <img
                src={thumbUrl}
                alt={title || contentData.original_title || t("display.imageAlt")}
                loading={variant === "detailed" ? "eager" : "lazy"}
                fetchPriority={variant === "detailed" ? "high" : undefined}
                style={{
                  maxWidth: "100%",
                  maxHeight: maxImageHeight,
                  objectFit: "contain"
                }}
                onError={(e) => {
                  console.error(
                    "Image failed to load in detailed mode:",
                    thumbUrl
                  );
                  e.target.style.display = "none";
                  e.target.nextSibling.style.display = "flex";
                }} />
              
            <Box
                sx={{
                  display: "none",
                  justifyContent: "center",
                  alignItems: "center",
                  width: "100%",
                  height: 200,
                  bgcolor: "grey.100",
                  color: "text.secondary"
                }}>
                
              <Typography color="text.primary">{t("display.imageLoadError")}</Typography>
            </Box>
          </Box>);

        }
      case "VIDEO":
        if (!fileUrl || !fileDetails?.file) {
          const previewSources = buildMediaPreviewThumbnailSources({
            customThumbnailForDisplay,
            ogImage: fileDetails?.og_image,
            mediaType: mediaTypeUpper
          });
          if (previewSources.length > 0) {
            return (
              <Box
                sx={{
                  display: "flex",
                  justifyContent: "center",
                  alignItems: "center",
                  width: "100%",
                  height: 200,
                  bgcolor: "grey.100",
                  borderRadius: 0.5,
                  overflow: "hidden",
                  border: "1px solid",
                  borderColor: "divider",
                  position: "relative"
                }}>
                
                <SequentialThumbnail
                  sources={previewSources}
                  loading={variant === "detailed" ? "eager" : "lazy"}
                  fetchPriority={variant === "detailed" ? "high" : undefined}
                  fallback={
                  <Typography color="text.secondary">
                      {t("display.videoUnavailable")}
                    </Typography>
                  } />
                <DurationBadge durationMs={contentData.duration_ms} />
                
              </Box>);

          }
          if (!isAuthenticated && hasFileAvailable) {
            return renderLoginToAccessFile(t("display.signInVideo"));
          }
          return (
            <Box
              sx={{
                display: "flex",
                justifyContent: "center",
                alignItems: "center",
                width: "100%",
                height: 200,
                bgcolor: "grey.100",
                borderRadius: 0.5
              }}>
              
              <Typography color="text.secondary">
                {t("display.videoUnavailable")}
              </Typography>
            </Box>);

        }

        return (
          <Box
            sx={{
              width: "100%",
              maxWidth: "800px",
              mx: "auto"
            }}>
            
            <video controls style={{ width: "100%" }} src={fileUrl}>
              Tu navegador no admite la etiqueta de video.
            </video>
          </Box>);

      case "AUDIO":
        if (!fileUrl || !fileDetails?.file) {
          const previewSources = buildMediaPreviewThumbnailSources({
            customThumbnailForDisplay,
            ogImage: fileDetails?.og_image,
            mediaType: mediaTypeUpper
          });
          if (previewSources.length > 0) {
            return (
              <Box
                sx={{
                  display: "flex",
                  justifyContent: "center",
                  alignItems: "center",
                  width: "100%",
                  height: 100,
                  bgcolor: "grey.100",
                  borderRadius: 0.5,
                  overflow: "hidden",
                  border: "1px solid",
                  borderColor: "divider",
                  position: "relative"
                }}>
                
                <SequentialThumbnail
                  sources={previewSources}
                  loading={variant === "detailed" ? "eager" : "lazy"}
                  fetchPriority={variant === "detailed" ? "high" : undefined}
                  fallback={
                  <Typography color="text.secondary">
                      {t("display.audioUnavailable")}
                    </Typography>
                  } />
                <DurationBadge durationMs={contentData.duration_ms} />
                
              </Box>);

          }
          if (!isAuthenticated && hasFileAvailable) {
            return renderLoginToAccessFile(t("display.signInAudio"));
          }
          return (
            <Box
              sx={{
                display: "flex",
                justifyContent: "center",
                alignItems: "center",
                width: "100%",
                height: 100,
                bgcolor: "grey.100",
                borderRadius: 0.5
              }}>
              
              <Typography color="text.secondary">
                {t("display.audioUnavailable")}
              </Typography>
            </Box>);

        }

        return (
          <Box
            sx={{
              width: "100%",
              maxWidth: "600px",
              mx: "auto"
            }}>
            
            <audio controls style={{ width: "100%" }} src={fileUrl}>
              {t("display.audioUnsupported")}
            </audio>
          </Box>);

      case "TEXT":{
          const textPreviewSources = buildMediaPreviewThumbnailSources({
            customThumbnailForDisplay,
            ogImage: fileDetails?.og_image,
            mediaType: mediaTypeUpper
          });
          const textOpenUrl = fileUrl ?
          fileUrl :
          contentExternalUrl && String(contentExternalUrl).trim() ?
          resolveMediaUrl(contentExternalUrl) :
          null;

          // Prefer cover/thumbnail when present (file-based books, OG, etc.)
          if (textPreviewSources.length > 0) {
            return (
              <Box
                sx={{
                  display: "flex",
                  justifyContent: "center",
                  alignItems: "center",
                  width: "100%",
                  maxHeight: maxImageHeight,
                  overflow: "hidden",
                  borderRadius: 0.5,
                  border: "1px solid",
                  borderColor: "divider",
                  bgcolor: "grey.50",
                  cursor: textOpenUrl ? "pointer" : "default",
                  "&:hover": textOpenUrl ?
                  {
                    boxShadow: 2,
                    borderColor: "primary.main"
                  } :
                  {}
                }}
                onClick={
                textOpenUrl ?
                () => window.open(textOpenUrl, "_blank", "noopener,noreferrer") :
                undefined
                }
                title={textOpenUrl ? t("display.openFile") : undefined}>
                
                <SequentialThumbnail
                  sources={textPreviewSources}
                  loading={variant === "detailed" ? "eager" : "lazy"}
                  fetchPriority={variant === "detailed" ? "high" : undefined}
                  imgStyle={{
                    width: "auto",
                    height: "auto",
                    maxWidth: "100%",
                    maxHeight: maxImageHeight,
                    objectFit: "contain",
                    display: "block"
                  }}
                  fallback={null} />
                
              </Box>);

          }

          // URL-only text content without a thumbnail
          if (contentExternalUrl && String(contentExternalUrl).trim()) {
            const resolvedExternal = resolveMediaUrl(contentExternalUrl);
            return (
              <Box
                sx={{
                  width: "100%",
                  maxWidth: "800px",
                  mx: "auto",
                  p: 2,
                  bgcolor: "grey.50",
                  borderRadius: 0.5,
                  border: "1px solid",
                  borderColor: "divider",
                  cursor: "pointer",
                  "&:hover": {
                    boxShadow: 2,
                    borderColor: "primary.main",
                    bgcolor: "grey.100"
                  }
                }}
                onClick={() => window.open(resolvedExternal, "_blank")}
                title={t("display.openUrl")}>
                
                <Typography variant="body1" color="text.primary">
                  {t("display.urlContent")}{" "}
                  <a
                    href={resolvedExternal}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{
                      color: "primary.main",
                      textDecoration: "none"
                    }}
                    onClick={(e) => e.stopPropagation()}>
                    
                    {contentExternalUrl}
                  </a>
                </Typography>
              </Box>);

          }

          // File-based TEXT without thumbnail: no empty preview box
          // (download / metadata live in Detalles del contenido)
          return null;
        }
      default:
        return (
          <Box
            sx={{
              display: "flex",
              justifyContent: "center",
              alignItems: "center",
              width: "100%",
              height: 100,
              bgcolor: "grey.100",
              borderRadius: 1
            }}>
            
            <Typography color="text.secondary">
              {t("display.unsupportedMedia", { type: mediaTypeUpper })}
            </Typography>
          </Box>);

    }
  };

  const renderMetadataSection = () => {
    if (variant === "detailed") {
      return (
        <Box sx={{ mt: 3 }}>
          <Typography variant="h6" gutterBottom color="text.secondary">
            {t("display.details")}
          </Typography>
          <Box
            sx={{
              display: "grid",
              gridTemplateColumns: {
                xs: "1fr", // Single column on mobile
                md: "1fr 1fr" // Two columns on medium+ screens
              },
              gap: 3,
              mt: 2
            }}>
            
            {/* File Information */}
            <Box>
              <Typography
                variant="subtitle2"
                color="text.secondary"
                gutterBottom>
                
                {t("display.fileInfo")}
              </Typography>
              <Stack spacing={1.5}>
                {renderMediaTypeRow()}

                {!hasFileAvailable &&
                <Typography variant="body2" color="text.secondary">
                    {contentExternalUrl && String(contentExternalUrl).trim() ?
                  t("display.noDownloadableFile") :
                  t("display.noRelatedFile")}
                  </Typography>
                }

                {isAuthenticated && fileDetails?.file &&
                <Box
                  sx={{
                    display: "flex",
                    flexWrap: "wrap",
                    alignItems: "center",
                    gap: 1
                  }}>
                  
                    <StorageIcon fontSize="small" color="action" />
                    <Typography variant="body2" color="text.primary">
                      {t("display.fileLabel")}
                    </Typography>
                    <Button
                    size="small"
                    variant="outlined"
                    onClick={() =>
                    window.open(resolveMediaUrl(fileDetails.url ?? fileDetails.file), "_blank")
                    }>
                    
                      {t("display.downloadFile")}
                    </Button>
                  </Box>
                }

                {!isAuthenticated && hasFileAvailable &&
                <Box
                  sx={{
                    display: "flex",
                    flexWrap: "wrap",
                    alignItems: "center",
                    gap: 1
                  }}>
                  
                    <StorageIcon fontSize="small" color="action" />
                    <Button
                      component={Link}
                      to={loginHref}
                      size="small"
                      variant="outlined">
                      
                      {t("display.signInToDownload")}
                    </Button>
                  </Box>
                }

                {durationLabel &&
                <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                    <AccessTimeIcon fontSize="small" color="action" />
                    <Typography variant="body2" color="text.primary">
                      {t("display.duration", { time: durationLabel })}
                    </Typography>
                  </Box>
                }

                {hasFileAvailable && fileDetails?.file_size != null && Number.isFinite(Number(fileDetails.file_size)) &&
                <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                    <StorageIcon fontSize="small" color="action" />
                    <Typography variant="body2" color="text.primary">
                      {t("display.fileSize", {
                        size: Number(fileDetails.file_size) === 0 ?
                          t("common.zeroBytes") :
                          formatFileSize(Number(fileDetails.file_size))
                      })}
                    </Typography>
                  </Box>
                }

                {profile?.created_at &&
                <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                    <CalendarTodayIcon fontSize="small" color="action" />
                    <Typography variant="body2" color="text.primary">
                      {t("display.profileCreated", { date: formatDateTime(profile.created_at) })}
                    </Typography>
                  </Box>
                }

                {(() => {
                  const copyTarget = getCopyUrlTarget();
                  if (!copyTarget) return null;
                  const site = getSourceSiteLabel(copyTarget);
                  return (
                    <Box
                      sx={{
                        display: "flex",
                        alignItems: "center",
                        gap: 1,
                        flexWrap: "wrap"
                      }}>
                      
                      <LinkIcon fontSize="small" color="action" />
                      <Button
                        size="small"
                        variant="text"
                        onClick={() => handleCopyUrl(copyTarget)}
                        sx={{ textTransform: "none" }}>
                        
                        {t("display.copyUrl", { site })}
                      </Button>
                    </Box>);

                })()}
              </Stack>
            </Box>

            {/* Shared By */}
            {profile?.user_username &&
            <Box>
                <Typography
                variant="subtitle2"
                color="text.secondary"
                gutterBottom>
                
                  {t("display.sharedBy")}
                </Typography>
                <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                  <PersonIcon fontSize="small" color="action" />
                  {profile?.user ?
                <Link
                  to={`/profiles/user_profile/${profile.user}`}
                  style={{
                    textDecoration: "none",
                    color: "inherit"
                  }}>
                  
                      <Typography
                    variant="body2"
                    color="primary"
                    sx={{
                      "&:hover": {
                        textDecoration: "underline"
                      }
                    }}>
                    
                        {profile.user_username}
                      </Typography>
                    </Link> :

                <Typography variant="body2" color="text.primary">
                      {profile.user_username}
                    </Typography>
                }
                </Box>
              </Box>
            }

            {/* Vote Information */}
            {contentData.vote_count !== undefined &&
            <Box>
                <Typography
                variant="subtitle2"
                color="text.secondary"
                gutterBottom>
                
                  {t("display.participation")}
                </Typography>
                <Stack spacing={1}>
                  <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                    <ThumbUpIcon fontSize="small" color="action" />
                    <Typography variant="body2" color="text.primary">
                      {t("display.votes", { value: contentData.vote_count })}
                    </Typography>
                  </Box>
                </Stack>
              </Box>
            }

            {(contentData.has_spanish_subtitles || contentData.has_spanish_dubbing) &&
            <Box>
                <Typography
                variant="subtitle2"
                color="text.secondary"
                gutterBottom>
                
                  {t("display.spanishAccess")}
                </Typography>
                <Stack spacing={1}>
                  {contentData.has_spanish_subtitles &&
                <Typography variant="body2" color="text.primary">
                      {t("display.subtitled")}
                    </Typography>
                }
                  {contentData.has_spanish_dubbing &&
                <Typography variant="body2" color="text.primary">
                      {t("display.dubbed")}
                    </Typography>
                }
                </Stack>
              </Box>
            }
          </Box>
        </Box>);

    }
    return null;
  };

  const renderContent = () => {
    try {
      if (renderError) {
        return (
          <Typography color="error" align="center" sx={{ p: 2 }}>
            {renderError}
          </Typography>);

      }

      switch (variant) {
        case "simple":
          return (
            <Box
              sx={{
                p: 1,
                "&:hover": { bgcolor: "action.hover" },
                cursor: onClick ? "pointer" : "default",
                borderRadius: 0.5,
                position: "relative"
              }}
              onClick={onClick}>
              
              {/* Remove button in top-left corner */}
              {onRemove &&
              <IconButton
                size="small"
                onClick={(e) => {
                  e.stopPropagation();
                  onRemove();
                }}
                sx={{
                  position: "absolute",
                  top: 4,
                  left: 4,
                  zIndex: 10,
                  bgcolor: "background.paper",
                  color: "text.primary",
                  boxShadow: 1,
                  "&:hover": {
                    bgcolor: "error.main",
                    color: "error.contrastText"
                  },
                  width: 24,
                  height: 24
                }}
                aria-label={t("display.removeAria")}>
                
                  <CloseIcon fontSize="small" />
                </IconButton>
              }
              <Box sx={{ display: "flex", alignItems: "center", gap: 2 }}>
                <Box
                  sx={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    width: 40,
                    height: 40,
                    borderRadius: "50%",
                    bgcolor: "background.default"
                  }}>
                  
                  {getMediaTypeIcon(content)}
                </Box>
                <Box sx={{ overflow: "hidden", flex: 1 }}>
                  <Typography
                    variant="subtitle1"
                    noWrap
                    sx={{
                      color: "text.primary",
                      fontWeight: "medium"
                    }}>
                    
                    {title}
                  </Typography>
                  {author &&
                  <Typography
                    variant="body2"
                    color="text.secondary"
                    noWrap
                    sx={{ fontSize: "0.8rem", mb: 0.5 }}>
                    
                      {t("common.byAuthor", { name: author })}
                    </Typography>
                  }
                  <Typography
                    variant="caption"
                    color="text.secondary"
                    sx={{ fontSize: "0.75rem" }}>
                    
                    {contentData.media_type}
                    {durationLabel ? ` · ${durationLabel}` : ""}
                  </Typography>
                </Box>
                {showActions && additionalActions &&
                <Box onClick={(e) => e.stopPropagation()}>
                    {additionalActions}
                  </Box>
                }
              </Box>
            </Box>);


        case "preview":
          // Fallback for malformed content data
          if (!content || typeof content !== "object") {
            return (
              <Box
                sx={{
                  p: 2,
                  border: "1px solid",
                  borderColor: "error.main",
                  borderRadius: 0.5,
                  backgroundColor: "error.light",
                  color: "error.contrastText"
                }}>
                
                <Typography variant="body2" color="text.primary">
                  {t("display.invalidData")}
                </Typography>
              </Box>);

          }

          return (
            <Box
              onClick={(e) => {
                // Handle clicks for different content types
                if (onClick) {
                  onClick(e);
                  return;
                }

                // Don't trigger if clicking on action buttons
                if (e.target.closest("[data-action-button]")) {
                  return;
                }

                // Prefer canonical content URL; otherwise open stored file
                if (contentExternalUrl && String(contentExternalUrl).trim()) {
                  window.open(resolveMediaUrl(contentExternalUrl), "_blank");
                } else if (isAuthenticated && fileDetails?.file) {
                  const fileUrl = resolveMediaUrl(fileDetails.url ?? fileDetails.file);
                  if (fileUrl) {
                    window.open(fileUrl, "_blank");
                  }
                }
              }}
              title={
              contentExternalUrl && String(contentExternalUrl).trim() ?
              t("display.openLinkTab") :
              fileDetails?.file ?
              t("display.openFileTab") :
              t("display.clickToView")
              }
              sx={{
                cursor: "pointer",
                display: "flex",
                flexDirection: {
                  xs: "column", // Stack vertically on mobile
                  sm: "row" // Side by side on small screens and up
                },
                alignItems: {
                  xs: "stretch", // Stretch to full width on mobile
                  sm: "flex-start" // Align to start on larger screens
                },
                gap: {
                  xs: 2, // Smaller gap on mobile
                  sm: 2 // Standard gap on larger screens
                },
                p: {
                  xs: 1.5, // Less padding on mobile
                  sm: 2 // Standard padding on larger screens
                },
                "&:hover": {
                  backgroundColor: "action.hover",
                  borderRadius: 0.5,
                  boxShadow: 2
                },
                position: "relative",
                border: "1px solid",
                borderColor: "divider",
                borderRadius: 0.5,
                minHeight: 100,
                transition: "all 0.2s ease-in-out",
                backgroundColor: "background.paper"
              }}>
              
              {/* Media Preview Section */}
              <Box
                sx={{
                  width: {
                    xs: "100%", // Full width on mobile
                    sm: 160 // Fixed width on larger screens
                  },
                  height: {
                    xs: 200, // Taller on mobile for better proportions
                    sm: 160 // Standard height on larger screens
                  },
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  backgroundColor: "background.default",
                  borderRadius: 0.5,
                  overflow: "hidden",
                  border: "1px solid",
                  borderColor: "divider",
                  flexShrink: 0,
                  boxShadow: 1,
                  position: "relative",
                  "& img": {
                    transition: "transform 0.2s ease-in-out",
                    cursor: "pointer"
                  },
                  "&:hover img": {
                    transform: "scale(1.05)"
                  }
                }}>
                
                <SequentialThumbnail
                  sources={buildListingThumbnailSources({
                    customThumbnailForDisplay,
                    hasImageFile:
                    isAuthenticated &&
                    contentData.media_type?.toUpperCase() === "IMAGE" &&
                    fileDetails?.file,
                    fileDetails,
                    favicon,
                    mediaType: contentData.media_type,
                    title,
                    resolveMediaUrl
                  })}
                  fallback={getMediaTypeIcon(contentData)}
                  loading="lazy" />
                <DurationBadge durationMs={contentData.duration_ms} />
                
              </Box>

              {/* Content Information Section */}
              <Box sx={{
                flex: 1,
                minWidth: 0,
                // Ensure content takes full width on mobile
                width: {
                  xs: "100%",
                  sm: "auto"
                }
              }}>
                <Typography
                  variant="subtitle1"
                  sx={{
                    fontWeight: "medium",
                    color: "text.primary",
                    mb: 0.5,
                    fontSize: {
                      xs: "1rem", // Slightly smaller on mobile
                      sm: "1.1rem" // Standard size on larger screens
                    }
                  }}>
                  
                  {title || t("common.noTitle")}
                </Typography>

                {showAuthor && author &&
                <Typography
                  variant="body2"
                  color="text.secondary"
                  sx={{ mb: 1 }}>
                  
                    {t("common.byAuthorEn", { name: author })}
                  </Typography>
                }

                {/* Open Graph Description */}
                {fileDetails?.og_description &&
                <Typography
                  variant="body2"
                  color="text.secondary"
                  sx={{
                    mb: 1,
                    display: "-webkit-box",
                    WebkitLineClamp: {
                      xs: 3, // Show more lines on mobile
                      sm: 2 // Standard 2 lines on larger screens
                    },
                    WebkitBoxOrient: "vertical",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    lineHeight: 1.4
                  }}>
                  
                    {fileDetails.og_description}
                  </Typography>
                }

                {/* Personal Note */}
                {profile?.personal_note &&
                <Typography
                  variant="body2"
                  color="text.secondary"
                  sx={{
                    mb: 1,
                    fontStyle: "italic",
                    display: "-webkit-box",
                    WebkitLineClamp: {
                      xs: 3, // Show more lines on mobile
                      sm: 2 // Standard 2 lines on larger screens
                    },
                    WebkitBoxOrient: "vertical",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    lineHeight: 1.4
                  }}>
                  
                    "{profile.personal_note}"
                  </Typography>
                }

                {/* Metadata Row */}
                <Box
                  sx={{
                    display: "flex",
                    flexWrap: "wrap",
                    gap: 1,
                    alignItems: "center",
                    mt: 1,
                    // Ensure chips don't overflow on mobile
                    "& .MuiChip-root": {
                      fontSize: {
                        xs: "0.75rem",
                        sm: "0.875rem"
                      }
                    }
                  }}>
                  
                  {/* Media Type Badge */}
                  <Chip
                    label={contentData.media_type || t("mediaType.unknown")}
                    size="small"
                    variant="outlined"
                    color="primary" />
                  

                  {/* Date - Priority: file upload date > content creation date */}
                  {cardDate &&
                  <Chip
                    icon={<CalendarTodayIcon />}
                    label={formatDate(cardDate)}
                    size="small"
                    variant="outlined" />

                  }

                  {contentData.has_spanish_subtitles &&
                  <Chip
                    label={t("display.subtitled")}
                    size="small"
                    variant="outlined"
                    color="success" />

                  }

                  {contentData.has_spanish_dubbing &&
                  <Chip
                    label={t("display.dubbed")}
                    size="small"
                    variant="outlined"
                    color="success" />

                  }

                  {/* Site Name for URLs */}
                  {fileDetails?.og_site_name &&
                  <Chip
                    label={fileDetails.og_site_name}
                    size="small"
                    variant="outlined"
                    color="secondary" />

                  }

                  {/* URL Indicator (external link only, not storage file URL) */}
                  {contentExternalUrl &&
                  <Chip
                    icon={<LinkIcon />}
                    label={t("common.url")}
                    size="small"
                    variant="outlined"
                    color="info" />

                  }

                  {hasFileAvailable &&
                  <Chip
                    icon={<StorageIcon />}
                    label={t("display.fileAvailable")}
                    size="small"
                    variant="outlined"
                    color="info" />

                  }

                  {hasTranscript &&
                  <Chip
                    icon={<SubtitlesIcon />}
                    label={t("display.transcriptAvailable")}
                    size="small"
                    variant="outlined"
                    color="info" />

                  }

                  {transcriptBtcAnchored &&
                  <Chip
                    icon={<VerifiedIcon />}
                    label={t("display.anchored")}
                    size="small"
                    variant="outlined"
                    color="success" />

                  }
                </Box>
              </Box>

              {/* Additional Actions */}
              {additionalActions &&
              <Box
                sx={{
                  flexShrink: 0,
                  alignSelf: {
                    xs: "stretch", // Full width on mobile
                    sm: "flex-start" // Auto width on larger screens
                  },
                  // Position actions below content on mobile
                  order: {
                    xs: 3, // After content on mobile
                    sm: 2 // After image on larger screens
                  }
                }}
                data-action-button>
                
                  {additionalActions}
                </Box>
              }

              {/* Details Link */}
              <Box
                sx={{
                  position: "absolute",
                  bottom: 8,
                  right: 8,
                  zIndex: 1,
                  // Hide on very small screens to avoid overlap
                  display: {
                    xs: "none",
                    sm: "block"
                  }
                }}
                data-action-button>
                
                <Tooltip title={t("display.viewDetails")}>
                  <IconButton
                    size="small"
                    onClick={(e) => {
                      e.stopPropagation();
                      const id = contentData.id || content.id;
                      const path = withReturnPath(
                        `/content/${id}/library`,
                        returnPathFromLocation(location),
                      );
                      window.open(path, '_blank', 'noopener,noreferrer');
                    }}
                    sx={{
                      bgcolor: "background.paper",
                      color: "text.secondary",
                      "&:hover": {
                        bgcolor: "action.hover",
                        color: "text.primary"
                      }
                    }}>
                    
                    <SearchIcon fontSize="small" />
                  </IconButton>
                </Tooltip>
              </Box>
            </Box>);


        case "card":
          // Function to handle card clicks when no onClick prop is provided
          const handleCardClick = (e) => {
            if (onOpen) {
              onOpen(e);
              return;
            }
            if (onClick) {
              onClick(e);
              return;
            }

            // Prefer canonical content URL; otherwise open stored file
            if (contentExternalUrl && String(contentExternalUrl).trim()) {
              window.open(resolveMediaUrl(contentExternalUrl), "_blank");
            } else if (isAuthenticated && (fileDetails?.file || fileDetails?.url)) {
              const fileUrl = resolveMediaUrl(fileDetails.url ?? fileDetails.file);
              if (fileUrl) {
                window.open(fileUrl, "_blank");
              }
            }
          };

          return (
            <Card
              sx={{
                height: "100%",
                display: "flex",
                flexDirection: "column",
                cursor: "pointer",
                position: "relative",
                "&:hover": {
                  boxShadow: 3,
                  transform: "translateY(-2px)",
                  transition: "all 0.2s ease-in-out"
                }
              }}
              onClick={handleCardClick}
              title={
              contentExternalUrl && String(contentExternalUrl).trim() ?
              t("display.openLinkTab") :
              fileDetails?.file ?
              t("display.openFileTab") :
              t("display.clickToView")
              }>
              
              {onOpenDetails &&
              <Tooltip title={t("watch.details")}>
                  <IconButton
                    size="small"
                    aria-label={t("watch.details")}
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenDetails(e);
                    }}
                    sx={{
                      position: "absolute",
                      top: 8,
                      right: 8,
                      zIndex: 2,
                      bgcolor: "background.paper",
                      color: "text.secondary",
                      "&:hover": {
                        bgcolor: "action.hover",
                        color: "text.primary"
                      }
                    }}>
                    
                    <SearchIcon fontSize="small" />
                  </IconButton>
                </Tooltip>
              }
              <CardMedia
                component="div"
                sx={{
                  height: {
                    xs: 180, // Taller on mobile for better proportions
                    sm: 140 // Standard height on larger screens
                  },
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  bgcolor: "background.paper",
                  position: "relative",
                  overflow: "hidden"
                }}>
                
                <SequentialThumbnail
                  sources={buildListingThumbnailSources({
                    customThumbnailForDisplay,
                    hasImageFile:
                    isAuthenticated &&
                    contentData.media_type?.toUpperCase() === "IMAGE" &&
                    fileDetails?.file,
                    fileDetails,
                    favicon,
                    mediaType: contentData.media_type,
                    title,
                    resolveMediaUrl,
                    openImageInNewTab: !onOpen
                  })}
                  fallback={getMediaTypeIcon(contentData)}
                  loading="lazy" />
                <DurationBadge durationMs={contentData.duration_ms} />
                
              </CardMedia>
              <CardContent sx={{
                flexGrow: 1,
                p: {
                  xs: 1.5, // Less padding on mobile
                  sm: 2 // Standard padding on larger screens
                }
              }}>
                {showTitle &&
                <Typography
                  gutterBottom
                  variant="h6"
                  component="div"
                  color="text.primary"
                  sx={{
                    fontSize: {
                      xs: "1.1rem", // Slightly smaller on mobile
                      sm: "1.25rem" // Standard size on larger screens
                    }
                  }}>
                  
                    {title}
                  </Typography>
                }
                {showAuthor && author &&
                <Typography variant="body2" color="text.secondary">
                    {t("common.byAuthorEn", { name: author })}
                  </Typography>
                }
                {profile?.user_username &&
                <Typography
                  variant="body2"
                  color="text.secondary"
                  sx={{ mt: 1, fontStyle: "italic" }}>
                  
                    {profile.user_username}
                  </Typography>
                }
                {profile?.personal_note &&
                <Typography
                  variant="body2"
                  color="text.secondary"
                  sx={{ mt: 1 }}>
                  
                    {profile.personal_note}
                  </Typography>
                }

                {/* Card Metadata */}
                <Box sx={{
                  mt: 2,
                  display: "flex",
                  flexWrap: "wrap",
                  gap: 1,
                  "& .MuiChip-root": {
                    fontSize: {
                      xs: "0.75rem",
                      sm: "0.875rem"
                    }
                  }
                }}>
                  {/* Date - Priority: file upload date > content creation date */}
                  {cardDate &&
                  <Chip
                    icon={<CalendarTodayIcon />}
                    label={formatDate(cardDate)}
                    size="small"
                    variant="outlined" />

                  }
                  {profile?.collection_name &&
                  <Chip
                    icon={<FolderIcon />}
                    label={profile.collection_name}
                    size="small"
                    variant="outlined" />

                  }

                  {hasTranscript &&
                  <Chip
                    icon={<SubtitlesIcon />}
                    label={t("display.transcriptAvailable")}
                    size="small"
                    variant="outlined"
                    color="info" />

                  }

                  {transcriptBtcAnchored &&
                  <Chip
                    icon={<VerifiedIcon />}
                    label={t("display.anchored")}
                    size="small"
                    variant="outlined"
                    color="success" />

                  }
                </Box>
                {contentData.vote_count !== undefined && topicId &&
                <Box sx={{ display: "flex", alignItems: "center", mt: 2 }} onClick={(e) => e.stopPropagation()}>
                    <VoteComponent
                    type="content"
                    ids={{ topicId, contentId: contentData.id }}
                    initialVoteCount={contentData.vote_count ?? 0}
                    initialUserVote={contentData.user_vote ?? 0} />
                  
                  </Box>
                }
              </CardContent>
              {showActions &&
              <CardActions sx={{
                p: {
                  xs: 1.5, // Less padding on mobile
                  sm: 2 // Standard padding on larger screens
                }
              }}>
                  {onEdit &&
                <Button
                  size="small"
                  onClick={(e) => {
                    e.stopPropagation();
                    onEdit(e);
                  }}>
                  
                      {t("actions.edit")}
                    </Button>
                }
                  {onRemove &&
                <Button
                  size="small"
                  color="error"
                  onClick={(e) => {
                    e.stopPropagation();
                    onRemove(e);
                  }}>
                  
                      {t("actions.remove")}
                    </Button>
                }
                  {additionalActions &&
                <Box onClick={(e) => e.stopPropagation()}>
                      {additionalActions}
                    </Box>
                }
                </CardActions>
              }
            </Card>);


        case "detailed":
          return (
            <Paper
              variant="outlined"
              sx={{ p: 2, bgcolor: "background.default", position: "relative" }}>
              
              <Box>
                {(() => {
                  const openableUrl = getOpenableContentUrl();
                  const titleIsClickable = Boolean(openableUrl);
                  return (
                    <Typography
                      variant="h6"
                      gutterBottom
                      color="text.primary"
                      component={titleIsClickable ? "button" : "h6"}
                      type={titleIsClickable ? "button" : undefined}
                      onClick={titleIsClickable ? openContentInNewTab : undefined}
                      title={
                        titleIsClickable
                          ? t("display.openInNewTab")
                          : undefined
                      }
                      sx={{
                        textAlign: "left",
                        font: "inherit",
                        bgcolor: "transparent",
                        border: "none",
                        p: 0,
                        m: 0,
                        mb: 0.5,
                        display: "block",
                        width: "100%",
                        cursor: titleIsClickable ? "pointer" : "default",
                        ...(titleIsClickable
                          ? {
                              "&:hover": {
                                color: "primary.main",
                                textDecoration: "underline",
                              },
                            }
                          : {}),
                      }}
                    >
                      {title}
                    </Typography>
                  );
                })()}
                {showAuthor && author &&
                <Typography
                  variant="body2"
                  color="text.secondary"
                  gutterBottom>
                  
                    {t("common.byAuthorEn", { name: author })}
                  </Typography>
                }

                {/* Original Content Information */}
                {(contentData.original_title !== title ||
                contentData.original_author !== author) &&
                <Box
                  sx={{
                    mt: 2,
                    p: 2,
                    bgcolor: "grey.50",
                    borderRadius: 0.5,
                    border: "1px solid",
                    borderColor: "divider"
                  }}>
                  
                    {contentData.original_author &&
                  <Typography variant="body2" color="text.primary">
                        <strong>{t("display.originalAuthor")}</strong>{" "}
                        {contentData.original_author}
                      </Typography>
                  }
                  </Box>
                }
              </Box>

              {renderContentByType()}

              {!hasFileAvailable && showSuggestFileButton && onSuggestFile &&
              <Box sx={{ mt: 2 }}>
                  <Button
                  variant="outlined"
                  onClick={(e) => {
                    e.stopPropagation();
                    onSuggestFile();
                  }}>
                  
                    {t("display.suggestFile")}
                  </Button>
                </Box>
              }

              {/* Personal Note */}
              {profile?.personal_note &&
              <Box sx={{ mt: 3 }}>
                  <Typography variant="h6" gutterBottom color="text.secondary">
                    {t("display.personalNotes")}
                  </Typography>
                  <Box sx={{ p: 2, bgcolor: "grey.50", borderRadius: 1 }}>
                    <Typography variant="body1" sx={{ whiteSpace: "pre-wrap" }} color="text.primary">
                      {profile.personal_note}
                    </Typography>
                  </Box>
                </Box>
              }

              {/* Metadata Section */}
              {renderMetadataSection()}

              {showActions &&
              <Box sx={{ mt: 2, display: "flex", gap: 1, flexWrap: "wrap" }}>
                  {onEdit &&
                <Button
                  size="small"
                  onClick={(e) => {
                    e.stopPropagation();
                    onEdit(e);
                  }}>
                  
                      {t("display.changeContent")}
                    </Button>
                }
                  {onRemove &&
                <Button
                  size="small"
                  color="error"
                  onClick={(e) => {
                    e.stopPropagation();
                    onRemove(e);
                  }}>
                  
                      {t("actions.remove")}
                    </Button>
                }
                  {additionalActions &&
                <Box onClick={(e) => e.stopPropagation()}>
                      {additionalActions}
                    </Box>
                }
                </Box>
              }
            </Paper>);


        default:
          return (
            <Typography color="error" align="center" sx={{ p: 2 }}>
              {t("display.unknownVariant", { variant })}
            </Typography>);

      }
    } catch (error) {
      console.error("Error in renderContent:", error);
      return (
        <Typography color="error" align="center" sx={{ p: 2 }}>
          {t("display.renderError", { message: error.message })}
        </Typography>);

    }
  };

  try {
    return (
      <>
        {renderContent()}
        <Snackbar
          open={snackbar.open}
          autoHideDuration={2500}
          onClose={handleCloseSnackbar}
          anchorOrigin={{ vertical: "bottom", horizontal: "center" }}>
          
          <Alert
            onClose={handleCloseSnackbar}
            severity={snackbar.severity}
            variant="filled"
            sx={{ width: "100%" }}>
            
            {snackbar.message}
          </Alert>
        </Snackbar>
      </>);

  } catch (error) {
    console.error("Fatal error in ContentDisplay:", error);
    return (
      <Typography color="error" align="center" sx={{ p: 2 }}>
        {t("display.fatalError", { message: error.message })}
      </Typography>);

  }
};

export default ContentDisplay;