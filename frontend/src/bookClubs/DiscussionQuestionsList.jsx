import React, { useCallback } from 'react';
import { useParams } from 'react-router-dom';
import bookClubsApi from '../api/bookClubsApi';
import { GuidedForumList } from '../forum/GuidedForum';
import { useBookClub } from './BookClubLayout';

const DiscussionQuestionsList = () => {
  const { slug } = useParams();
  const { hub, reload, club, guestToken, canParticipate } = useBookClub();

  const loadQuestions = useCallback(
    () => bookClubsApi.listDiscussionQuestions(slug, undefined, {
      guestToken: guestToken || undefined,
    }),
    [slug, guestToken],
  );

  const createQuestion = useCallback(
    (body, { order, node }) => bookClubsApi.createDiscussionQuestion(slug, {
      body,
      status: 'open',
      order,
      node,
    }),
    [slug],
  );

  return (
    <GuidedForumList
      canManage={Boolean(canParticipate && club?.can_manage)}
      loadQuestions={loadQuestions}
      createQuestion={createQuestion}
      questionPath={(question) => `/club-de-lectura/${slug}/foro/${question.id}`}
      nextNodeId={hub?.next_mission?.node_id}
      reloadParent={reload}
    />
  );
};

export default DiscussionQuestionsList;
