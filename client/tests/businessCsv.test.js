import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import test from 'node:test';
import ExcelJS from 'exceljs';
import { buildBusinessCsv } from '../src/utils/businessCsv.js';

const now = new Date(2026, 11, 15);

const readCsv = async (people, agents = []) => {
  const workbook = new ExcelJS.Workbook();
  const worksheet = await workbook.csv.read(
    Readable.from([buildBusinessCsv(people, agents, now)]),
    { map: (value) => value },
  );
  const [headers, ...rows] = worksheet.getSheetValues().slice(1);
  const labels = headers.slice(1);
  assert.equal(new Set(labels).size, labels.length, 'Headers must be unique');
  return rows.map((row) => Object.fromEntries(labels.map(
    (label, i) => [label, row[i + 1] ?? ''],
  )));
};

test('exports all legacy lead details, preserving false, zero and a premium range', async () => {
  const [row] = await readCsv([{
    lead_id: 'lead-1',
    first_name: 'Maya',
    last_name: 'Example',
    date_of_birth: '1960-12-16',
    smoker: false,
    face_amount: 25000,
    premium_min: 70,
    premium_max: 90,
    selected_carrier: 'Quote Carrier',
    selected_plan: 'Quote Plan',
    beneficiary: 'Daughter',
    priority: 0,
    availability: 'Morning',
    why: 'Family',
    height_feet: 5,
    height_inches: 6,
    weight_lbs: 160,
    cholesterol_medication: false,
    blood_pressure_medication: true,
    verified: false,
    brand: 'gsq',
    sold: true, // A linked client, not the flag alone, determines Sold.
    refund_status: 'requested',
    lead_created_at: '2026-12-14T16:00:00Z',
    policies: [],
  }]);
  assert.deepEqual({
    ...Object.fromEntries([
      'Age', 'Smoker', 'Quoted Coverage Amount', 'Quoted Monthly Premium',
      'Selected Carrier', 'Selected Plan', 'Beneficiary', 'Priority',
      'Availability', 'Reason', 'BMI', 'Cholesterol Medication',
      'Blood Pressure Medication', 'Verified', 'Lead Source', 'Sold',
      'Refund Status', 'Lead Received At', 'Policy Number',
    ].map((key) => [key, row[key]])),
  }, {
    Age: '65', Smoker: 'No', 'Quoted Coverage Amount': '25000',
    'Quoted Monthly Premium': '70 to 90', 'Selected Carrier': 'Quote Carrier',
    'Selected Plan': 'Quote Plan', Beneficiary: 'Daughter', Priority: '0',
    Availability: 'Morning', Reason: 'Family', BMI: '25.8',
    'Cholesterol Medication': 'No', 'Blood Pressure Medication': 'Yes',
    Verified: 'No', 'Lead Source': 'GSQ Website', Sold: 'No',
    'Refund Status': 'requested', 'Lead Received At': '2026-12-14T16:00:00Z',
    'Policy Number': '',
  });
});

test('joins client details to every policy without overwriting the original quote', async () => {
  const rows = await readCsv([{
    lead_id: 'lead-2',
    client_id: 'client-2',
    first_name: 'Alex',
    last_name: 'Example',
    address: '10 Test Street',
    city: 'Testville',
    state: 'VT',
    zip: '05001',
    occupation: 'Driver',
    annual_income: 45000,
    face_amount: 20000,
    premium: 53.25,
    premium_min: 45,
    selected_carrier: 'Quote Carrier',
    sold: false,
    policies: [{
      id: 'policy-1',
      policy_number: 'A1',
      carrier_name: 'Policy Carrier A',
      product_name: 'Policy Product A',
      created_at: '2026-12-13',
      writing_agent_id: 'agent-1',
      premium_amount: 51,
      coverage_amount: 23000,
      policy_status: 'active',
      effective_date: '2026-12-16',
      sold_date: '2026-12-14',
      draft_day: 3,
      premium_frequency: 'Monthly',
    }, { id: 'policy-2', policy_number: 'B2', carrier_name: 'Policy Carrier B' }],
  }], [{ id: 'agent-1', first_name: 'Pat', last_name: 'Example' }]);
  assert.equal(rows.length, 2);
  assert.deepEqual(rows.map((row) => row['Policy Number']), ['A1', 'B2']);
  assert.ok(rows.every((row) => row['Client ID'] === 'client-2' &&
    row['Client Name'] === 'Alex Example' && row.Address === '10 Test Street' &&
    row['Zip Code'] === '05001' && row.Occupation === 'Driver' &&
    row['Annual Income'] === '45000' && row.Sold === 'Yes' &&
    row['Quoted Monthly Premium'] === '53.25' &&
    row['Quoted Coverage Amount'] === '20000' &&
    row['Selected Carrier'] === 'Quote Carrier'));
  assert.equal(rows[0]['Writing Agent'], 'Pat Example');
  assert.equal(rows[0]['Policy Premium Amount'], '51');
  assert.equal(rows[0]['Policy Coverage Amount'], '23000');
  assert.equal(rows[0]['Policy Premium Frequency'], 'Monthly');
  assert.equal(rows[0]['Policy Carrier'], 'Policy Carrier A');
});

test('keeps sales without policies, standalone clients and incomplete form answers', async () => {
  const rows = await readCsv([
    { lead_id: 'linked', client_id: 'no-policy' },
    { client_id: 'standalone', first_name: 'No Lead', policies: [{ policy_number: 'C3' }] },
    {
      lead_id: 'form',
      raw_fields: { age: '65-74', coverage: '$25k to $50k' },
      premium_min: 100,
      lead_vendor_name: 'Example Vendor',
    },
    { lead_id: 'ceiling-only', premium_max: 60 },
  ]);
  assert.equal(rows.length, 4);
  assert.equal(rows[0].Sold, 'Yes');
  assert.equal(rows[0]['Policy Number'], '');
  assert.equal(rows[1].Sold, '');
  assert.equal(rows[1]['Policy Number'], 'C3');
  assert.equal(rows[2].Age, '65-74');
  assert.equal(rows[2]['Quoted Coverage Amount'], '$25k to $50k');
  assert.equal(rows[2]['Quoted Monthly Premium'], '100+');
  assert.equal(rows[2]['Lead Source'], 'Example Vendor');
  assert.equal(rows[2].Verified, '');
  assert.equal(rows[3]['Quoted Monthly Premium'], 'Up to 60');
});

test('names house lead sources brand then channel', async () => {
  const rows = await readCsv([
    { lead_id: 'if', brand: 'gsq', gsq_instant_form: true },
    { lead_id: 'web', brand: 'gsq', gsq_instant_form: false },
    { lead_id: 'keyley', brand: 'keyley' },
  ]);
  assert.deepEqual(rows.map((row) => row['Lead Source']),
    ['GSQ Instant Form', 'GSQ Website', 'Keyley Website']);
});

test('keeps Unicode, quotes and line breaks and neutralizes formula-like text', async () => {
  const [row] = await readCsv([{
    lead_id: 'lead-3',
    first_name: 'Anaïs',
    last_name: '  =1+1',
    phone: '+15550102000',
    availability: '\tweekday',
    why: 'Family, said "yes"\nand asked to call.',
  }]);
  assert.equal(row['First Name'], 'Anaïs');
  assert.equal(row['Last Name'], "'  =1+1");
  assert.equal(row.Phone, '+15550102000');
  assert.equal(row.Availability, "'\tweekday");
  assert.equal(row.Reason, 'Family, said "yes"\nand asked to call.');
  assert.equal(row.Priority, '');
});

test('leaves signed phone numbers alone but still guards signed formulas', async () => {
  const rows = await readCsv([
    { first_name: '+1 (555) 010-2000', last_name: '-5550102000' },
    { first_name: '+1+cmd', last_name: '-2+3' },
  ].map((person) => ({ lead_id: 'x', ...person })));
  assert.equal(rows[0]['First Name'], '+1 (555) 010-2000');
  assert.equal(rows[0]['Last Name'], '-5550102000');
  assert.equal(rows[1]['First Name'], "'+1+cmd");
  assert.equal(rows[1]['Last Name'], "'-2+3");
});
