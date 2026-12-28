// Delivery CRMs on gsq's agents/{email}, for the server. Same names and
// rules as gsq (functions/utils/deliveryCrm.js) and the client
// (client/src/utils/crmIntegrations.js): only an explicit `true` counts.

// GSQ's flags; Keyley swaps in its own Ringy flag.
const DELIVERY_CRM_FLAGS = {
  gsq: [
    'ringyEnabled',
    'ghlEnabled',
    'sendBlueEnabled',
    'insurDialEnabled',
    'agentOSEnabled',
    'orionAIEnabled',
  ],
  keyley: [
    'keyleyRingyEnabled',
    'ghlEnabled',
    'sendBlueEnabled',
    'insurDialEnabled',
    'agentOSEnabled',
    'orionAIEnabled',
  ],
};

const hasDeliveryCrm = (agent, brand = 'gsq') =>
  (DELIVERY_CRM_FLAGS[brand] || DELIVERY_CRM_FLAGS.gsq).some(
    (flag) => agent?.[flag] === true,
  );

const isFexDigitalOnly = (agent) => agent?.fexDigitalOnly === true;

const canReceiveGsqWeb = (agent) =>
  hasDeliveryCrm(agent) || isFexDigitalOnly(agent);

// GSQ Website's deliver switch starts off and turns on by itself the moment an
// agent first confirms where GSQ leads go (a GSQ CRM or FEX Digital only,
// going from neither to one). Later changes leave an agent's own pause alone.
const startsGsqWebDelivery = (before, after) =>
  !canReceiveGsqWeb(before) && canReceiveGsqWeb(after);

module.exports = {
  DELIVERY_CRM_FLAGS,
  hasDeliveryCrm,
  isFexDigitalOnly,
  startsGsqWebDelivery,
};
