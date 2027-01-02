// Lead demand math, free of I/O. Replays recent leads (real states, verified
// or not, so weighted by state volume) against the agents who can take a lead
// now, and asks how many of the next hours' leads would have a buyer.
//
// Who can take a lead, and who gets it, mirrors gsq:
//   Website        findAndReserveAgent (functions/utils/helpers.js)
//   Instant Forms  pickAgentFromPool (functions/utils/leadPool.js)
const dayjs = require('dayjs');
const utc = require('dayjs/plugin/utc');
const timezone = require('dayjs/plugin/timezone');
const STATE_ABBREV_MAP = require('./constants/state_abbrev_map');
const { hasDeliveryCrm, isFexDigitalOnly } = require('./delivery_crm');
const {
  SHORT_HOURS,
  LONG_HOURS,
  THRESHOLDS,
  REMIND_HOURS,
} = require('../config/leadDemand');

dayjs.extend(utc);
dayjs.extend(timezone);

const HOUR_MS = 60 * 60 * 1000;
const RUNS = 200;
// gsq's all-agent totals account, never a lead buyer
const MASTER_ACCOUNT_EMAIL = 'hello@getseniorquotes.com';

const STATE_CODES = new Set(Object.values(STATE_ABBREV_MAP));
const CODE_BY_NAME = new Map(
  Object.entries(STATE_ABBREV_MAP).map(([name, code]) => [
    name.toUpperCase(),
    code,
  ]),
);

const toStateCode = (value) => {
  const text = String(value ?? '').trim().toUpperCase();
  return CODE_BY_NAME.get(text) ?? text;
};

const count = (value) => Math.max(0, Math.floor(Number(value) || 0));

// Firestore Timestamp, Date, ISO string, or epoch seconds / milliseconds.
const toMillis = (value) => {
  if (!value) return 0;
  if (typeof value.toMillis === 'function') return value.toMillis();
  if (typeof value === 'number') return value < 1e12 ? value * 1000 : value;
  return new Date(value).getTime() || 0;
};

const canReceive = (agent) =>
  agent.id !== MASTER_ACCOUNT_EMAIL &&
  (hasDeliveryCrm(agent) || isFexDigitalOnly(agent));

const buyerFrom = (agent, fields) => ({
  id: agent.id,
  name: agent.name || agent.id,
  states: new Set(
    (Array.isArray(agent.states) ? agent.states : []).map(toStateCode),
  ),
  overflow: 0,
  credits: 0,
  weight: 1,
  ...fields,
  owed: fields.balance + (fields.overflow || 0),
});

const websiteBuyers = (agents) =>
  agents
    .filter(canReceive)
    .map((agent) => {
      const on = Boolean(agent.deliver);
      const overflow = agent.outstandingOverflowLeads || {};
      return buyerFrom(agent, {
        balance: on ? count(agent.outstandingLeads) : 0,
        verified: on ? count(agent.verified) : 0,
        unverified: on ? count(agent.unverified) : 0,
        // free and postpaid leads are given whatever the deliver switch says
        overflow: count(overflow.review) + count(overflow.postpaid),
        credits: Number(agent.leadCredits) || 0,
        weight: Number(agent.weight) || 1,
        lastIssued: toMillis(agent.lastIssuedDate),
      });
    })
    .filter((buyer) => buyer.owed > 0);

// Instant Forms ignores the Website deliver switch. Overflow leads can also be
// Instant Forms, but it is one shared balance, counted once, under Website.
const instantFormBuyers = (agents, pool) => {
  const byEmail = new Map(agents.map((agent) => [agent.id, agent]));
  return pool
    .filter((doc) => byEmail.has(doc.id) && canReceive(byEmail.get(doc.id)))
    .map((doc) => {
      const balance = count(doc.outstandingInstantForms);
      return buyerFrom(byEmail.get(doc.id), {
        balance,
        verified: balance,
        unverified: balance,
        lastIssued: toMillis(doc.lastIssuedDate),
      });
    })
    .filter((buyer) => buyer.owed > 0);
};

// Agents who switched Website leads off while still owed some, most owed first.
const switchedOffAgents = (agents) =>
  agents
    .filter(
      (agent) =>
        canReceive(agent) && !agent.deliver && count(agent.outstandingLeads) > 0,
    )
    .map((agent) => ({
      id: agent.id,
      name: agent.name || agent.id,
      owed: count(agent.outstandingLeads),
    }))
    .sort((a, b) => b.owed - a.owed);

const sampleFrom = (leads, { formLeads }) =>
  leads
    .map((lead) => ({
      state: toStateCode(lead.state),
      type: formLeads || lead.verified ? 'verified' : 'unverified',
    }))
    // New York is never sold, and is not in the map
    .filter((lead) => STATE_CODES.has(lead.state));

const covers = (buyer, state) =>
  buyer.states.has('ALL') || buyer.states.has(state);

// Small seeded generator (mulberry32): the same inputs always give the same
// answer, so a refresh alone never moves the number.
const seededRandom = (seed) => {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

// gsq's pick: most leadCredits, then whoever has waited longest. Instant Forms
// has no credits, so it is the longest wait alone.
const pickBuyer = (pool, lead) => {
  let best = null;
  for (const buyer of pool) {
    if (buyer.balance <= 0 || buyer[lead.type] <= 0) continue;
    if (!covers(buyer, lead.state)) continue;
    if (
      !best ||
      buyer.credits > best.credits ||
      (buyer.credits === best.credits && buyer.lastIssued < best.lastIssued)
    ) {
      best = buyer;
    }
  }
  return best;
};

// % of the next `shortCount` and `longCount` leads that find a buyer, and the
// agent who takes the most of the short window.
const simulate = (buyers, sample, { shortCount, longCount }) => {
  const random = seededRandom(7);
  const taken = new Map();
  let placedShort = 0;
  let placedLong = 0;

  for (let run = 0; run < RUNS; run += 1) {
    const pool = buyers.map((buyer) => ({ ...buyer }));
    for (let i = 0; i < longCount; i += 1) {
      const lead = sample[Math.floor(random() * sample.length)];
      let buyer = pickBuyer(pool, lead);
      if (buyer) {
        buyer.balance -= 1;
        buyer[lead.type] -= 1;
        buyer.credits =
          (buyer.credits <= 0 ? buyer.weight : buyer.credits) - 1;
        // later than any real date, and later with every lead
        buyer.lastIssued = Number.MAX_SAFE_INTEGER - longCount + i;
      } else {
        buyer = pool.find((b) => b.overflow > 0 && covers(b, lead.state));
        if (!buyer) continue;
        buyer.overflow -= 1;
      }
      placedLong += 1;
      if (i < shortCount) {
        placedShort += 1;
        taken.set(buyer.id, (taken.get(buyer.id) || 0) + 1);
      }
    }
  }

  const top = [...taken.entries()].sort((a, b) => b[1] - a[1])[0];
  return {
    short: (100 * placedShort) / (RUNS * shortCount),
    long: (100 * placedLong) / (RUNS * longCount),
    topBuyerId: top ? top[0] : null,
  };
};

const typicalAt = (pace, ms) => {
  const hour = dayjs(ms).tz('America/New_York').hour();
  return hour >= 9 ? pace.day : pace.night;
};

// Leads expected over the next `hours`: the typical pace for each hour, scaled
// by the budget or by how fast leads are arriving now, whichever is higher.
const leadPace = ({ segment, leads, budget, now }) => {
  const pace = segment.typicalPace;
  const recent =
    leads.filter((lead) => now - toMillis(lead.createdAt) <= 3 * HOUR_MS)
      .length / 3;
  const scale = Math.max(
    budget ? budget / pace.dailyBudget : 1,
    recent / typicalAt(pace, now),
  );
  const expected = (hours) => {
    let total = 0;
    for (let quarter = 0; quarter < hours * 4; quarter += 1) {
      total += (typicalAt(pace, now + (quarter * HOUR_MS) / 4) * scale) / 4;
    }
    return total;
  };
  return { perHour: typicalAt(pace, now) * scale, expected };
};

// Where leads come from that no one can take now, by share of recent leads.
const uncoveredStates = (buyers, sample) => {
  const missed = new Map();
  for (const lead of sample) {
    const covered = buyers.some(
      (b) =>
        covers(b, lead.state) &&
        (b.overflow > 0 || (b.balance > 0 && b[lead.type] > 0)),
    );
    if (!covered) missed.set(lead.state, (missed.get(lead.state) || 0) + 1);
  }
  return [...missed.entries()]
    .map(([state, n]) => ({ state, share: (100 * n) / sample.length }))
    .sort((a, b) => b.share - a.share || a.state.localeCompare(b.state));
};

// The yes or no. `adsOn` is true, false, or null when Meta couldn't be read;
// null is judged by the stricter starting rules.
const judge = ({ adsOn, short, long, withoutTopBuyer }) => {
  const limits = adsOn ? THRESHOLDS.stop : THRESHOLDS.start;
  const check = (key, value) => ({
    key,
    value,
    // null: shown for context, doesn't decide the answer
    needs: limits[key] ?? null,
    pass: limits[key] === undefined ? null : value >= limits[key],
  });
  const checks = [
    check('short', short),
    check('long', long),
    check('withoutTopBuyer', withoutTopBuyer),
  ];
  const yes = checks.every((c) => c.pass !== false);
  return {
    answer: yes ? 'yes' : 'no',
    thin: yes && Boolean(adsOn) && short < THRESHOLDS.thin,
    checks,
  };
};

const round = (value) => Math.round(value);

const measureDemand = ({ segment, buyers, leads, ads, now, formLeads }) => {
  const sample = sampleFrom(leads, { formLeads });
  if (sample.length === 0) {
    throw new Error(`No recent ${segment.label} leads to forecast from`);
  }
  const pace = leadPace({ segment, leads, budget: ads.dailyBudget, now });
  const shortCount = Math.max(
    segment.minLeads,
    round(pace.expected(SHORT_HOURS)),
  );
  const longCount = Math.max(shortCount, round(pace.expected(LONG_HOURS)));
  const counts = { shortCount, longCount };

  const base = simulate(buyers, sample, counts);
  const top = buyers.find((buyer) => buyer.id === base.topBuyerId) || null;
  const without = top
    ? simulate(
      buyers.filter((buyer) => buyer !== top),
      sample,
      counts,
    ).short
    : base.short;

  return {
    label: segment.label,
    ads,
    // judged on the rounded numbers the page shows
    ...judge({
      adsOn: ads.on,
      short: round(base.short),
      long: round(base.long),
      withoutTopBuyer: round(without),
    }),
    topBuyer: top ? top.name : null,
    leadsPerHour: Math.round(pace.perHour * 10) / 10,
    shortCount,
    longCount,
    owed: buyers.reduce((sum, buyer) => sum + buyer.owed, 0),
    buyers: buyers
      .map((buyer) => ({
        id: buyer.id,
        name: buyer.name,
        owed: buyer.owed,
        states: buyer.states.has('ALL') ? null : buyer.states.size,
      }))
      .sort((a, b) => b.owed - a.owed),
    uncoveredStates: uncoveredStates(buyers, sample).map((s) => ({
      ...s,
      share: Math.round(s.share * 10) / 10,
    })),
  };
};

// What to email now, and the alert state to save after it is sent.
//   stop   ads are on and the answer is no: at once, then every REMIND_HOURS
//   start  ads are off and the answer is yes: once it has held for two checks
// Ads that couldn't be read count as on, but only below the stop line.
const nextAlert = (previous, demand, now) => {
  const { kind = null, sentAt = {}, startChecks = 0 } = previous || {};
  const short = demand.checks.find((c) => c.key === 'short').value;
  const shouldStop =
    demand.ads.on === null
      ? short < THRESHOLDS.stop.short
      : demand.ads.on && demand.answer === 'no';
  const shouldStart = demand.ads.on === false && demand.answer === 'yes';
  const dueAgain = (k) => now - (sentAt[k] || 0) >= REMIND_HOURS * HOUR_MS;

  const checks = shouldStart ? startChecks + 1 : 0;
  let send = null;
  if (shouldStop && (kind !== 'stop' || dueAgain('stop'))) send = 'stop';
  if (shouldStart && kind !== 'start' && checks >= 2 && dueAgain('start')) {
    send = 'start';
  }

  let nextKind = null;
  if (shouldStop) nextKind = 'stop';
  else if (shouldStart && (send === 'start' || kind === 'start')) {
    nextKind = 'start';
  }
  return {
    send,
    state: {
      kind: nextKind,
      startChecks: checks,
      sentAt: send ? { ...sentAt, [send]: now } : sentAt,
    },
  };
};

module.exports = {
  toMillis,
  websiteBuyers,
  instantFormBuyers,
  switchedOffAgents,
  simulate,
  uncoveredStates,
  judge,
  measureDemand,
  nextAlert,
};
