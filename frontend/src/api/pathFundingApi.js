import axiosInstance from './axiosConfig';

function proposalBody(payload) {
  if (!(payload?.image instanceof File)) return payload;
  const formData = new FormData();
  Object.entries(payload).forEach(([key, value]) => {
    if (value === undefined || value === null) return;
    formData.append(key, value instanceof File ? value : String(value));
  });
  return formData;
}

const pathFundingApi = {
  listProposals: async ({ mine = false } = {}) => {
    const response = await axiosInstance.get('/knowledge_paths/proposals/', {
      params: mine ? { mine: '1' } : undefined,
    });
    return response.data;
  },

  getProposal: async (proposalId) => {
    const response = await axiosInstance.get(`/knowledge_paths/proposals/${proposalId}/`);
    return response.data;
  },

  getBchUsdRate: async () => {
    const response = await axiosInstance.get('/knowledge_paths/proposals/bch-price/');
    return response.data;
  },

  getContract: async () => {
    const response = await axiosInstance.get('/knowledge_paths/proposals/contract/');
    return response.data;
  },

  getCampaign: async (proposalId) => {
    const response = await axiosInstance.get(`/knowledge_paths/proposals/${proposalId}/campaign/`);
    return response.data;
  },

  getUtxos: async (address) => {
    const response = await axiosInstance.get('/knowledge_paths/proposals/utxos/', {
      params: { address },
    });
    return response.data.utxos || [];
  },

  createProposal: async (payload) => {
    const response = await axiosInstance.post('/knowledge_paths/proposals/', proposalBody(payload));
    return response.data;
  },

  linkKnowledgePath: async (proposalId, knowledgePathId) => {
    const response = await axiosInstance.patch(
      `/knowledge_paths/proposals/${proposalId}/`,
      { knowledge_path_id: knowledgePathId },
    );
    return response.data;
  },

  updateProposal: async (proposalId, payload) => {
    const response = await axiosInstance.patch(
      `/knowledge_paths/proposals/${proposalId}/`,
      proposalBody(payload),
    );
    return response.data;
  },

  deleteProposal: async (proposalId) => {
    await axiosInstance.delete(`/knowledge_paths/proposals/${proposalId}/`);
  },

  setPayoutAddress: async (proposalId, authorPayoutAddress) => {
    const response = await axiosInstance.patch(
      `/knowledge_paths/proposals/${proposalId}/`,
      { author_payout_address: authorPayoutAddress },
    );
    return response.data;
  },

  broadcast: async (rawTx) => {
    const response = await axiosInstance.post('/knowledge_paths/proposals/broadcast/', {
      raw_tx: rawTx,
    });
    return response.data;
  },

  openProposal: async (proposalId, payload) => {
    const response = await axiosInstance.post(
      `/knowledge_paths/proposals/${proposalId}/open/`,
      payload,
    );
    return response.data;
  },

  recordPledge: async (proposalId, txid, rawTx = '') => {
    const response = await axiosInstance.post(
      `/knowledge_paths/proposals/${proposalId}/pledges/`,
      { txid, raw_tx: rawTx },
    );
    return response.data;
  },

  refundSpec: async (proposalId, pledgeId) => {
    const response = await axiosInstance.post(
      `/knowledge_paths/proposals/${proposalId}/refund/`,
      { pledge_id: pledgeId },
    );
    return response.data;
  },

  claimSpec: async (proposalId) => {
    const response = await axiosInstance.post(
      `/knowledge_paths/proposals/${proposalId}/claim/`,
      {},
    );
    return response.data;
  },
};

export default pathFundingApi;
