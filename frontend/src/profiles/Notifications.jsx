import React from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import ApiIcon from '@mui/icons-material/Api';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import { Tooltip, Typography, Box, Container, Button, CircularProgress, Alert, Paper, Stack, IconButton, Link as MuiLink } from '@mui/material';

const Notifications = ({
  notifications = [],
  loading = false,
  error = null,
  unreadCount = 0,
  onMarkAsRead = () => {},
  onMarkAllAsRead = () => {},
  onRefresh = () => {}
}) => {
  const { t } = useTranslation('profiles');

  const TOPIC_SUGGESTION_VERBS = [
    'sugirió contenido para',
    'sugirió una entrada en la línea de tiempo para',
    'sugirió vincular contenido a una entrada de la línea de tiempo en',
    'aceptó tu sugerencia de contenido para',
    'rechazó tu sugerencia de contenido para',
    'aceptó tu sugerencia de entrada en la línea de tiempo para',
    'rechazó tu sugerencia de entrada en la línea de tiempo para',
    'aceptó tu sugerencia de vincular contenido a una entrada en',
    'rechazó tu sugerencia de vincular contenido a una entrada en',
  ];

  // SQL_ASCII DBs store verbs without accents; match both forms.
  const normalizeVerb = (verb = '') =>
    String(verb).normalize('NFD').replace(/[\u0300-\u036f]/g, '');

  const verbIs = (verb, expected) => normalizeVerb(verb) === normalizeVerb(expected);

  const verbIn = (verb, expectedVerbs) =>
    expectedVerbs.some((expected) => verbIs(verb, expected));

  const stripActorFromDescription = (description, actor) => {
    if (!description || !actor) return description;
    const prefix = `${actor} `;
    return description.startsWith(prefix) ? description.slice(prefix.length) : description;
  };

  // SQL_ASCII storage drops the accent, so a saved description reads "completo".
  const withCompletionAccent = (description) => {
    if (typeof description !== 'string') return description;
    return description.replaceAll(
      'completo tu camino de conocimiento',
      'completó tu camino de conocimiento',
    );
  };

  const isTopicSuggestionsLink = (targetUrl) =>
    typeof targetUrl === 'string' && targetUrl.includes('tab=suggestions');

  const getNotificationDescription = (notification) => {
    if (verbIs(notification.verb, 'comentó en tu camino de conocimiento')) {
      return t('notifications.commentedOnPath', {
        actor: notification.actor,
        title: notification.context_title,
      });
    } else if (verbIs(notification.verb, 'respondió a')) {
      if (notification.context_title) {
        return t('notifications.repliedIn', {
          actor: notification.actor,
          title: notification.context_title,
        });
      }
      return notification.description || t('notifications.replied', { actor: notification.actor });
    } else if (verbIs(notification.verb, 'completó tu camino de conocimiento')) {
      const title = notification.context_title || notification.target?.title;
      if (notification.actor && title) {
        return t('notifications.completedPath', {
          actor: notification.actor,
          title,
        });
      }
      return withCompletionAccent(notification.description);
    } else if (verbIs(notification.verb, 'solicitó un certificado para tu camino de conocimiento') ||
               verbIs(notification.verb, 'solicitó un certificado para tu evento')) {
      return notification.description;
    } else if (verbIs(notification.verb, 'aprobó tu solicitud de certificado para')) {
      return notification.description;
    } else if (verbIs(notification.verb, 'rechazó tu solicitud de certificado para')) {
      return notification.description;
    } else if (
      verbIs(notification.verb, 'votó positivamente tu contenido') ||
      verbIs(notification.verb, 'votó a favor de tu contenido') ||
      verbIs(notification.verb, 'votó positivamente tu consulta')
    ) {
      return notification.description;
    } else if (
      verbIs(notification.verb, 'votó positivamente tu camino de conocimiento') ||
      verbIs(notification.verb, 'votó a favor de tu camino de conocimiento')
    ) {
      return notification.description;
    } else if (verbIs(notification.verb, 'comentó en tu contenido')) {
      return notification.description;
    } else if (verbIs(notification.verb, 'se registró en tu evento')) {
      return notification.description;
    } else if (verbIs(notification.verb, 'aceptó tu pago para')) {
      return notification.description;
    } else if (verbIs(notification.verb, 'te envió un certificado para')) {
      return notification.description;
    } else if (verbIs(notification.verb, 'te invitó a moderar')) {
      if (notification.description) {
        // Si hay un mensaje opcional después de los dos puntos, dividirlo
        // Formato esperado: "usuario te invitó a moderar el tema "título": mensaje opcional"
        // Buscamos el patrón: " después de las comillas del título, hay un : seguido de espacio
        const match = notification.description.match(/^(.+?":\s)(.+)$/);
        if (match && match.length === 3) {
          // match[1] = "usuario te invitó a moderar el tema "título": "
          // match[2] = mensaje opcional
          return (
            <>
              {match[1].trim()}
              <br />
              <br />
              {match[2]}
            </>);

        }
        // Fallback: intentar dividir por el primer ": " después de las comillas de cierre
        const quoteIndex = notification.description.lastIndexOf('"');
        if (quoteIndex !== -1) {
          const colonIndex = notification.description.indexOf(': ', quoteIndex);
          if (colonIndex !== -1) {
            const mainMessage = notification.description.substring(0, colonIndex + 1).trim();
            const optionalMessage = notification.description.substring(colonIndex + 2).trim();
            return (
              <>
                {mainMessage}
                <br />
                <br />
                {optionalMessage}
              </>);

          }
        }
        return notification.description;
      }
      return t('notifications.invitedToModerate', { actor: notification.actor });
    } else if (verbIs(notification.verb, 'aceptó tu invitación para moderar')) {
      return notification.description || t('notifications.acceptedModerationInvite', { actor: notification.actor });
    } else if (verbIs(notification.verb, 'rechazó tu invitación para moderar')) {
      return notification.description || t('notifications.rejectedModerationInvite', { actor: notification.actor });
    } else if (verbIs(notification.verb, 'te removió como moderador de')) {
      return notification.description || t('notifications.removedAsModerator', { actor: notification.actor });
    } else if (verbIs(notification.verb, 'sugirió un archivo para tu contenido')) {
      return notification.description || t('notifications.suggestedFile', { actor: notification.actor });
    } else if (verbIs(notification.verb, 'solicitó crear un tema')) {
      return notification.description || t('notifications.requestedTopic', { actor: notification.actor });
    } else if (
      verbIs(notification.verb, 'reportó un pago BCH')
      || verbIs(notification.verb, 'reportó un pago BCH de')
    ) {
      return notification.description || t('notifications.actorVerb', {
        actor: notification.actor,
        verb: notification.verb,
      });
    } else if (
      verbIs(notification.verb, 'confirmó tu pago de')
      || verbIs(notification.verb, 'compró tu camino de conocimiento')
      || verbIs(notification.verb, 'compró acceso a las consultas de')
    ) {
      return notification.description || t('notifications.actorVerb', {
        actor: notification.actor,
        verb: notification.verb,
      });
    } else if (verbIn(notification.verb, TOPIC_SUGGESTION_VERBS)) {
      return stripActorFromDescription(
        notification.description || t('notifications.actorVerb', {
          actor: notification.actor,
          verb: notification.verb,
        }),
        notification.actor
      );
    }
    // Fallback: use description if available, otherwise construct a message
    if (notification.description) {
      return notification.description;
    }
    return notification.context_title
      ? t('notifications.fallbackWithContext', {
          actor: notification.actor,
          verb: notification.verb,
          title: notification.context_title,
        })
      : t('notifications.actorVerb', {
          actor: notification.actor,
          verb: notification.verb,
        });
  };

  return (
    <Container maxWidth="md" sx={{ py: 3 }}>
      <Box sx={{ mb: 3 }}>
        <Typography
          variant="h4"
          gutterBottom
          sx={{
            fontSize: {
              xs: "1.5rem", // ~24px on mobile
              sm: "1.75rem", // ~28px on small screens
              md: "2.125rem" // ~34px on desktop (default h4)
            },
            fontWeight: 600
          }}>
          
          {t('notifications.title')}
        </Typography>
      </Box>
      <Box sx={{ display: 'flex', justifyContent: 'flex-end', mb: 2 }}>
        <Button variant="outlined" onClick={onMarkAllAsRead}>
          {t('notifications.markAllRead')}
        </Button>
      </Box>
      {loading ?
      <Box sx={{ py: 6, display: 'flex', justifyContent: 'center' }}>
          <Stack alignItems="center" spacing={1.5}>
            <CircularProgress size={28} />
            <Typography variant="body2" color="text.secondary">
              {t('notifications.loading')}
            </Typography>
          </Stack>
        </Box> :
      error ?
      <Alert severity="error">{error}</Alert> :
      notifications.length === 0 ?
      <Alert severity="info">{t('notifications.empty')}</Alert> :

      <Stack spacing={2}>
          {notifications.map((notification) => {

          return (
            <Paper
              key={notification.id}
              variant="outlined"
              sx={{
                p: 2,
                borderColor: notification.unread ? 'primary.light' : 'divider',
                bgcolor: notification.unread ? 'action.hover' : 'background.paper'
              }}>
              
                <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 2 }}>
                  <Box sx={{ flex: 1 }}>
                    <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 2, flexWrap: 'wrap' }}>
                      <Typography variant="body2" sx={{ fontWeight: 600 }}>
                      {notification.actor && notification.actor_id ?
                      <MuiLink component={Link} to={`/profiles/user_profile/${notification.actor_id}`} underline="hover">
                          {notification.actor}
                        </MuiLink> :

                      notification.actor
                      }
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        {new Date(notification.timestamp).toLocaleString()}
                      </Typography>
                    </Box>

                    <Box sx={{ mt: 1.5, display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 2, flexWrap: 'wrap' }}>
                      <Typography variant="body2" color="text.secondary" sx={{ whiteSpace: 'pre-line', flex: 1 }}>
                      {getNotificationDescription(notification)}
                      </Typography>
                    {notification.target_url && (
                      isTopicSuggestionsLink(notification.target_url) ? (
                        <MuiLink
                          component={Link}
                          to={notification.target_url}
                          underline="hover"
                          variant="body2"
                          sx={{ fontWeight: 500, whiteSpace: 'nowrap' }}
                        >
                          {t('notifications.viewSuggestions')}
                        </MuiLink>
                      ) : (
                        <MuiLink
                          component={Link}
                          to={notification.target_url}
                          underline="none"
                          color="text.secondary"
                          sx={{ display: 'flex', alignItems: 'center' }}
                        >
                          <ApiIcon sx={{ fontSize: 20 }} />
                        </MuiLink>
                      )
                    )}
                    </Box>
                  </Box>

                  {notification.unread &&
                <Tooltip title={t('notifications.markRead')} arrow>
                      <IconButton
                    color="primary"
                    onClick={() => onMarkAsRead(notification.id)}>
                    
                        <CheckCircleIcon sx={{ fontSize: 20 }} />
                      </IconButton>
                    </Tooltip>
                }
                </Box>
              </Paper>);

        })}
        </Stack>
      }
      <Typography
        variant="caption"
        color="text.secondary"
        sx={{ textAlign: 'center', display: 'block', mt: 2.5, fontStyle: 'italic' }}>
        
        {t('notifications.retention')}
      </Typography>
    </Container>);

};

export default Notifications;