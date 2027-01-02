// Live lead demand per product: reads balances and recent leads from gsq's
// Firestore and ad status from Meta, and emails the team when ads should be
// turned off or can go back on. It never changes ads.
const axios = require('axios');
const logger = require('firebase-functions/logger');
const { Firestore } = require('firebase-admin/firestore');
const { META_GRAPH_API_VERSION } = require('../config/metaPublishing');
const { SEGMENTS, SHORT_HOURS } = require('../config/leadDemand');
const { TEAM_INBOX, escapeHtml, sendEmail } = require('../integrations/email');
const {
  websiteBuyers,
  instantFormBuyers,
  switchedOffAgents,
  measureDemand,
  nextAlert,
} = require('../shared/lead_demand');

const PAGE_URL = 'https://fexdigital.com/lead-demand';
const STATE_COLLECTION = 'lead_demand';
const META_TIMEOUT_MS = 10000;

// Only what the math needs: no lead names, phones or emails leave Firestore.
const AGENT_FIELDS = [
  'name',
  'states',
  'deliver',
  'outstandingLeads',
  'verified',
  'unverified',
  'outstandingOverflowLeads',
  'leadCredits',
  'weight',
  'lastIssuedDate',
  'ringyEnabled',
  'ghlEnabled',
  'sendBlueEnabled',
  'insurDialEnabled',
  'agentOSEnabled',
  'orionAIEnabled',
  'fexDigitalOnly',
];
const LEAD_FIELDS = ['state', 'verified', 'createdAt'];

const rows = (snapshot) =>
  snapshot.docs.map((doc) => ({ ...doc.data(), id: doc.id }));

// Ads are on when any campaign in the account is active. The budget is the
// active campaigns' total, or while paused, the one on the campaign touched
// last: what would be spent if it were switched back on.
const summarizeCampaigns = (campaigns) => {
  const budget = (c) => (Number(c.daily_budget) || 0) / 100;
  const active = campaigns.filter((c) => c.effective_status === 'ACTIVE');
  if (active.length > 0) {
    return {
      on: true,
      dailyBudget: active.reduce((sum, c) => sum + budget(c), 0) || null,
    };
  }
  const last = campaigns
    .filter((c) => budget(c) > 0)
    .sort((a, b) => new Date(b.updated_time) - new Date(a.updated_time))[0];
  return { on: false, dailyBudget: last ? budget(last) : null };
};

const readAds = async (segment, { http, env }) => {
  try {
    const response = await http.request({
      method: 'GET',
      url: `https://graph.facebook.com/${META_GRAPH_API_VERSION}/act_${segment.adAccountId}/campaigns`,
      params: {
        fields: 'effective_status,daily_budget,updated_time',
        limit: 200,
        access_token: env.META_MARKETING_ACCESS_TOKEN,
      },
      timeout: META_TIMEOUT_MS,
    });
    return summarizeCampaigns(response.data?.data || []);
  } catch (error) {
    // error.config carries the token; log the message only
    logger.error('Meta campaign status failed in services/leadDemand.js', {
      account: segment.adAccountId,
      errorMessage: error.response?.data?.error?.message || error.message,
    });
    return { on: null, dailyBudget: null };
  }
};

const gsqFirestore = () =>
  new Firestore({
    projectId: process.env.GSQ_PROJECT_ID,
    credentials: JSON.parse(process.env.GSQ_SERVICE_ACCOUNT_KEY),
  });

const createLeadDemandService = ({
  createGsqDb = gsqFirestore,
  createDb = () => new Firestore(),
  http = axios,
  env = process.env,
  email = sendEmail,
  clock = () => Date.now(),
} = {}) => {
  let gsqDb = null;
  let crmDb = null;
  const getGsqDb = () => (gsqDb ??= createGsqDb());
  const getDb = () => (crmDb ??= createDb());

  const recentLeads = async ({ collection, sampleSize }) =>
    rows(
      await getGsqDb()
        .collection(collection)
        .orderBy('createdAt', 'desc')
        .limit(sampleSize)
        .select(...LEAD_FIELDS)
        .get(),
    );

  // { checkedAt, segments: { website, instantForms } }. A product that can't
  // be read comes back as { label, error } so the other still shows.
  const getDemand = async () => {
    const now = clock();
    const agentsRead = getGsqDb()
      .collection('agents')
      .select(...AGENT_FIELDS)
      .get()
      .then(rows);

    const readers = {
      website: async () => {
        const agents = await agentsRead;
        return {
          buyers: websiteBuyers(agents),
          switchedOff: switchedOffAgents(agents),
        };
      },
      instantForms: async () => {
        const [agents, pool] = await Promise.all([
          agentsRead,
          getGsqDb().collection('instant_forms').get().then(rows),
        ]);
        return { buyers: instantFormBuyers(agents, pool), switchedOff: [] };
      },
    };

    const entries = await Promise.all(
      Object.entries(SEGMENTS).map(async ([key, segment]) => {
        try {
          const [{ buyers, switchedOff }, leads, ads] = await Promise.all([
            readers[key](),
            recentLeads(segment),
            readAds(segment, { http, env }),
          ]);
          const demand = measureDemand({
            segment,
            buyers,
            leads,
            ads,
            now,
            formLeads: key === 'instantForms',
          });
          return [key, { ...demand, switchedOff }];
        } catch (error) {
          logger.error('Lead demand failed in services/leadDemand.js', {
            segment: key,
            errorMessage: error.message,
          });
          return [key, { label: segment.label, error: true }];
        }
      }),
    );
    return { checkedAt: now, segments: Object.fromEntries(entries) };
  };

  const alertEmail = (kind, demand) => {
    const short = demand.checks.find((c) => c.key === 'short').value;
    const subject =
      kind === 'stop'
        ? demand.ads.on === null
          ? `${demand.label} demand has dropped: check whether ads are on`
          : `Turn off ${demand.label} ads: not enough buyers`
        : `${demand.label} demand is back: safe to turn ads on`;
    const lines = [
      `${short}% of the next ${SHORT_HOURS} hours' leads have a buyer.`,
      `${demand.buyers.length} agents are owed ${demand.owed} leads.`,
      ...(demand.switchedOff.length > 0
        ? [
          `Switched off but still owed leads: ${demand.switchedOff
            .slice(0, 5)
            .map((a) => `${a.name} (${a.owed})`)
            .join(', ')}.`,
        ]
        : []),
    ];
    return {
      to: TEAM_INBOX,
      subject,
      text: [...lines, PAGE_URL].join('\n\n'),
      html: [
        ...lines.map((line) => `<p>${escapeHtml(line)}</p>`),
        `<p><a href="${PAGE_URL}">Open Lead Demand</a></p>`,
      ].join(''),
    };
  };

  // Scheduled. Alert state is saved only after the email goes out, so a failed
  // send is tried again on the next run.
  const checkAndNotify = async () => {
    const { checkedAt, segments } = await getDemand();
    const failures = [];
    for (const [key, demand] of Object.entries(segments)) {
      if (demand.error) {
        failures.push(key);
        continue;
      }
      try {
        const ref = getDb().collection(STATE_COLLECTION).doc(key);
        const previous = (await ref.get()).data();
        const { send, state } = nextAlert(previous, demand, checkedAt);
        if (send) await email(alertEmail(send, demand));
        await ref.set({ ...state, checkedAt });
        logger.log('Lead demand checked', {
          segment: key,
          answer: demand.answer,
          adsOn: demand.ads.on,
          emailed: send,
        });
      } catch (error) {
        logger.error('Lead demand alert failed in services/leadDemand.js', {
          segment: key,
          errorMessage: error.message,
        });
        failures.push(key);
      }
    }
    // fail the run so it shows in the function's error count
    if (failures.length > 0) {
      throw new Error(`Lead demand check failed for ${failures.join(', ')}`);
    }
  };

  return { getDemand, checkAndNotify };
};

module.exports = { createLeadDemandService, summarizeCampaigns };
