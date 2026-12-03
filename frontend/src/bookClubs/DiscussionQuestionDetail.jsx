import React, { useCallback } from 'react';
import { useParams } from 'react-router-dom';
import bookClubsApi from '../api/bookClubsApi';
import { GuidedForumQuestion } from '../forum/GuidedForum';
import { useBookClub } from './BookClubLayout';
import { getGuestSession, guestCompleteAccountUrl } from './guestStorage';

const DiscussionQuestionDetail = () => {
  const { slug, questionId } = useParams();
  const { guestToken, canParticipate } = useBookClub();

  const loadQuestion = useCallback(
    () => bookClubsApi.getDiscussionQuestion(slug, questionId, {
      guestToken: guestToken || undefined,
    }),
    [slug, questionId, guestToken],
  );

  const updateQuestion = useCallback(
    (status) => bookClubsApi.updateDiscussionQuestion(slug, questionId, { status }),
    [slug, questionId],
  );

  const guest = getGuestSession(slug);
  const accountUrl = guest?.token
    ? guestCompleteAccountUrl(slug, guest.token)
    : `/profiles/register?next=${encodeURIComponent(`/club-de-lectura/${slug}/foro/${questionId}`)}`;

  return (
    <GuidedForumQuestion
      questionId={questionId}
      canParticipate={canParticipate}
      loadQuestion={loadQuestion}
      updateQuestion={updateQuestion}
      listPath={`/club-de-lectura/${slug}/foro`}
      accountUrl={accountUrl}
    />
  );
};

export default DiscussionQuestionDetail;
