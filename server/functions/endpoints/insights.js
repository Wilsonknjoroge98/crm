const express = require('express');
const axios = require('axios');
const crypto = require('crypto');
const dayjs = require('dayjs');
const logger = require('firebase-functions/logger');
const { supabaseService } = require('../services/supabase');

// eslint-disable-next-line new-cap
const insightsRouter = express.Router();

const GRAPH = 'https://graph.facebook.com/v20.0';

// Instant form ads send people to a form on the ad itself: Meta reports their
// ad set with destination_type ON_AD and/or a lead generation goal. Website
// ads optimise for the pixel lead event (OFFSITE_CONVERSIONS) instead
const INSTANT_FORM_DESTINATIONS = new Set(['ON_AD']);
const INSTANT_FORM_GOALS = new Set(['LEAD_GENERATION', 'QUALITY_LEAD']);

/**
 * How a Meta ad collects leads, from its ad set settings.
 * @param {object} ad ad with an `adset { destination_type, optimization_goal }`
 * @return {'instant_form'|'website'|null} null when Meta sent no ad set data
 */
function classifyMetaAd(ad) {
  const adset = ad?.adset;
  if (!adset || (!adset.destination_type && !adset.optimization_goal)) {
    return null;
  }
  if (
    INSTANT_FORM_DESTINATIONS.has(adset.destination_type) ||
    INSTANT_FORM_GOALS.has(adset.optimization_goal)
  ) {
    return 'instant_form';
  }
  return 'website';
}

/**
 * Fallback for ads Meta no longer lists (deleted/archived): the type most of
 * this window's leads under the name came in as. One stray flagged lead can't
 * flip an ad, unlike the old "ever had an instant form lead" rule
 * @param {number|null} totalLeads leads under the name in the window
 * @param {number|null} instantFormLeads of those, instant form leads
 * @return {'instant_form'|'website'|null} null when there is nothing to go on
 */
function adTypeFromLeads(totalLeads, instantFormLeads) {
  if (!totalLeads || instantFormLeads === null) return null;
  return instantFormLeads * 2 > totalLeads ? 'instant_form' : 'website';
}

/**
 * Every ad in an account with its ad set settings, following Meta's paging.
 * @param {string} accountId ad account id without the act_ prefix
 * @param {string} accessToken Meta marketing token
 * @return {Promise<object[]>} ads
 */
async function fetchAccountAds(accountId, accessToken) {
  const ads = [];
  let url = `${GRAPH}/act_${accountId}/ads`;
  let params = {
    fields: 'name,adset{destination_type,optimization_goal}',
    limit: 500,
    access_token: accessToken,
  };
  // paging.next already carries every param; cap pages so a bad cursor
  // can't loop forever
  for (let page = 0; url && page < 50; page++) {
    const resp = await axios.get(url, params ? { params } : undefined);
    ads.push(...(resp.data?.data || []));
    url = resp.data?.paging?.next || null;
    params = null;
  }
  return ads;
}

insightsRouter.get('/', async (req, res) => {
  const { startDate, endDate } = req.query;

  if (!startDate || !endDate) {
    return res.status(400).json({ error: 'Missing startDate or endDate' });
  }

  try {
    const since = dayjs(startDate).format('YYYY-MM-DD');
    const until = dayjs(endDate).format('YYYY-MM-DD');
    // Add one day for the upper bound on timestamptz columns so endDate is inclusive
    const untilExclusive = dayjs(endDate).add(1, 'day').format('YYYY-MM-DD');

    const { data: clients, error: clientsError } = await supabaseService
      .from('clients')
      .select(
        'id, monthly_premium, leads!clients_lead_id_fkey ( gsq_source )',
      )
      .gte('created_at', since)
      .lt('created_at', untilExclusive)
      .limit(10000);

    if (clientsError) {
      logger.error('Error fetching clients in insights', {
        error: clientsError,
      });
      return res.status(500).json({ error: 'Failed to fetch clients' });
    }

    const salesBySource = {};
    // client.monthly_premium is the sale value captured at close, so it's
    // available for every client in the window — unlike policies, which are
    // optional and often entered well after the fact. Grouped by the same
    // client-created_at window as salesBySource so both halves of the
    // average agree on what counts as "in range."
    const premiumsBySource = {};
    let unknownClients = 0;

    for (const client of clients || []) {
      logger.log('Processing client for insights', {
        clientId: client.id,
        source: client.leads?.gsq_source || null,
      });
      const source = client.leads?.gsq_source;
      if (source) {
        salesBySource[source] = (salesBySource[source] || 0) + 1;
        const monthly = Number(client.monthly_premium);
        if (!isNaN(monthly) && monthly > 0) {
          (premiumsBySource[source] ??= []).push(monthly);
        }
      } else {
        unknownClients++;
      }
    }

    const totalSales =
      Object.values(salesBySource).reduce((s, n) => s + n, 0) || 1;

    // -------------------------------------------------------------------------
    // META — fetch all ads, then pull spend/leads per matched ad
    // -------------------------------------------------------------------------
    const accessToken = process.env.META_MARKETING_ACCESS_TOKEN;
    const adAccountIds = (process.env.META_AD_ACCOUNT_IDS || '')
      .split(',')
      .map((id) => id.trim())
      .filter(Boolean);
    const adsByName = {};

    for (const accountId of adAccountIds) {
      try {
        for (const ad of await fetchAccountAds(accountId, accessToken)) {
          if (!ad.name) continue;
          adsByName[ad.name.trim()] = { id: ad.id, adType: classifyMetaAd(ad) };
        }
      } catch (err) {
        logger.error('Error fetching Meta ads for account in insights', {
          accountId,
          error: err.response?.data || err,
        });
      }
    }

    async function getInsightsForAd(adId) {
      try {
        const resp = await axios.get(
          `${GRAPH}/${adId}/insights`,
          {
            params: {
              fields: 'spend,actions',
              time_range: JSON.stringify({ since, until }),
              access_token: accessToken,
            },
          },
        );
        const data = resp.data.data;
        if (!data || data.length === 0) return { spend: 0, leads: 0 };
        const row = data[0];
        const spend = parseFloat(row.spend || 0);
        const leadAction = (row.actions || []).find(
          (a) => a.action_type === 'lead',
        );
        const leads = leadAction ? parseInt(leadAction.value || 0, 10) : 0;
        return { spend, leads };
      } catch (err) {
        logger.error('Error fetching Meta insights for ad', {
          adId,
          error: err.response?.data || err.message || err,
        });
        return { spend: 0, leads: 0 };
      }
    }

    const countLeadsForCreative = async (
      creative,
      { verifiedOnly = false, instantFormOnly = false } = {},
    ) => {
      let query = supabaseService
        .from('leads')
        .select('id', { count: 'exact', head: true })
        .eq('gsq_source', creative)
        .gte('created_at', since)
        .lt('created_at', untilExclusive);

      if (verifiedOnly) query = query.eq('verified', true);
      if (instantFormOnly) query = query.eq('gsq_instant_form', true);

      const { count, error } = await query;
      if (error) {
        logger.error('Error counting leads for creative in insights', {
          creative,
          verifiedOnly,
          instantFormOnly,
          error,
        });
        return null;
      }
      return count ?? 0;
    };

    const sources = [];

    for (const [creative, sales] of Object.entries(salesBySource)) {
      const metaAd = adsByName[creative];
      const adId = metaAd?.id;

      const [metaInsights, totalLeads, verifiedLeads, instantFormLeads] =
        await Promise.all([
          adId ? getInsightsForAd(adId) : { spend: 0, leads: 0 },
          countLeadsForCreative(creative),
          countLeadsForCreative(creative, { verifiedOnly: true }),
          countLeadsForCreative(creative, { instantFormOnly: true }),
        ]);
      const { spend } = metaInsights;

      // Meta's own ad set settings decide the ad type. Only when Meta has no
      // live ad under this name do we fall back to this window's leads
      let adType = metaAd?.adType || null;
      let adTypeSource = adType ? 'meta' : null;
      if (!adType) {
        adType = adTypeFromLeads(totalLeads, instantFormLeads);
        adTypeSource = adType ? 'leads' : null;
      }

      // meta's lead action on instant form ads counts every submission,
      // including ones our dedup drops, so key those off the leads table.
      // null means the count query failed; fall back to meta's number
      let leads = metaInsights.leads;
      if (adType === 'instant_form' && instantFormLeads !== null) {
        leads = instantFormLeads;
      }

      // null means zero leads for the selected creative (denominator is 0)
      const verifiedPct =
        totalLeads && verifiedLeads !== null
          ? +((verifiedLeads / totalLeads) * 100).toFixed(2)
          : null;

      const matched = premiumsBySource[creative] || [];
      const totalAnnual = matched.reduce((sum, monthly) => sum + monthly * 12, 0);
      const averagePremium =
        matched.length > 0 ? totalAnnual / matched.length : 0;

      const closeRate = leads > 0 ? +((sales / leads) * 100).toFixed(2) : 0;
      const revenuePerLead = (closeRate / 100) * averagePremium;

      sources.push({
        id: adId || crypto.randomUUID(),
        creative,
        leads,
        sales,
        spend,
        averagePremium: +averagePremium.toFixed(2),
        cpl: spend > 0 && leads > 0 ? +(spend / leads).toFixed(2) : 0,
        cps: spend > 0 && sales > 0 ? +(spend / sales).toFixed(2) : 0,
        closeRate: leads > 0 ? +((sales / leads) * 100).toFixed(2) : 0,
        verifiedPct,
        revenuePerLead: +revenuePerLead.toFixed(2),
        adType,
        adTypeSource,
      });
    }

    sources.sort((a, b) => b.sales - a.sales);

    return res.status(200).json({ sources, total: totalSales, unknownClients });
  } catch (error) {
    logger.error('Error in /insights endpoint', {
      errorMessage: error?.message,
      status: error?.response?.status,
      code: error?.code,
    });
    return res.status(500).json({ error: 'Failed to fetch insights data' });
  }
});

module.exports = insightsRouter;
module.exports.classifyMetaAd = classifyMetaAd;
module.exports.adTypeFromLeads = adTypeFromLeads;
