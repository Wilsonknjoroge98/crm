const { toE164 } = require('../integrations/sendblue');

// Each brand's live transfer pool keeps its own copy of the agent's phone
// (gsq functions telnyxCallControl dials it from there), next to the one on
// agents/{email} that new-lead texts and returning-lead calls use.
const LIVE_TRANSFER_POOLS = ['live_transfers', 'keyley_live_transfers'];

// Stored as +1XXXXXXXXXX; null when it isn't a US number.
const normalizeAgentPhone = (phone) =>
  typeof phone === 'string' ? toE164(phone) : null;

// Only the pool docs the agent already has. Creating one would put them in
// a pool they never bought into.
const existingLiveTransferRefs = async (db, email) => {
  const refs = LIVE_TRANSFER_POOLS.map((name) =>
    db.collection(name).doc(email),
  );
  const snapshots = await Promise.all(refs.map((ref) => ref.get()));
  return refs.filter((_, i) => snapshots[i].exists);
};

module.exports = {
  LIVE_TRANSFER_POOLS,
  normalizeAgentPhone,
  existingLiveTransferRefs,
};
