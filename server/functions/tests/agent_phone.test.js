/* global describe, expect, test */

const {
  normalizeAgentPhone,
  existingLiveTransferRefs,
} = require('../shared/agent_phone');

describe('normalizeAgentPhone', () => {
  test.each([
    ['(512) 555-0134', '+15125550134'],
    ['512.555.0134', '+15125550134'],
    ['1 512 555 0134', '+15125550134'],
    ['+15125550134', '+15125550134'],
  ])('stores %s as %s', (input, expected) => {
    expect(normalizeAgentPhone(input)).toBe(expected);
  });

  test.each([['555-0134'], ['+44 20 7946 0958'], [''], [5125550134], [null]])(
    'rejects %p',
    (input) => {
      expect(normalizeAgentPhone(input)).toBeNull();
    },
  );
});

describe('existingLiveTransferRefs', () => {
  const makeDb = (existing) => ({
    collection: (name) => ({
      doc: (id) => ({
        path: `${name}/${id}`,
        get: async () => ({ exists: existing.includes(name) }),
      }),
    }),
  });

  test('returns both pools when the agent has both', async () => {
    const refs = await existingLiveTransferRefs(
      makeDb(['live_transfers', 'keyley_live_transfers']),
      'agent@example.com',
    );
    expect(refs.map((ref) => ref.path)).toEqual([
      'live_transfers/agent@example.com',
      'keyley_live_transfers/agent@example.com',
    ]);
  });

  test('leaves out a pool the agent never bought into', async () => {
    const refs = await existingLiveTransferRefs(
      makeDb(['live_transfers']),
      'agent@example.com',
    );
    expect(refs.map((ref) => ref.path)).toEqual([
      'live_transfers/agent@example.com',
    ]);
  });

  test('returns nothing when the agent has no pool docs', async () => {
    expect(await existingLiveTransferRefs(makeDb([]), 'a@b.com')).toEqual([]);
  });
});
