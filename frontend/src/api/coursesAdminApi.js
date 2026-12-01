import axiosInstance from './axiosConfig';

const MULTIPART_HEADERS = { 'Content-Type': 'multipart/form-data' };

/** JSON unless the payload includes a cover file. */
const toRequestBody = (payload) => {
  const hasFile = payload?.cover_image instanceof File;
  if (!hasFile) {
    const body = { ...payload };
    Object.keys(body).forEach((key) => {
      if (body[key] === undefined) delete body[key];
    });
    return { data: body, headers: undefined };
  }

  const formData = new FormData();
  Object.entries(payload).forEach(([key, value]) => {
    if (value === undefined || value === null || value === '') return;
    if (value instanceof File) {
      formData.append(key, value);
      return;
    }
    formData.append(key, typeof value === 'boolean' || typeof value === 'number' ? String(value) : value);
  });
  return { data: formData, headers: MULTIPART_HEADERS };
};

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
    const { data, headers } = toRequestBody(payload);
    const response = await axiosInstance.post(
      '/payments/admin/courses/',
      data,
      headers ? { headers } : undefined,
    );
    return response.data;
  },

  updateCourse: async (code, payload) => {
    const { data, headers } = toRequestBody(payload);
    const response = await axiosInstance.patch(
      `/payments/admin/courses/${code}/`,
      data,
      headers ? { headers } : undefined,
    );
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
