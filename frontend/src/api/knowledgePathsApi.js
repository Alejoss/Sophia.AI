import axiosInstance from './axiosConfig';

const knowledgePathsApi = {
  createKnowledgePath: async (knowledgePathData) => {
    try {


      // Check if there's an image file to upload
      const hasImage = knowledgePathData.image instanceof File;


      let response;
      if (hasImage) {
        // Use FormData for file upload
        const formData = new FormData();
        if (knowledgePathData.title !== undefined) formData.append('title', knowledgePathData.title);
        if (knowledgePathData.description !== undefined) formData.append('description', knowledgePathData.description);
        // Ensure visibility updates work even when uploading an image
        if (knowledgePathData.is_visible !== undefined) formData.append('is_visible', String(knowledgePathData.is_visible));
        if (knowledgePathData.certificates_enabled !== undefined) {
          formData.append('certificates_enabled', String(knowledgePathData.certificates_enabled));
        }
        if (knowledgePathData.reference_price !== undefined) {
          formData.append('reference_price', String(knowledgePathData.reference_price));
        }
        formData.append('image', knowledgePathData.image);

        response = await axiosInstance.post('/knowledge_paths/create/', formData, {
          headers: {
            'Content-Type': 'multipart/form-data'
          }
        });
      } else {
        // Use JSON for regular creation
        const { image, ...jsonData } = knowledgePathData;

        response = await axiosInstance.post('/knowledge_paths/create/', jsonData);
      }


      return response.data;
    } catch (error) {
      console.error('Error creating knowledge path:', error);
      console.error('Error response:', error.response?.data);
      throw error;
    }
  },

  getKnowledgePath: async (pathId, { club, course, wallet } = {}) => {
    try {
      const params = {};
      if (club) params.club = club;
      if (course) params.course = course;
      if (wallet) params.wallet = wallet;
      const response = await axiosInstance.get(`/knowledge_paths/${pathId}/`, {
        params: Object.keys(params).length ? params : undefined,
      });
      return response.data;
    } catch (error) {
      console.error('Error fetching knowledge path:', error);
      throw error;
    }
  },

  deleteKnowledgePath: async (pathId) => {
    try {
      await axiosInstance.delete(`/content/knowledge-paths/${pathId}/`);
    } catch (error) {
      console.error('Error deleting knowledge path:', error);
      throw error;
    }
  },

  updateKnowledgePath: async (pathId, knowledgePathData) => {
    try {


      // Check if there's an image file to upload
      const hasImage = knowledgePathData.image instanceof File;


      let response;
      if (hasImage) {
        // Use FormData for file upload
        const formData = new FormData();
        formData.append('title', knowledgePathData.title);
        formData.append('description', knowledgePathData.description);
        formData.append('image', knowledgePathData.image);
        if (knowledgePathData.image_focal_x !== undefined) formData.append('image_focal_x', String(knowledgePathData.image_focal_x));
        if (knowledgePathData.image_focal_y !== undefined) formData.append('image_focal_y', String(knowledgePathData.image_focal_y));
        if (knowledgePathData.is_visible !== undefined) formData.append('is_visible', String(knowledgePathData.is_visible));
        if (knowledgePathData.certificates_enabled !== undefined) {
          formData.append('certificates_enabled', String(knowledgePathData.certificates_enabled));
        }
        if (knowledgePathData.reference_price !== undefined) {
          formData.append('reference_price', String(knowledgePathData.reference_price));
        }

        response = await axiosInstance.put(`/knowledge_paths/${pathId}/`, formData, {
          headers: {
            'Content-Type': 'multipart/form-data'
          }
        });
      } else {
        // Use JSON for regular updates (including focal-only updates)
        const { image, ...jsonData } = knowledgePathData;

        response = await axiosInstance.put(`/knowledge_paths/${pathId}/`, jsonData);
      }


      return response.data;
    } catch (error) {
      console.error('Error updating knowledge path:', error);
      console.error('Error response:', error.response?.data);
      throw error;
    }
  },

  addNode: async (pathId, nodeData) => {
    try {

      const body = {
        content_profile_id: nodeData.content_profile_id,
        title: nodeData.title,
        description: nodeData.description,
      };
      if (Object.prototype.hasOwnProperty.call(nodeData, 'estimated_minutes')) {
        body.estimated_minutes = nodeData.estimated_minutes;
      }
      if (Object.prototype.hasOwnProperty.call(nodeData, 'optional_contents')) {
        body.optional_contents = nodeData.optional_contents;
      }
      const response = await axiosInstance.post(`/knowledge_paths/${pathId}/nodes/`, body);

      return response.data;
    } catch (error) {
      console.error('Error adding node:', error);
      throw error;
    }
  },

  getKnowledgePaths: async (page = 1, pageSize = 9) => {
    try {
      const response = await axiosInstance.get('/knowledge_paths/', {
        params: {
          page,
          page_size: pageSize
        }
      });

      return response.data;
    } catch (error) {
      console.error('Error fetching knowledge paths:', error);
      throw error;
    }
  },

  getUserKnowledgePaths: async (page = 1, pageSize = 9) => {
    try {
      const response = await axiosInstance.get('/knowledge_paths/my/', {
        params: {
          page,
          page_size: pageSize
        }
      });
      return response.data;
    } catch (error) {
      console.error('Error fetching user knowledge paths:', error);
      throw error;
    }
  },

  getUserEngagedKnowledgePaths: async (page = 1, pageSize = 9) => {
    try {
      const response = await axiosInstance.get('/knowledge_paths/engaged/', {
        params: {
          page,
          page_size: pageSize
        }
      });
      return response.data;
    } catch (error) {
      console.error('Error fetching user engaged knowledge paths:', error);
      throw error;
    }
  },

  getUserKnowledgePathsById: async (userId, page = 1, pageSize = 9) => {
    try {
      const response = await axiosInstance.get(`/knowledge_paths/user/${userId}/`, {
        params: {
          page,
          page_size: pageSize
        }
      });
      return response.data;
    } catch (error) {
      console.error('Error fetching knowledge paths by user ID:', error);
      throw error;
    }
  },

  removeNode: async (pathId, nodeId) => {
    try {

      const response = await axiosInstance.delete(`/knowledge_paths/${pathId}/nodes/${nodeId}/`);

      return response.data;
    } catch (error) {
      console.error('Error removing node:', error);
      throw error;
    }
  },

  getKnowledgePathBasic: async (pathId) => {
    try {
      const response = await axiosInstance.get(`/knowledge_paths/${pathId}/basic/`);
      return response.data;
    } catch (error) {
      console.error('Error fetching basic knowledge path:', error);
      throw error;
    }
  },

  getNode: async (pathId, nodeId, { club, course, wallet } = {}) => {
    try {
      const params = {};
      if (club) params.club = club;
      if (course) params.course = course;
      if (wallet) params.wallet = wallet;
      const response = await axiosInstance.get(`/knowledge_paths/${pathId}/nodes/${nodeId}/`, {
        params: Object.keys(params).length ? params : undefined,
      });
      return response.data;
    } catch (error) {
      console.error('Error fetching node:', error);
      throw error;
    }
  },

  getNodeContent: async (contentProfileId) => {
    if (!contentProfileId) {
      return null;
    }
    try {
      const response = await axiosInstance.get(`/content/content-profiles/${contentProfileId}/detail/`);
      return response.data;
    } catch (error) {
      console.error('Error fetching node content:', error);
      throw error;
    }
  },

  updateNode: async (pathId, nodeId, nodeData) => {
    try {
      const response = await axiosInstance.put(`/knowledge_paths/${pathId}/nodes/${nodeId}/`, nodeData);
      return response.data;
    } catch (error) {
      console.error('Error updating node:', error);
      throw error;
    }
  },

  reorderNodes: async (pathId, nodeOrders) => {
    try {
      const response = await axiosInstance.put(
        `/knowledge_paths/${pathId}/nodes/reorder/`,
        { node_orders: nodeOrders }
      );
      return response.data;
    } catch (error) {
      console.error('Error reordering nodes:', error);
      throw error;
    }
  },

  setOptionalContentReviewed: async (pathId, nodeId, itemId, reviewed, { club, course } = {}) => {
    const params = {};
    if (club) params.club = club;
    if (course) params.course = course;
    const url = `/knowledge_paths/${pathId}/nodes/${nodeId}/optional-content/${itemId}/review/`;
    const response = reviewed
      ? await axiosInstance.post(url, undefined, { params })
      : await axiosInstance.delete(url, { params });
    return response.data;
  },

  markNodeCompleted: async (pathId, nodeId, { club, course } = {}) => {
    try {
      const params = {};
      if (club) params.club = club;
      if (course) params.course = course;

      const response = await axiosInstance.post(
        `/knowledge_paths/${pathId}/nodes/${nodeId}/`,
        undefined,
        { params: Object.keys(params).length ? params : undefined }
      );

      return response.data;
    } catch (error) {
      console.error('Error in markNodeCompleted API call:', error);
      console.error('Error response:', error.response?.data);
      throw error;
    }
  },

  createOrGetPurchase: async (pathId) => {
    try {
      const response = await axiosInstance.post(`/knowledge_paths/${pathId}/purchase/`);
      return response.data;
    } catch (error) {
      console.error('Error creating knowledge path purchase:', error);
      throw error;
    }
  },

  getPurchase: async (pathId) => {
    try {
      const response = await axiosInstance.get(`/knowledge_paths/${pathId}/purchase/`);
      return response.data;
    } catch (error) {
      console.error('Error fetching knowledge path purchase:', error);
      throw error;
    }
  },

  getSnapshotPreview: async (pathId, { version } = {}) => {
    const response = await axiosInstance.get(
      `/knowledge_paths/${pathId}/snapshot-preview/`,
      { params: version ? { version } : undefined },
    );
    return response.data;
  },

  getAdminSnapshotDashboard: async () => {
    const response = await axiosInstance.get('/knowledge_paths/admin/snapshots/');
    return response.data;
  },

  listPathSnapshots: async (pathId) => {
    const response = await axiosInstance.get(`/knowledge_paths/${pathId}/snapshots/`);
    return response.data;
  },

  publishPathSnapshot: async (pathId) => {
    const response = await axiosInstance.post(`/knowledge_paths/${pathId}/snapshots/`);
    return response.data;
  },

  getPathSnapshot: async (pathId, version) => {
    const response = await axiosInstance.get(
      `/knowledge_paths/${pathId}/snapshots/${version}/`,
    );
    return response.data;
  },

  getPathSnapshotAnchor: async (pathId, version) => {
    const response = await axiosInstance.get(
      `/knowledge_paths/${pathId}/snapshots/${version}/anchor/`,
    );
    return response.data;
  },

  broadcastPathSnapshotAnchor: async (pathId, version, { dryRun = false, refresh = false, network } = {}) => {
    const response = await axiosInstance.post(
      `/knowledge_paths/${pathId}/snapshots/${version}/anchor/`,
      {
        dry_run: dryRun,
        refresh,
        ...(network ? { network } : {}),
      },
    );
    return response.data;
  },
};

export default knowledgePathsApi;