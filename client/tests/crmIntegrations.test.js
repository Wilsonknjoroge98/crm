import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  AGENTOS_URL_PREFIX,
  CRM_INTEGRATIONS,
  isAgentOSUrl,
  isOrionAIUrl,
  ORION_AI_URL_PREFIX,
  KEYLEY_RINGY_SETUP_URL,
  hasDeliveryCrm,
  isFexDigitalOnly,
} from '../src/utils/crmIntegrations.js';

const guide = 'https://docs.google.com/document/d/1Kkaq6MMviMIaVh3iqZibDjymdAfrBT8iMHBjsuZooxY/edit?tab=t.0#heading=h.75ols7jcnv4y';

test('the CRM list replaces InsurDial with a separate Keyley Ringy card', () => {
  assert.deepEqual(CRM_INTEGRATIONS.map(({ key }) => key), [
    'ringy', 'keyleyRingy', 'ghl', 'agentOS', 'orionAI', 'sendblue',
  ]);
  const ringy = CRM_INTEGRATIONS.find(({ key }) => key === 'keyleyRingy');
  assert.equal(ringy.label, 'Keyley Ringy');
  assert.equal(ringy.field, 'keyleyRingyEnabled');
  assert.equal(ringy.setupUrl, guide);
  assert.equal(KEYLEY_RINGY_SETUP_URL, guide);
});

test('GSQ Ringy alone never satisfies Keyley delivery setup, and vice versa', () => {
  assert.equal(hasDeliveryCrm({ ringyEnabled: true }, 'gsq'), true);
  assert.equal(hasDeliveryCrm({ ringyEnabled: true }, 'keyley'), false);
  assert.equal(hasDeliveryCrm({ keyleyRingyEnabled: true }, 'keyley'), true);
  assert.equal(hasDeliveryCrm({ keyleyRingyEnabled: true }, 'gsq'), false);
});

test('shared delivery integrations still count for both brands', () => {
  for (const field of ['ghlEnabled', 'sendBlueEnabled', 'insurDialEnabled', 'agentOSEnabled', 'orionAIEnabled']) {
    assert.equal(hasDeliveryCrm({ [field]: true }, 'gsq'), true);
    assert.equal(hasDeliveryCrm({ [field]: true }, 'keyley'), true);
  }
  assert.equal(CRM_INTEGRATIONS.some(({ field }) => field === 'insurDialEnabled'), false);
});

test('toggle overrides are independent and use explicit false before stale data', () => {
  const data = { ringyEnabled: true, keyleyRingyEnabled: true };
  assert.equal(hasDeliveryCrm(data, 'keyley', { keyleyRingy: false }), false);
  assert.equal(hasDeliveryCrm(data, 'gsq', { keyleyRingy: false }), true);
  assert.equal(hasDeliveryCrm({}, 'keyley', { keyleyRingy: true }), true);
  assert.equal(hasDeliveryCrm({}, 'gsq', { keyleyRingy: true }), false);
  assert.equal(hasDeliveryCrm(data, 'gsq', { ringy: false }), false);
});

test('missing and truthy non-boolean flags do not look connected', () => {
  assert.equal(hasDeliveryCrm(undefined, 'keyley'), false);
  assert.equal(hasDeliveryCrm({ keyleyRingyEnabled: 'true' }, 'keyley'), false);
});

test('Set up opens states first, then the CRM dialog; only Keyley connects via its guide', () => {
  const source = readFileSync(new URL('../src/components/LeadsLedger.jsx', import.meta.url), 'utf8');
  assert.match(source, /readiness\[productId\]\.missing\.includes\('states'\)\s*\? onEditStates\(\)\s*: setCrmSetupFor\(source\)/);
  assert.match(source, /setupAction: keyleySetup/);
  assert.match(source, /setupAction: deliverySetup/);
  assert.match(source, /crmSetupFor === 'keyley'[\s\S]*?href: KEYLEY_RINGY_SETUP_URL[\s\S]*?target: '_blank'[\s\S]*?rel: 'noopener noreferrer'/);
});

// The rule itself is tested in deliveryReadiness.test.js; the ledger reads it.
test('FEX Digital only stands in for a CRM on Instant Form and Keyley Website', () => {
  const source = readFileSync(new URL('../src/components/LeadsLedger.jsx', import.meta.url), 'utf8');
  assert.match(source, /const readiness = deliveryReadiness\(data, \{ crmOverrides \}\)/);
  assert.match(source, /needsSetup: !readiness\.instant\.ready/);
  assert.match(source, /needsSetup: !readiness\.keyley\.ready/);
  assert.match(source, /saveFexDigitalOnly\(\{ data: \{ email, fexDigitalOnly: true \} \}\)/);
});

test('FEX Digital only is explicit and separate from external connections', () => {
  for (const value of [undefined, null, false, 'true', 'false', 1, 0, {}, []]) {
    assert.equal(isFexDigitalOnly({ fexDigitalOnly: value }), false);
  }
  assert.equal(isFexDigitalOnly(), false);
  assert.equal(isFexDigitalOnly({ fexDigitalOnly: true }), true);
  assert.equal(hasDeliveryCrm({ fexDigitalOnly: true }, 'gsq'), false);
  assert.equal(hasDeliveryCrm({ fexDigitalOnly: true }, 'keyley'), false);
});

test('AgentOS and Orion AI have cards that connect through the lead URL dialog', () => {
  const dialog = readFileSync(new URL('../src/components/LeadUrlDialog.jsx', import.meta.url), 'utf8');
  for (const [crmKey, field] of [['agentOS', 'agentOSEnabled'], ['orionAI', 'orionAIEnabled']]) {
    const integration = CRM_INTEGRATIONS.find(({ key }) => key === crmKey);
    assert.equal(integration.field, field);
    assert.equal(integration.hasLeadUrl, true);
    assert.equal(integration.brand, undefined);
    assert.match(dialog, new RegExp(`\\n  ${crmKey}: \\{`));
  }
  const source = readFileSync(new URL('../src/components/AccountDetails.jsx', import.meta.url), 'utf8');
  assert.match(source, /hasLeadUrl && \([\s\S]*?setLeadUrlCrm\(key\)[\s\S]*?Lead URL/);
  assert.match(source, /integration\?\.hasLeadUrl\) setLeadUrlCrm\(integration\.key\)/);
});

test('only an AFA inbound URL with a key looks like an AgentOS lead URL', () => {
  const url = `${AGENTOS_URL_PREFIX}0123456789abcdef0123456789abcdef`;
  assert.equal(isAgentOSUrl(url), true);
  assert.equal(isAgentOSUrl(`${url}/`), true);
  for (const bad of [
    undefined,
    '',
    AGENTOS_URL_PREFIX,
    '0123456789abcdef0123456789abcdef',
    url.replace('https://', 'http://'),
    url.replace('americanfirstagency.com', 'americanfirstagency.com.evil.test'),
    `${url}?x=1`,
  ]) {
    assert.equal(isAgentOSUrl(bad), false, String(bad));
  }
});

test("only Orion's lead webhook with a key looks like an Orion AI lead URL", () => {
  const url = `${ORION_AI_URL_PREFIX}0123456789abcdef0123456789abcdef`;
  assert.equal(isOrionAIUrl(url), true);
  assert.equal(isOrionAIUrl(`${url}/`), true);
  for (const bad of [
    undefined,
    '',
    ORION_AI_URL_PREFIX,
    url.replace('https://', 'http://'),
    url.replace('orionaisolutions.ai', 'orionaisolutions.ai.evil.test'),
    `${url}?x=1`,
    `${AGENTOS_URL_PREFIX}0123456789abcdef0123456789abcdef`,
  ]) {
    assert.equal(isOrionAIUrl(bad), false, String(bad));
  }
});
