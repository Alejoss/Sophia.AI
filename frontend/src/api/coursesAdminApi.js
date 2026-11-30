import axiosInstance from './axiosConfig';

const coursesAdminApi = {
  listCourses: async () => {
    const response = await axiosInstance.get('/payments/admin/courses/');
    return response.data;
  },

  getCourse: async (code) => {
    const response = await axiosInstance.get(`/payments/admin/courses/${code}/`);
    return response.data;
  },

  createCourse: async (payload) => {
    const response = await axiosInstance.post('/payments/admin/courses/', payload);
    return response.data;
  },

  updateCourse: async (code, payload) => {
    const response = await axiosInstance.patch(`/payments/admin/courses/${code}/`, payload);
    return response.data;
  },

  listLinkOptions: async () => {
    const response = await axiosInstance.get('/payments/admin/bch-catalog/');
    return {
      paths: response.data?.knowledge_paths || [],
      topics: response.data?.topics || [],
    };
  },

  listEvents: async (code) => {
    const response = await axiosInstance.get(`/payments/admin/courses/${code}/events/`);
    return response.data;
  },

  linkEvent: async (code, eventId) => {
    const response = await axiosInstance.post(`/payments/admin/courses/${code}/events/`, {
      event_id: eventId,
    });
    return response.data;
  },

  unlinkEvent: async (code, linkId) => {
    await axiosInstance.delete(`/payments/admin/courses/${code}/events/${linkId}/`);
  },
};

export default coursesAdminApi;
