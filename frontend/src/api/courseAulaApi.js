import axiosInstance from './axiosConfig';

const courseAulaApi = {
  getAula: async (code) => {
    const response = await axiosInstance.get(`/payments/courses/${code}/aula/`);
    return response.data;
  },

  listMembers: async (code) => {
    const response = await axiosInstance.get(`/payments/courses/${code}/aula/members/`);
    return response.data;
  },

  listDiscussionQuestions: async (code) => {
    const response = await axiosInstance.get(`/payments/courses/${code}/discussion-questions/`);
    return response.data;
  },

  getDiscussionQuestion: async (code, questionId) => {
    const response = await axiosInstance.get(
      `/payments/courses/${code}/discussion-questions/${questionId}/`,
    );
    return response.data;
  },

  createDiscussionQuestion: async (code, payload) => {
    const response = await axiosInstance.post(
      `/payments/courses/${code}/discussion-questions/`,
      payload,
    );
    return response.data;
  },

  updateDiscussionQuestion: async (code, questionId, payload) => {
    const response = await axiosInstance.patch(
      `/payments/courses/${code}/discussion-questions/${questionId}/`,
      payload,
    );
    return response.data;
  },

  deleteDiscussionQuestion: async (code, questionId) => {
    await axiosInstance.delete(
      `/payments/courses/${code}/discussion-questions/${questionId}/`,
    );
  },
};

export default courseAulaApi;
