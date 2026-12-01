/**
 * One-off backfill: sets gsq_id on Instant Form leads that landed before gsq
 * sent their instant_form_leads doc id, so every lead we delivered carries
 * one (the leaderboard and public stats count delivered sales by gsq_id).
 *
 * A crm row is matched to the gsq doc with its phone that was issued or
 * redistributed to the row's agent. When the same person filled the form
 * twice and both docs went to that agent, the doc created closest to the
 * crm row wins. A row with no such doc is reported and left alone. Older docs are keyed by Meta's leadgenId
 * rather than a uuid; the doc id is stored either way.
 *
 * Idempotent: only rows still missing a gsq_id are read.
 *
 * Usage (from server/functions):
 *   node scripts/backfillInstantFormGsqIds.js --dry-run
 *   node scripts/backfillInstantFormGsqIds.js
 *
 * Env: SUPABASE_SERVICE_ROLE_KEY, GSQ_PROJECT_ID, GSQ_SERVICE_ACCOUNT_KEY,
 * read from .env and .secret.local (the service role key only lives in the
 * latter). Firebase injects these when serving functions; a plain `node`
 * run has to load them itself.
 */
const path = require('path');

require('dotenv').config({
  path: [
    path.join(__dirname, '..', '.secret.local'),
    path.join(__dirname, '..', '.env'),
  ],
});

const { Firestore } = require('@google-cloud/firestore');
const { supabaseService } = require('../services/supabase');
const { GSQ_PLATFORM_EMAIL, SUPER_ADMIN_EMAIL } = require('../integrations/GSQ');

const PAGE_SIZE = 1000;

const normalizeEmail = (value) =>
  String(value ?? '')
    .trim()
    .toLowerCase();

// gsq email -> crm email. inboundGSQ files leads issued to the GSQ platform
// email under the super admin; Cameron Johnson's crm login differs from the
// email gsq issues his leads to.
const CRM_EMAIL_BY_GSQ_EMAIL = {
  [GSQ_PLATFORM_EMAIL]: SUPER_ADMIN_EMAIL,
  'cameron_05@icloud.com': 'cameronxjohnson05@gmail.com',
};
const crmEmail = (gsqEmail) => {
  const email = normalizeEmail(gsqEmail);
  return CRM_EMAIL_BY_GSQ_EMAIL[email] ?? email;
};

const msFrom = (row, doc) =>
  Math.abs(new Date(row.created_at) - (doc.get('createdAt')?.toMillis() ?? 0));

// redistributedTo may hold one email or a list of them
const isAssignedTo = (data, email) =>
  [data.issuedTo, ...[].concat(data.redistributedTo ?? [])].some(
    (assignee) => crmEmail(assignee) === email,
  );

const parseArgs = (argv) => {
  const args = { dryRun: false };
  for (const arg of argv) {
    if (arg === '--dry-run') args.dryRun = true;
    else throw new Error(`Unknown argument: ${arg}`);
  }
  return args;
};

const fetchRowsMissingGsqId = async () => {
  const rows = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await supabaseService
      .from('leads')
      .select('id, phone, agent_id, created_at')
      .eq('gsq_instant_form', true)
      .is('gsq_id', null)
      .order('id')
      .range(from, from + PAGE_SIZE - 1);
    if (error) throw error;
    rows.push(...data);
    if (data.length < PAGE_SIZE) return rows;
  }
};

const fetchAgentEmails = async () => {
  const { data, error } = await supabaseService.from('agents').select('id, email');
  if (error) throw error;
  return new Map(data.map(({ id, email }) => [id, normalizeEmail(email)]));
};

const main = async () => {
  const args = parseArgs(process.argv.slice(2));
  const firestore = new Firestore({
    projectId: process.env.GSQ_PROJECT_ID,
    credentials: JSON.parse(process.env.GSQ_SERVICE_ACCOUNT_KEY),
  });

  const [rows, agentEmails] = await Promise.all([
    fetchRowsMissingGsqId(),
    fetchAgentEmails(),
  ]);
  console.log(
    `${args.dryRun ? '[dry run] ' : ''}${rows.length} instant form lead(s) without a gsq_id`,
  );

  const docsByPhone = new Map();
  const docsWithPhone = async (phone) => {
    if (!docsByPhone.has(phone)) {
      const snapshot = await firestore
        .collection('instant_form_leads')
        .where('phone', '==', phone)
        .get();
      docsByPhone.set(phone, snapshot.docs);
    }
    return docsByPhone.get(phone);
  };

  const summary = { set: 0, unmatched: [], closest: [] };
  for (const row of rows) {
    const email = agentEmails.get(row.agent_id);
    const matches = row.phone
      ? (await docsWithPhone(row.phone)).filter((doc) =>
          isAssignedTo(doc.data(), email),
        )
      : [];

    if (matches.length === 0) {
      summary.unmatched.push(row.id);
      continue;
    }
    matches.sort((a, b) => msFrom(row, a) - msFrom(row, b));
    const gsqId = matches[0].id;
    if (matches.length > 1) {
      const hours = (msFrom(row, matches[0]) / 36e5).toFixed(1);
      summary.closest.push(
        `${row.id} -> ${gsqId} (${hours}h apart; passed over ` +
          `${matches.slice(1).map((doc) => doc.id).join(', ')})`,
      );
    }

    if (!args.dryRun) {
      const { error } = await supabaseService
        .from('leads')
        .update({ gsq_id: gsqId })
        .eq('id', row.id)
        .is('gsq_id', null);
      if (error) throw error;
    }
    summary.set++;
  }

  console.log(
    `${args.dryRun ? 'would set' : 'set'} ${summary.set}, ` +
      `unmatched ${summary.unmatched.length}, picked closest of several ${summary.closest.length}`,
  );
  if (summary.unmatched.length) console.log('unmatched leads:', summary.unmatched.join(', '));
  if (summary.closest.length) {
    console.log(`picked closest:\n  ${summary.closest.join('\n  ')}`);
  }
};

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
