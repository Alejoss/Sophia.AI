import React, { useCallback } from 'react';
import { useParams } from 'react-router-dom';
import courseAulaApi from '../../api/courseAulaApi';
import { GuidedForumList, GuidedForumQuestion } from '../../forum/GuidedForum';
import { useCourseAula } from './CourseAulaLayout';

export const CourseAulaForum = () => {
  const { code, hub, reload } = useCourseAula();

  const loadQuestions = useCallback(
    () => courseAulaApi.listDiscussionQuestions(code),
    [code],
  );

  const createQuestion = useCallback(
    (body, { order, node, node_access, required_completed_nodes }) => courseAulaApi.createDiscussionQuestion(code, {
      body,
      status: 'open',
      order,
      node,
      node_access,
      required_completed_nodes,
    }),
    [code],
  );

  return (
    <GuidedForumList
      canManage={Boolean(hub?.is_staff)}
      loadQuestions={loadQuestions}
      createQuestion={createQuestion}
      questionPath={(question) => `/cursos/${code}/aula/foro/${question.id}`}
      nextNodeId={hub?.next_mission?.node_id}
      reloadParent={reload}
      showNodeAccess
      pathNodeTotal={hub?.progress?.total_nodes ?? null}
    />
  );
};

export const CourseAulaForumQuestion = () => {
  const { questionId } = useParams();
  const { code, canParticipate } = useCourseAula();

  const loadQuestion = useCallback(
    () => courseAulaApi.getDiscussionQuestion(code, questionId),
    [code, questionId],
  );

  const updateQuestion = useCallback(
    (status) => courseAulaApi.updateDiscussionQuestion(code, questionId, { status }),
    [code, questionId],
  );

  return (
    <GuidedForumQuestion
      questionId={questionId}
      canParticipate={canParticipate}
      loadQuestion={loadQuestion}
      updateQuestion={updateQuestion}
      listPath={`/cursos/${code}/aula/foro`}
    />
  );
};

export default CourseAulaForum;
