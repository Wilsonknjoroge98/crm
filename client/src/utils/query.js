import axios from 'axios';
import store from './redux/store';
import { supabase } from './supabase.js';
import { sessionRecovery } from './sessionRecovery.js';

const isDev = import.meta.env.MODE === 'development';

// CHECK IF STAGING HOSTING SUBSTRING IN URL
const isStaging = window.location.hostname.includes('crm-dev-dde35');

const BASE_URL = isDev
  ? import.meta.env.VITE_DEV_URL
  : isStaging
    ? import.meta.env.VITE_STAGING_URL
    : import.meta.env.VITE_PROD_URL;

export const apiClient = axios.create({
  baseURL: BASE_URL,
});
apiClient.interceptors.request.use(async (config) => {
  sessionRecovery.beforeRequest(config);
  // can't use a selector for redux state since we aren't in a react component
  const token = (await supabase.auth.getSession())?.data?.session?.access_token;
  // console.log('Attaching token to request:', token);
  // if the token exists, add it to the request headers
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return sessionRecovery.beforeRequest(config);
});
apiClient.interceptors.response.use(
  (response) => response,
  sessionRecovery.onResponseError,
);
const getOrganizations = async () => {
  const options = {
    method: 'GET',
    url: '/organizations',
    params: {
      mode: import.meta.env.MODE,
    },
  };
  try {
    const response = await apiClient.request(options);
    return response.data;
  } catch (error) {
    console.error('Error getting organizations:', error);
    throw error;
  }
};
const getClients = async () => {
  // request config for compulife server
  console.log('Fetching clients');
  const options = {
    method: 'GET',
    url: 'client',
    // signal: signal,
    params: {
      mode: import.meta.env.MODE,
    },
  };

  try {
    const response = await apiClient(options);

    return response.data;
  } catch (error) {
    console.error('Error getting clients:', error);
    // Rethrow for React Query to recognize it
    if (axios.isAxiosError(error)) {
      const status = error.response?.status ?? 500;

      if (status === 500) {
        return { error: 'Internal Server Error' };
      }
    }

    throw error;
  }
};

const getLeads = async ({ data }) => {
  console.log('Fetching leads with data:', data);

  // request config for compulife server
  const options = {
    method: 'GET',
    // signal: signal,
    url: '/leads',
    params: {
      mode: import.meta.env.MODE,
    },
  };

  // abort request when notified by react-query
  // signal?.addEventListener('abort', () => {
  //   controller.abort();
  // });

  try {
    const response = await apiClient.request(options);

    console.log('Leads fetched:', response.data);

    return response.data;
  } catch (error) {
    console.error('Error getting leads:', error);
    // Rethrow for React Query to recognize it
    if (axios.isAxiosError(error)) {
      const status = error.response?.status ?? 500;

      if (status === 500) {
        return { error: 'Internal Server Error' };
      }
    }

    throw error;
  }
};

const getBusinessRecords = async ({
  page = 1,
  limit = 25,
  sort = 'lead_created_at',
  direction = 'desc',
  search = '',
  status = 'all',
  state = [],
  segment = [],
  source = [],
  houseOnly = false,
  agentId,
} = {}) => {
  const response = await apiClient.request({
    method: 'GET',
    url: '/business',
    params: {
      page,
      limit,
      sort,
      direction,
      search: search || undefined,
      status: status === 'all' ? undefined : status,
      state: state.length > 0 ? state.join(',') : undefined,
      segment: segment.length > 0 ? segment.join(',') : undefined,
      source: source.length > 0 ? source.join(',') : undefined,
      houseOnly: houseOnly ? 'true' : undefined,
      // Superuser-only: view the list scoped to a specific agent instead of
      // the caller's own. Ignored server-side for anyone else.
      agentId: agentId || undefined,
    },
  });
  return response.data;
};

const getPerson = async (id) => {
  if (!id) throw new Error('Missing person ID');
  const response = await apiClient.request({
    method: 'GET',
    url: `/business/${id}`,
  });
  return response.data?.data;
};

const getBusinessMetrics = async ({ houseOnly = false, agentId } = {}) => {
  const response = await apiClient.request({
    method: 'GET',
    url: '/business/metrics',
    params: {
      houseOnly: houseOnly ? 'true' : undefined,
      // Superuser-only: view metrics scoped to a specific agent instead of
      // the caller's own. Ignored server-side for anyone else.
      agentId: agentId || undefined,
    },
  });
  return response.data?.data;
};

const requestRefund = async ({ leadId }) => {
  if (!leadId) throw new Error('Missing lead ID');
  const response = await apiClient.request({
    method: 'POST',
    url: '/refunds',
    data: { leadId },
  });
  return response.data?.data;
};

const saveBusinessNotes = async ({ personId, notes }) => {
  if (!personId) throw new Error('Missing person ID');
  const response = await apiClient.request({
    method: 'PATCH',
    url: `/business/${personId}/notes`,
    data: { notes },
  });
  return response.data?.data;
};

const getMessages = async ({ phone }) => {
  const response = await apiClient.request({
    method: 'GET',
    url: '/messages',
    params: { phone },
  });
  return response.data;
};

const sendMessage = async ({ phone, content }) => {
  const response = await apiClient.request({
    method: 'POST',
    url: '/messages',
    data: { phone, content },
  });
  return response.data;
};

const getInbox = async ({ before, unreadOnly, search } = {}) => {
  const response = await apiClient.request({
    method: 'GET',
    url: '/messages/inbox',
    params: {
      before: before || undefined,
      unread: unreadOnly ? 'true' : undefined,
      search: search || undefined,
    },
  });
  return response.data;
};

const markMessagesRead = async ({ phone }) => {
  await apiClient.request({
    method: 'POST',
    url: '/messages/read',
    data: { phone },
  });
};

const subscribeReleaseNotifications = async ({ email } = {}) => {
  const response = await apiClient.request({
    method: 'POST',
    url: '/business/release-notifications',
    data: { email },
  });
  return response.data?.data;
};

const postLead = async (lead) => {
  const response = await apiClient.request({
    method: 'POST',
    url: '/leads',
    data: { lead },
  });
  return response.data?.data;
};

const patchLead = async ({ leadId, lead }) => {
  if (!leadId || !lead) throw new Error('Missing lead update data');
  const response = await apiClient.request({
    method: 'PATCH',
    url: `/leads/${leadId}`,
    data: { lead },
  });
  return response.data?.data;
};

const deleteBusinessRecords = async (ids) => {
  if (!Array.isArray(ids) || ids.length === 0) {
    throw new Error('Select at least one person');
  }
  const response = await apiClient.request({
    method: 'DELETE',
    url: '/business',
    data: { ids },
  });
  return response.data;
};

const patchAccount = async ({ data }) => {
  // Don't log data here since account updates can include API keys.
  const options = {
    method: 'PATCH',
    data: { account: data, mode: import.meta.env.MODE },
    url: '/gsq',
  };
  try {
    const response = await apiClient.request(options);
    return response.data;
  } catch (error) {
    error.userMessage = error?.response?.data?.message || error?.message;
    console.error('Account update failed', {
      status: error?.response?.status,
      message: error.userMessage,
    });
    throw error;
  }
};

const getInsurDialConfig = async ({ email }) => {
  const response = await apiClient.request({
    method: 'GET',
    url: '/gsq/insurdial-config',
    params: {
      email,
    },
  });
  return response.data;
};

const patchInsurDialConfig = async ({ data }) => {
  const response = await apiClient.request({
    method: 'PATCH',
    data: { account: data, mode: import.meta.env.MODE },
    url: '/gsq/insurdial-config',
  });
  return response.data;
};

// Whether an AgentOS lead URL is saved, and the last four characters of its
// key. Session-scoped server side; the URL itself never comes back.
const getAgentOSConfig = async () => {
  const response = await apiClient.request({
    method: 'GET',
    url: '/gsq/agentos-config',
  });
  return response.data;
};

// data: { email, url }. Don't log it: the URL is the agent's credential.
const patchAgentOSConfig = async ({ data }) => {
  const response = await apiClient.request({
    method: 'PATCH',
    data: { account: data },
    url: '/gsq/agentos-config',
  });
  return response.data;
};

// The same pair for the agent's Orion AI lead URL.
const getOrionAIConfig = async () => {
  const response = await apiClient.request({
    method: 'GET',
    url: '/gsq/orion-ai-config',
  });
  return response.data;
};

// data: { email, url }. Don't log it: the URL is the agent's credential.
const patchOrionAIConfig = async ({ data }) => {
  const response = await apiClient.request({
    method: 'PATCH',
    data: { account: data },
    url: '/gsq/orion-ai-config',
  });
  return response.data;
};

// Session-scoped server side, no email param on purpose
const getSendblueConfig = async () => {
  const response = await apiClient.request({
    method: 'GET',
    url: '/gsq/sendblue-config',
  });
  return response.data;
};

const getSalesAnalytics = async ({ startDate, endDate }) => {
  const response = await apiClient.request({
    method: 'GET',
    url: '/gsq/sales-analytics',
    params: { startDate, endDate },
  });
  return response.data?.data;
};

const getUnmatchedReviews = async () => {
  const response = await apiClient.request({
    method: 'GET',
    url: '/gsq/reviews/unmatched',
  });
  return response.data;
};

const matchReview = async ({ reviewId, agentEmail }) => {
  const response = await apiClient.request({
    method: 'POST',
    url: '/gsq/reviews/match',
    data: { reviewId, agentEmail },
  });
  return response.data;
};

const dismissUnmatchedReview = async ({ reviewId }) => {
  const response = await apiClient.request({
    method: 'DELETE',
    url: `/gsq/reviews/unmatched/${reviewId}`,
  });
  return response.data;
};

// status is 'requested' (default, the pending queue), 'approved', 'denied',
// or 'all' — every outcome is terminal, so these are the complete history
const getRefunds = async ({ status } = {}) => {
  const response = await apiClient.request({
    method: 'GET',
    url: '/refunds',
    params: status ? { status } : undefined,
  });
  return response.data?.data;
};

// action is 'approve' or 'deny'; reason is only used (and optional) for deny
const reviewRefund = async ({ leadId, action, reason }) => {
  const response = await apiClient.request({
    method: 'POST',
    url: `/refunds/${leadId}/${action}`,
    data: action === 'deny' ? { reason } : undefined,
  });
  return response.data?.data;
};

// Free leads given from the Lead Credits page, newest first (admins only)
const getFreeLeads = async () => {
  const response = await apiClient.request({
    method: 'GET',
    url: '/free-leads',
  });
  return response.data?.data;
};

// freeLeads is { id, agentId, leadType, quantity, reason }; the id is made
// once and resent on retry (FreeLeads.jsx); resolves to { data: row }
const giveFreeLeads = async (freeLeads) => {
  const response = await apiClient.request({
    method: 'POST',
    url: '/free-leads',
    data: freeLeads,
  });
  return response.data;
};

// The landing page's "Get access" form. Public: no session is needed.
const postAccessRequest = async (request) => {
  const response = await apiClient.request({
    method: 'POST',
    url: '/access-request',
    data: request,
  });
  return response.data;
};

// The landing page's headline totals: { totalClosed, closedSales }, the same
// figures as the admin's Total Closed and Closed Sales cards. Public.
const getPublicStats = async () => {
  const response = await apiClient.request({
    method: 'GET',
    url: '/public-stats',
  });
  return response.data?.data;
};

// status is 'requested' (default, the review queue), 'approved', 'denied',
// or 'all'
const getAccessRequests = async ({ status } = {}) => {
  const response = await apiClient.request({
    method: 'GET',
    url: '/access-requests',
    params: status ? { status } : undefined,
  });
  return response.data?.data;
};

// action is 'approve' (the result carries invite_token) or 'deny'
const reviewAccessRequest = async ({ id, action, reason }) => {
  const response = await apiClient.request({
    method: 'POST',
    url: `/access-requests/${id}/${action}`,
    data: action === 'deny' ? { reason } : undefined,
  });
  return response.data?.data;
};

const getAccount = async ({ email }) => {
  console.log('Getting client account', email);

  const options = {
    method: 'GET',
    // signal: signal,
    url: '/gsq',
    params: {
      email: email,
      mode: import.meta.env.MODE,
    },
  };

  try {
    const response = await apiClient.request(options);

    return response.data;
  } catch (error) {
    console.error('Error getting account:', error);
    // Rethrow for React Query to recognize it
    throw error;
  }
};

const getPremiumLeaderboard = async ({ startDate, endDate }) => {
  const options = {
    method: 'GET',
    url: '/leaderboard',
    params: {
      startDate,
      endDate,
    },
  };

  try {
    const response = await apiClient.request(options);

    return response.data;
  } catch (error) {
    console.error('Error getting policies:', error);
    // Rethrow for React Query to recognize it
    if (axios.isAxiosError(error)) {
      // Optional: normalize structure
      const status = error.response?.status ?? 500;
      const message = error.response?.data?.message || error.message;
      const err = new Error(message);
      err.status = status;
      throw err;
    }
    throw error;
  }
};

const getPremiumPerLead = async ({ agency }) => {
  // request config for compulife server
  const options = {
    method: 'GET',
    url: 'premiums/per-lead',
    params: {
      mode: import.meta.env.MODE,

      agency,
    },
  };

  try {
    const response = await apiClient.request(options);

    return response.data;
  } catch (error) {
    console.error('Error getting policies:', error);
    // Rethrow for React Query to recognize it
    if (axios.isAxiosError(error)) {
      // Optional: normalize structure
      const status = error.response?.status ?? 500;
      const message = error.response?.data?.message || error.message;
      const err = new Error(message);
      err.status = status;
      throw err;
    }
    throw error;
  }
};

const getMonthlyPremiums = async ({ agency }) => {
  // request config for compulife server
  const options = {
    method: 'GET',
    url: `premiums/monthly`,
    params: {
      mode: import.meta.env.MODE,
      agency,
    },
  };

  try {
    const response = await apiClient.request(options);

    return response.data;
  } catch (error) {
    console.error('Error getting policies:', error);
    // Rethrow for React Query to recognize it
    if (axios.isAxiosError(error)) {
      // Optional: normalize structure
      const status = error.response?.status ?? 500;
      const message = error.response?.data?.message || error.message;
      const err = new Error(message);
      err.status = status;
      throw err;
    }
    throw error;
  }
};

const getPersistencyRates = async ({ agency }) => {
  // request config for compulife server
  const options = {
    method: 'GET',
    url: '/persistency-rates',
    params: {
      mode: import.meta.env.MODE,
      agency,
    },
  };

  try {
    const response = await apiClient.request(options);

    return response.data;
  } catch (error) {
    console.error('Error getting policies:', error);
    // Rethrow for React Query to recognize it
    if (axios.isAxiosError(error)) {
      // Optional: normalize structure
      const status = error.response?.status ?? 500;
      const message = error.response?.data?.message || error.message;
      const err = new Error(message);
      err.status = status;
      throw err;
    }
    throw error;
  }
};

const getCloseRates = async ({ agency }) => {
  // request config for compulife server
  const options = {
    method: 'GET',
    url: '/close-rates',
    params: {
      mode: import.meta.env.MODE,

      agency,
    },
  };

  try {
    const response = await apiClient.request(options);

    return response.data;
  } catch (error) {
    console.error('Error getting policies:', error);
    // Rethrow for React Query to recognize it
    if (axios.isAxiosError(error)) {
      // Optional: normalize structure
      const status = error.response?.status ?? 500;
      const message = error.response?.data?.message || error.message;
      const err = new Error(message);
      err.status = status;
      throw err;
    }
    throw error;
  }
};

const getPolicyStatuses = async ({ agency }) => {
  // request config for compulife server
  const options = {
    method: 'GET',
    url: '/policies/statuses',
    params: {
      mode: import.meta.env.MODE,

      agency,
    },
  };

  try {
    const response = await apiClient.request(options);

    return response.data;
  } catch (error) {
    console.error('Error getting policies:', error);
    // Rethrow for React Query to recognize it
    if (axios.isAxiosError(error)) {
      // Optional: normalize structure
      const status = error.response?.status ?? 500;
      const message = error.response?.data?.message || error.message;
      const err = new Error(message);
      err.status = status;
      throw err;
    }
    throw error;
  }
};

const getStripeCharges = async ({ startDate, endDate }) => {
  console.log('Fetching revenue for dates:', startDate, endDate);

  // request config for compulife server
  const options = {
    method: 'GET',
    url: '/stripe-charges',
    params: {
      startDate,
      endDate,
      mode: import.meta.env.MODE,
    },
  };

  try {
    const response = await apiClient.request(options);
    return response.data;
  } catch (error) {
    console.error('Error getting revenue:', error);
    throw error;
  }
};

const getAdSpend = async ({ startDate, endDate }) => {
  console.log('Fetching ad spend for dates:', startDate, endDate);
  // request config for compulife server
  const options = {
    method: 'GET',
    url: '/ad-spend',
    params: {
      startDate,
      endDate,
      mode: import.meta.env.MODE,
    },
  };
  try {
    const response = await apiClient.request(options);
    return response.data;
  } catch (error) {
    console.error('Error getting ad spend:', error);
    throw error;
  }
};

// Whether to run ads right now, per product (admin only)
const getLeadDemand = async () => {
  try {
    const response = await apiClient.request({
      method: 'GET',
      url: '/lead-demand',
    });
    return response.data;
  } catch (error) {
    console.error('Error getting lead demand:', error);
    throw error;
  }
};

const getAnthropicSpend = async ({ startDate, endDate }) => {
  const options = {
    method: 'GET',
    url: '/anthropic-spend',
    params: {
      startDate,
      endDate,
    },
  };
  try {
    const response = await apiClient.request(options);
    return response.data;
  } catch (error) {
    console.error('Error getting Anthropic spend:', error);
    throw error;
  }
};

const getPolicies = async ({ agentId, startDate, endDate } = {}) => {
  const params = {};
  if (agentId) params.agentId = agentId;
  if (startDate) params.startDate = startDate;
  if (endDate) params.endDate = endDate;

  const options = {
    method: 'GET',
    url: '/policy',
    params: Object.keys(params).length ? params : undefined,
  };

  try {
    const response = await apiClient.request(options);
    console.log('Policies fetched:', response.data);

    return response.data;
  } catch (error) {
    // Rethrow for React Query to recognize it
    if (axios.isAxiosError(error)) {
      // Optional: normalize structure
      const status = error.response?.status ?? 500;
      const message = error.response?.data?.message || error.message;
      const err = new Error(message);
      err.status = status;
      throw err;
    }
    throw error;
  }
};

const postClient = async ({ data }) => {
  console.log('Posting client:', data);

  // client side validation
  if (!data) {
    throw new Error('Missing data');
  }

  const controller = new AbortController();
  // request config for custom firebase endpoint
  const options = {
    method: 'POST',
    data: { client: data, mode: import.meta.env.MODE },
    signal: controller.signal,
    url: 'client',
  };

  try {
    const response = await apiClient.request(options);

    // return to component
    return response.data;
  } catch (error) {
    console.error('Error posting policy:', error);

    if (axios.isAxiosError(error)) {
      const status = error.response?.status ?? 500;

      if (status === 409) throw new Error('Client already exists');
      throw new Error('Internal Server Error');
    }

    throw error;
  }
};

const patchClient = async ({ data }) => {
  console.log('Patching client:', data);

  const { clientId, client } = data || {};

  // client side validation
  if (!client) {
    throw new Error('Missing data');
  }

  const controller = new AbortController();
  // request config for custom firebase endpoint
  const options = {
    method: 'PATCH',
    data: { clientId: clientId, client: client, mode: import.meta.env.MODE },
    signal: controller.signal,
    url: 'client',
  };

  // response from server
  const response = await apiClient.request(options);

  // return to component
  return response.data;
};

const postAgent = async ({ data }) => {
  // client side validation

  if (!data) {
    throw new Error('Missing data');
  }

  const controller = new AbortController();
  // request config for custom firebase endpoint
  const options = {
    method: 'POST',
    data: { agent: data, mode: import.meta.env.MODE },
    signal: controller.signal,
    url: 'agent',
  };
  // response from server
  const response = await apiClient.request(options);
  // return to component
  return response.data;
};

const getAgent = async ({ data }) => {
  const { id } = data || {};

  if (!id) {
    throw new Error('Missing UID');
  }

  // request config for compulife server
  const options = {
    method: 'GET',
    url: 'agent',
    params: { uid: id, mode: import.meta.env.MODE },
  };

  try {
    const response = await apiClient.request(options);

    return response.data;
  } catch (error) {
    if (axios.isAxiosError(error)) {
      const status = error.response?.status ?? 500;
      if (
        status === 403 &&
        error.response?.data?.error === 'Account deactivated'
      ) {
        return { active: false };
      }
      const message = error.response?.data?.message || error.message;
      const err = new Error(message);
      err.status = status;
      throw err;
    }
    throw error;
  }
};

const patchAgent = async ({ agentId, agent }) => {
  const options = {
    method: 'PATCH',
    data: { agentId, agent, mode: import.meta.env.MODE },
    url: '/agent',
  };
  const response = await apiClient.request(options);
  return response.data;
};

const getAgents = async () => {
  // request config for compulife server
  const options = {
    method: 'GET',
    url: '/agent/all',
    params: { mode: import.meta.env.MODE },
  };

  try {
    const response = await apiClient.request(options);

    return response.data;
  } catch (error) {
    // Rethrow for React Query to recognize it
    if (axios.isAxiosError(error)) {
      // Optional: normalize structure
      const status = error.response?.status ?? 500;
      const message = error.response?.data?.message || error.message;
      const err = new Error(message);
      err.status = status;
      throw err;
    }
    throw error;
  }
};

const deleteExpense = async ({ expenseId }) => {
  if (!expenseId) {
    throw new Error('Missing expense ID');
  }

  const controller = new AbortController();
  const options = {
    method: 'DELETE',
    signal: controller.signal,
    url: `/expenses/${expenseId}`,
  };

  const response = await apiClient.request(options);
  return response.data;
};

const postExpense = async ({ name, amount, date }) => {
  if (!name || amount == null || !date) {
    throw new Error('Missing name, amount, or date for expense');
  }

  console.log('Posting expense:', { name, amount, date });

  const controller = new AbortController();
  const options = {
    method: 'POST',
    data: { name, amount, date },
    signal: controller.signal,
    url: '/expenses',
  };

  try {
    // response from server
    const response = await apiClient.request(options);

    // return to component
    return response.data;
  } catch (error) {
    console.error('Error posting expense:', error);

    if (axios.isAxiosError(error)) {
      throw new Error('Internal Server Error');
    }

    throw error;
  }
};

const getExpenses = async ({ startDate, endDate }) => {
  const options = {
    method: 'GET',
    url: '/expenses',
    params: { startDate, endDate },
  };
  try {
    const response = await apiClient.request(options);
    return response.data;
  } catch (error) {
    console.error('Error getting expenses:', error);
    throw error;
  }
};

const getAllExpenses = async ({ startDate, endDate }) => {
  const options = {
    method: 'GET',
    url: '/expenses/all',
    params: { startDate, endDate },
  };
  try {
    const response = await apiClient.request(options);
    return response.data;
  } catch (error) {
    console.error('Error getting all expenses:', error);
    throw error;
  }
};

const getInsights = async ({ startDate, endDate }) => {
  // request config for compulife server
  const options = {
    method: 'GET',
    url: '/insights',
    params: { mode: import.meta.env.MODE, startDate, endDate },
  };

  try {
    const response = await apiClient.request(options);

    return response.data;
  } catch (error) {
    // Rethrow for React Query to recognize it
    if (axios.isAxiosError(error)) {
      // Optional: normalize structure
      const status = error.response?.status ?? 500;
      const message = error.response?.data?.message || error.message;
      const err = new Error(message);
      err.status = status;
      throw err;
    }
    throw error;
  }
};

const patchPolicy = async ({ data }) => {
  console.log({ data });

  // client side validation
  if (!data) {
    throw new Error('Missing data');
  }

  const controller = new AbortController();
  // request config for custom firebase endpoint
  const options = {
    method: 'PATCH',
    data: { policyId: data.id, policy: data, mode: import.meta.env.MODE },
    signal: controller.signal,
    url: '/policy',
  };

  // response from server
  const response = await apiClient.request(options);

  // return to component
  return response.data;
};

const deletePolicy = async ({ data }) => {
  const { policyId } = data || {};

  if (!policyId) {
    throw new Error('Missing policy ID');
  }

  const controller = new AbortController();
  const options = {
    method: 'DELETE',
    data: { policyId, mode: import.meta.env.MODE },
    signal: controller.signal,
    url: '/policy',
  };

  const response = await apiClient.request(options);
  return response.data;
};

const postPolicy = async ({ data }) => {
  const { policy, client_id } = data || {};

  console.log('Posting policy:', data);

  if (!policy || !client_id) {
    console.log('missing data');
    throw new Error('Missing data');
  }

  console.log('Posting Policy: ', policy);

  const options = {
    method: 'POST',
    url: '/policy',
    data: {
      policy: policy,
      client_id: client_id,
      mode: import.meta.env.MODE,
    },
  };
  try {
    const response = await apiClient.request(options);
    return response.data;
  } catch (error) {
    console.error('Error posting policy:', error);
    throw error;
  }
};

const deleteClient = async ({ data }) => {
  const { clientId } = data || {};

  console.log('Deleting client with ID:', clientId);
  // client side validation
  if (!clientId) {
    throw new Error('Missing client ID');
  }

  const controller = new AbortController();
  // request config for custom firebase endpoint
  const options = {
    method: 'DELETE',
    data: { clientId: clientId, mode: import.meta.env.MODE },
    signal: controller.signal,
    url: '/client',
  };

  // response from server
  const response = await apiClient.request(options);
  console.log('Delete response:', response.data);
  // return to component
  return response.data;
};

const postError = async (data) => {
  if (!data?.message || !data?.stack || !data?.route || !data?.uid) {
    throw new Error('Missing data');
  }

  const controller = new AbortController();

  const options = {
    method: 'POST',
    data: data,
    signal: controller.signal,
    url: '/error',
  };

  const response = await apiClient.request(options);

  return response.data;
};

const getCarriers = async () => {
  const options = {
    method: 'GET',
    url: '/carriers',
    params: { mode: import.meta.env.MODE },
  };
  try {
    const response = await apiClient.request(options);
    return response.data;
  } catch (error) {
    console.error('Error getting carriers:', error);
    throw error;
  }
};

const getProducts = async () => {
  const options = {
    method: 'GET',
    url: '/carriers/products',
    params: { mode: import.meta.env.MODE },
  };
  try {
    const response = await apiClient.request(options);
    return response.data;
  } catch (error) {
    console.error('Error getting products:', error);
    throw error;
  }
};

const getLeadVendors = async () => {
  const options = {
    method: 'GET',
    url: '/lead-vendors',
    params: { mode: import.meta.env.MODE },
  };
  try {
    const response = await apiClient.request(options);
    return response.data;
  } catch (error) {
    console.error('Error getting lead vendors:', error);
    throw error;
  }
};

const getEvents = async ({ limit } = {}) => {
  const options = {
    method: 'GET',
    url: '/events',
    params: { limit, mode: import.meta.env.MODE },
  };
  try {
    const response = await apiClient.request(options);
    return response.data;
  } catch (error) {
    console.error('Error getting events:', error);
    throw error;
  }
};

const getHierarchy = async ({ startDate, endDate } = {}) => {
  const options = {
    method: 'GET',
    url: '/hierarchy',
    params: { mode: import.meta.env.MODE, startDate, endDate },
  };
  try {
    const response = await apiClient.request(options);
    return response.data;
  } catch (error) {
    console.error('Error getting hierarchy:', error);
    throw error;
  }
};

const getTeamLeaderboard = async ({ startDate, endDate, houseOnly }) => {
  const options = {
    method: 'GET',
    url: '/team-leaderboard',
    params: { startDate, endDate, houseOnly, mode: import.meta.env.MODE },
  };
  try {
    const response = await apiClient.request(options);
    return response.data;
  } catch (error) {
    console.error('Error getting team leaderboard:', error);
    throw error;
  }
};

const getPersonalSummary = async ({ startDate, endDate }) => {
  const options = {
    method: 'GET',
    url: '/summary/personal',
    params: { startDate, endDate, mode: import.meta.env.MODE },
  };
  try {
    const response = await apiClient.request(options);
    return response.data;
  } catch (error) {
    console.error('Error getting personal summary:', error);
    throw error;
  }
};

const getTeamSummary = async ({ startDate, endDate, houseOnly }) => {
  const options = {
    method: 'GET',
    url: '/summary/team',
    params: { startDate, endDate, houseOnly, mode: import.meta.env.MODE },
  };
  try {
    const response = await apiClient.request(options);
    return response.data;
  } catch (error) {
    console.error('Error getting team summary:', error);
    throw error;
  }
};

const getInvites = async () => {
  const response = await apiClient.request({ method: 'GET', url: '/invite' });
  return response.data;
};

const createInvite = async () => {
  const response = await apiClient.request({ method: 'POST', url: '/invite' });
  return response.data;
};

const validateInvite = async (token) => {
  const response = await apiClient.request({
    method: 'GET',
    url: '/invite/validate',
    params: { token },
  });
  return response.data;
};

const getOffers = async () => {
  const response = await apiClient.request({ method: 'GET', url: '/offers' });
  return response.data;
};

const publishAds = async ({ assets, dailyBudget }) => {
  const formData = new FormData();
  assets.forEach(({ file }) => formData.append('assets', file, file.name));
  formData.append('dailyBudget', dailyBudget);
  formData.append(
    'assetMetadata',
    JSON.stringify(
      assets.map(({ adName, initials }) => ({
        adName: adName.trim(),
        initials: initials.trim(),
      })),
    ),
  );

  const response = await apiClient.post('/ad-publish', formData);
  return response.data;
};

export {
  getClients,
  getPolicies,
  getAccount,
  postClient,
  patchClient,
  postPolicy,
  patchPolicy,
  postAgent,
  getOrganizations,
  getAgent,
  deleteClient,
  deletePolicy,
  getAgents,
  patchAgent,
  getInsights,
  getPremiumLeaderboard,
  getMonthlyPremiums,
  getPremiumPerLead,
  getStripeCharges,
  getPolicyStatuses,
  getPersistencyRates,
  getCloseRates,
  postExpense,
  deleteExpense,
  getExpenses,
  getAllExpenses,
  getAdSpend,
  getLeadDemand,
  getAnthropicSpend,
  getLeads,
  getBusinessRecords,
  getPerson,
  getBusinessMetrics,
  saveBusinessNotes,
  requestRefund,
  subscribeReleaseNotifications,
  getMessages,
  sendMessage,
  getInbox,
  markMessagesRead,
  postLead,
  patchLead,
  deleteBusinessRecords,
  patchAccount,
  getInsurDialConfig,
  patchInsurDialConfig,
  getAgentOSConfig,
  patchAgentOSConfig,
  getOrionAIConfig,
  patchOrionAIConfig,
  getSendblueConfig,
  getSalesAnalytics,
  getUnmatchedReviews,
  matchReview,
  dismissUnmatchedReview,
  getRefunds,
  reviewRefund,
  getFreeLeads,
  giveFreeLeads,
  postAccessRequest,
  getPublicStats,
  getAccessRequests,
  reviewAccessRequest,
  postError,
  getInvites,
  createInvite,
  validateInvite,
  getLeadVendors,
  getCarriers,
  getProducts,
  getTeamSummary,
  getPersonalSummary,
  getTeamLeaderboard,
  getHierarchy,
  getEvents,
  getOffers,
  publishAds,
};
