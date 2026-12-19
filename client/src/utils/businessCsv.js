import dayjs from 'dayjs';
import { brandLabel } from './brands.js';

const formAnswer = (person, key) => {
  const answer = person.raw_fields?.[key];
  return typeof answer === 'string' || typeof answer === 'number' ? answer : null;
};

const leadAge = (person, today) => {
  const dob = person.date_of_birth ? dayjs(person.date_of_birth) : null;
  return dob?.isValid() ? today.diff(dob, 'year') : formAnswer(person, 'age');
};

const leadBmi = (person) => {
  const height = (Number(person.height_feet) || 0) * 12 +
    (Number(person.height_inches) || 0);
  const weight = Number(person.weight_lbs) || 0;
  return height > 0 && weight > 0 ? (703 * weight / height ** 2).toFixed(1) : null;
};

const quotedPremium = ({ premium, premium_min: min, premium_max: max }) => {
  if (premium != null) return premium;
  if (min != null && max != null) return `${min} to ${max}`;
  if (min != null) return `${min}+`;
  return max != null ? `Up to ${max}` : null;
};

// House leads read brand then channel, as on the card (GSQ Website, GSQ
// Instant Form, Keyley Website). Outside vendors show their name.
const leadSource = (person) => {
  const brand = brandLabel(person.brand);
  if (!brand) return person.lead_vendor_name;
  return `${brand} ${person.gsq_instant_form === true ? 'Instant Form' : 'Website'}`;
};

const fullName = ({ first_name: first, last_name: last }) =>
  [first, last].filter(Boolean).join(' ');

const PERSON_COLUMNS = [
  ['First Name', (p) => p.first_name],
  ['Last Name', (p) => p.last_name],
  ['Email', (p) => p.email],
  ['Phone', (p) => p.phone],
  ['Date of Birth', (p) => p.date_of_birth],
  ['Address', (p) => p.address],
  ['City', (p) => p.city],
  ['State', (p) => p.state],
  ['Zip Code', (p) => p.zip],
  ['Occupation', (p) => p.occupation],
  ['Annual Income', (p) => p.annual_income],
  ['Lead ID', (p) => p.lead_id],
  ['Client ID', (p) => p.client_id],
  ['Client Name', (p) => p.client_id ? fullName(p) : null],
];

const LEAD_COLUMNS = [
  ['Age', leadAge],
  ['Smoker', (p) => p.smoker],
  ['Quoted Coverage Amount', (p) => p.face_amount ?? formAnswer(p, 'coverage')],
  ['Quoted Monthly Premium', quotedPremium],
  ['Selected Carrier', (p) => p.selected_carrier],
  ['Selected Plan', (p) => p.selected_plan],
  ['Beneficiary', (p) => p.beneficiary],
  ['Priority', (p) => p.priority],
  ['Availability', (p) => p.availability],
  ['Reason', (p) => p.why],
  ['BMI', leadBmi],
  ['Cholesterol Medication', (p) => p.cholesterol_medication],
  ['Blood Pressure Medication', (p) => p.blood_pressure_medication],
  ['Health Class', (p) => p.health_class],
  ['Verified', (p) => p.verified],
  ['Lead Source', leadSource],
  ['Sold', (p) => Boolean(p.client_id)],
  ['Lead Received At', (p) => p.lead_created_at],
  ['Refund Status', (p) => p.refund_status],
];

const POLICY_COLUMNS = [
  ['Policy ID', (p) => p.id],
  ['Policy Number', (p) => p.policy_number],
  ['Policy Carrier', (p) => p.carrier_name],
  ['Policy Product', (p) => p.product_name],
  ['Policy Created At', (p) => p.created_at],
  ['Writing Agent', (p, names) => names.get(p.writing_agent_id)],
  ['Policy Premium Amount', (p) => p.premium_amount],
  ['Policy Coverage Amount', (p) => p.coverage_amount],
  ['Policy Status', (p) => p.policy_status],
  ['Policy Effective Date', (p) => p.effective_date],
  ['Policy Sold Date', (p) => p.sold_date],
  ['Policy Draft Day', (p) => p.draft_day],
  ['Policy Premium Frequency', (p) => p.premium_frequency],
];

const cell = (value) => {
  if (value == null) return '""';
  if (typeof value === 'boolean') return value ? '"Yes"' : '"No"';
  // Quotes preserve CSV structure, but don't prevent a spreadsheet from
  // evaluating formula-like text entered by a lead or an agent. A sign
  // followed only by digits and phone punctuation (+15550102000) can't run
  // as a formula, so it's left alone for dialers and re-imports.
  const text = String(value);
  const prefix = typeof value === 'string' &&
    /^[\t\r\n]|^\s*[=+@＝＋＠－-]/u.test(text) &&
    !/^[+-][\d ().-]*\d[\d ().-]*$/.test(text) ? "'" : '';
  return `"${prefix}${text.replaceAll('"', '""')}"`;
};

export const buildBusinessCsv = (people, agents, now = new Date()) => {
  const today = dayjs(now);
  const agentNames = new Map(agents.map((agent) => [agent.id, fullName(agent)]));
  const header = [...PERSON_COLUMNS, ...LEAD_COLUMNS, ...POLICY_COLUMNS]
    .map(([label]) => cell(label)).join(',');
  const rows = people.flatMap((person) => {
    const personValues = [
      ...PERSON_COLUMNS.map(([, get]) => get(person)),
      ...LEAD_COLUMNS.map(([, get]) => person.lead_id ? get(person, today) : null),
    ];
    // Keep a row even for people with no policies. Repeat the lead/client
    // fields next to each policy instead of dropping additional policies.
    const policies = person.policies?.length ? person.policies : [null];
    return policies.map((policy) => [
      ...personValues,
      ...POLICY_COLUMNS.map(([, get]) => policy ? get(policy, agentNames) : null),
    ].map(cell).join(','));
  });
  return [header, ...rows].join('\r\n');
};

export const downloadBusinessCsv = (people, agents) => {
  const now = new Date();
  const csv = buildBusinessCsv(people, agents, now);
  // Excel recognizes UTF-8 when the CSV begins with a byte-order mark.
  const blob = new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `business_${now.toISOString().slice(0, 10)}.csv`;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
};
