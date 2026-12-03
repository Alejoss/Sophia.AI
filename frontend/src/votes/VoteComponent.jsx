import React, { useState, useEffect, useContext } from 'react';
import PropTypes from 'prop-types';
import { IconButton, Typography, Box, Tooltip } from '@mui/material';
import ThumbUpIcon from '@mui/icons-material/ThumbUp';
import ThumbDownIcon from '@mui/icons-material/ThumbDown';
import votesApi from '../api/votesApi';
import { AuthContext } from '../context/AuthContext';
import i18n from '../i18n';
import useAuthErrorHandler, { AUTH_ERROR_STRATEGY } from '../hooks/useAuthErrorHandler';

const VoteComponent = ({ type, ids, initialVoteCount = 0, initialUserVote = 0, compact = false }) => {
  const { authState } = useContext(AuthContext);
  const { handleAuthError, getErrorMessage } = useAuthErrorHandler();
  const [voteCount, setVoteCount] = useState(Number(initialVoteCount) || 0);
  const [userVote, setUserVote] = useState(Number(initialUserVote) || 0);
  const [loading, setLoading] = useState(false);
  // Update state when props change
  useEffect(() => {
    const newVoteCount = Number(initialVoteCount) || 0;
    const newUserVote = Number(initialUserVote) || 0;


    setVoteCount(newVoteCount);
    setUserVote(newUserVote);
  }, [initialVoteCount, initialUserVote]);

  const calculateVoteChange = (currentVote, action) => {
    // If upvoting
    if (action === 'upvote') {
      if (currentVote === 1) {
        return { voteChange: -1, newUserVote: 0 }; // Remove upvote
      }
      if (currentVote === -1) {
        return { voteChange: 2, newUserVote: 1 }; // Change from downvote to upvote
      }
      return { voteChange: 1, newUserVote: 1 }; // Add upvote
    }
    // If downvoting
    if (action === 'downvote') {
      if (currentVote === -1) {
        return { voteChange: 1, newUserVote: 0 }; // Remove downvote
      }
      if (currentVote === 1) {
        return { voteChange: -2, newUserVote: -1 }; // Change from upvote to downvote
      }
      return { voteChange: -1, newUserVote: -1 }; // Add downvote
    }
    return { voteChange: 0, newUserVote: currentVote };
  };

  const handleVote = async (action) => {
    if (loading) {

      return;
    }

    // Check if user is authenticated
    if (!authState.isAuthenticated) {

      alert('Please log in to vote');
      return;
    }


    setLoading(true);

    try {
      let response;
      switch (type) {
        case 'content':
          response = await votesApi.voteContent(ids.topicId, ids.contentId, action);
          break;
        case 'comment':
          response = await votesApi.voteComment(ids.commentId, action);
          break;
        case 'knowledge_path':
          response = await votesApi.voteKnowledgePath(ids.pathId, action);
          break;
        case 'publication':
          response = await votesApi.votePublication(ids.publicationId, action);
          break;
        case 'content_suggestion':
          response = await votesApi.voteContentSuggestion(ids.suggestionId, action);
          break;
        case 'consultation':
          response = await votesApi.voteConsultation(ids.topicId, ids.queryId, action);
          break;
        case 'optional_content':
          response = await votesApi.voteOptionalContent(ids.itemId, action, {
            club: ids.club,
            course: ids.course,
          });
          break;
        default:
          throw new Error('Invalid vote type');
      }


      // Update with server values
      const newVoteCount = Number(response.vote_count) || 0;
      const newUserVote = Number(response.user_vote) || 0;


      setVoteCount(newVoteCount);
      setUserVote(newUserVote);
    } catch (error) {
      console.error('Error in handleVote:', error);

      const authResult = handleAuthError(error, {
        strategy: AUTH_ERROR_STRATEGY.MESSAGE,
        message: 'Por favor inicia sesión para votar'
      });
      if (authResult.handled) {
        alert(authResult.message);
        return;
      }

      if (error?.response?.data?.code === 'review_required') {
        alert(i18n.t('paths:optionalContent.reviewBeforeVote'));
        return;
      }
      alert(getErrorMessage(error, 'Ocurrió un error al procesar tu voto. Por favor intenta de nuevo.'));
    } finally {
      setLoading(false);
    }
  };

  const upvoteColor = userVote > 0 ? 'primary' : 'default';
  const downvoteColor = userVote < 0 ? 'primary' : 'default';
  const isDisabled = loading || !authState.isAuthenticated;

  // Tooltip text for upvote button - special message for content suggestions
  const upvoteTooltip = type === 'content_suggestion' ?
  'Es una buena referencia de contenido para este tema' :
  'Votar a favor';

  return (
    <Box display="flex" alignItems="center" sx={compact ? { my: -0.5 } : undefined}>
            <Tooltip title={upvoteTooltip}>
                <span>
                    <IconButton
            onClick={() => handleVote('upvote')}
            color={upvoteColor}
            disabled={isDisabled}
            size={compact ? 'small' : 'medium'}
            className={upvoteColor === 'primary' ? 'MuiIconButton-colorPrimary' : ''}
            sx={{
              color: upvoteColor === 'primary' ? '#1976d2 !important' : '#757575 !important',
              '&.MuiIconButton-colorPrimary': {
                color: '#1976d2 !important'
              },
              '&:hover': {
                backgroundColor: upvoteColor === 'primary' ? 'primary.light' : 'action.hover'
              }
            }}>
            
                        <ThumbUpIcon />
                    </IconButton>
                </span>
            </Tooltip>
            <Typography variant={compact ? 'body2' : 'body1'} sx={{ mx: compact ? 0.25 : 1, minWidth: '20px', textAlign: 'center', color: 'text.primary' }}>
                {voteCount}
            </Typography>
            <IconButton
        onClick={() => handleVote('downvote')}
        color={downvoteColor}
        disabled={isDisabled}
        size={compact ? 'small' : 'medium'}
        className={downvoteColor === 'primary' ? 'MuiIconButton-colorPrimary' : ''}
        sx={{
          color: downvoteColor === 'primary' ? '#1976d2 !important' : '#757575 !important',
          '&.MuiIconButton-colorPrimary': {
            color: '#1976d2 !important'
          },
          '&:hover': {
            backgroundColor: downvoteColor === 'primary' ? 'primary.light' : 'action.hover'
          }
        }}>
        
                <ThumbDownIcon />
            </IconButton>
        </Box>);

};

VoteComponent.propTypes = {
  type: PropTypes.oneOf(['content', 'comment', 'knowledge_path', 'publication', 'content_suggestion', 'consultation', 'optional_content']).isRequired,
  ids: PropTypes.object.isRequired,
  initialVoteCount: PropTypes.number,
  initialUserVote: PropTypes.number,
  compact: PropTypes.bool,
};

export default VoteComponent;