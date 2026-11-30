import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  Alert,
  Button,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  Link as MuiLink,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';
import { useAuth } from '../context/AuthContext';
import { fetchOrCreateThread, sendMessage } from '../api/messagesApi';
import {
  MONERO_CONTACT_USER_ID,
  buildMoneroPaymentMessage,
} from './moneroPayment';

const formatApiError = (err, fallback) => {
  const data = err?.response?.data;
  const msg = err?.error || err?.detail || data?.error || data?.detail || err?.message;
  if (typeof msg === 'string') return msg;
  if (msg) return JSON.stringify(msg);
  return fallback;
};

/**
 * Operator-message checkout (Monero, card, etc.): prefill a DM to user #2.
 *
 * Pass `copyKey` + `buildMessage` + optional `contactUserId` to reuse for other rails.
 */
const MoneroPaymentModal = ({
  open,
  onClose,
  onBackToMethods,
  title,
  priceUsd,
  productLabel,
  copyKey = 'monero',
  buildMessage = buildMoneroPaymentMessage,
  contactUserId = MONERO_CONTACT_USER_ID,
}) => {
  const { t } = useTranslation('payments');
  const navigate = useNavigate();
  const location = useLocation();
  const { authState } = useAuth();
  const currentUser = authState?.user;
  const isSelf = Number(currentUser?.id) === Number(contactUserId);
  const needsAccount = !authState?.isAuthenticated;
  const loginHref = `/profiles/login?next=${encodeURIComponent(
    `${location.pathname}${location.search || ''}`,
  )}`;

  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  // Keep the dialog mounted while it closes, then leave. Unmounting an open
  // modal in the same turn as the route change drops the portal out from under
  // MUI and can take down the page.
  const [dialogOpen, setDialogOpen] = useState(open);
  const afterCloseRef = useRef(null);

  useEffect(() => {
    if (open) setDialogOpen(true);
  }, [open]);

  useEffect(() => {
    if (!open) {
      setBusy(false);
      setError(null);
      return undefined;
    }
    setText(buildMessage({
      title,
      priceUsd,
      productLabel: productLabel || t('genericProduct'),
    }));
    return undefined;
  }, [open, title, priceUsd, productLabel, t, buildMessage]);

  const handleSend = async () => {
    const message = text.trim();
    if (!message || busy || isSelf) return;

    setBusy(true);
    setError(null);
    try {
      const threadRes = await fetchOrCreateThread(contactUserId);
      const thread = threadRes?.data;
      if (!thread?.id) {
        throw new Error(t(`${copyKey}.openThreadError`));
      }
      await sendMessage(thread.id, message);
      afterCloseRef.current = `/messages/thread/${contactUserId}`;
      setDialogOpen(false);
    } catch (err) {
      setError(formatApiError(err, t(`${copyKey}.sendError`)));
    } finally {
      setBusy(false);
    }
  };

  const requestDismiss = () => {
    afterCloseRef.current = 'dismiss';
    setDialogOpen(false);
  };

  const handleDialogExited = () => {
    const action = afterCloseRef.current;
    afterCloseRef.current = null;
    if (!action) return;
    onClose?.();
    if (action !== 'dismiss') navigate(action);
  };

  return (
    <Dialog
      open={Boolean(open) && dialogOpen}
      onClose={requestDismiss}
      maxWidth="sm"
      fullWidth
      TransitionProps={{ onExited: handleDialogExited }}
    >
      <DialogTitle sx={{ pr: 6 }}>
        {t(`${copyKey}.title`)}
        <IconButton
          aria-label={t('close')}
          onClick={requestDismiss}
          sx={{ position: 'absolute', right: 8, top: 8 }}
        >
          <CloseIcon />
        </IconButton>
      </DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 0.5 }}>
          {title && (
            <Typography variant="body2" color="text.secondary">
              {title}
              {priceUsd != null ? ` · $${Number(priceUsd || 0).toFixed(2)} USD` : ''}
            </Typography>
          )}
          <Typography variant="body1">
            {t(`${copyKey}.description`)}
          </Typography>
          {needsAccount && (
            <Alert severity="info">
              {t(`${copyKey}.accountNeeded`)}{' '}
              <MuiLink component={Link} to={loginHref} underline="hover">
                {t(`${copyKey}.loginLink`)}
              </MuiLink>
            </Alert>
          )}
          {isSelf && (
            <Alert severity="info">
              {t(`${copyKey}.self`)}
            </Alert>
          )}
          {error && <Alert severity="error">{error}</Alert>}
          <TextField
            label={t(`${copyKey}.messageLabel`)}
            value={text}
            onChange={(event) => setText(event.target.value)}
            multiline
            minRows={3}
            fullWidth
            disabled={busy || isSelf || needsAccount}
          />
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2, flexDirection: 'column', gap: 1, alignItems: 'stretch' }}>
        <Button
          variant="contained"
          fullWidth
          disabled={busy || isSelf || needsAccount || !text.trim()}
          onClick={handleSend}
          startIcon={busy ? <CircularProgress size={16} color="inherit" /> : null}
        >
          {busy ? t('sending') : t(`${copyKey}.send`)}
        </Button>
        <Button onClick={requestDismiss} fullWidth>
          {t('close')}
        </Button>
        {onBackToMethods && (
          <Button size="small" onClick={onBackToMethods}>
            {t('backToMethods')}
          </Button>
        )}
      </DialogActions>
    </Dialog>
  );
};

export default MoneroPaymentModal;
