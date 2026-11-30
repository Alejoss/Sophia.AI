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
};

export default courseAulaApi;
