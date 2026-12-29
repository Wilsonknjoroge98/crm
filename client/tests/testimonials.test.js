import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import {
  TESTIMONIALS,
  quoteParts,
} from '../src/views/landing/testimonials/testimonialsData.js';

test('every testimonial has a unique id, a name, a quote and a real photo', () => {
  assert.equal(
    new Set(TESTIMONIALS.map((t) => t.id)).size,
    TESTIMONIALS.length,
  );
  for (const t of TESTIMONIALS) {
    assert.ok(t.name && t.quote, t.id);
    assert.ok(
      existsSync(new URL(`../public${t.photo}`, import.meta.url)),
      `${t.id}: missing ${t.photo}`,
    );
  }
});

test('emphasis is a phrase from the quote, and never changes the wording', () => {
  for (const t of TESTIMONIALS) {
    if (t.emphasis) assert.ok(t.quote.includes(t.emphasis), t.id);
    const { before, strong, after } = quoteParts(t);
    assert.equal(before + strong + after, t.quote);
  }
});

test('a quote with no matching emphasis renders whole', () => {
  const plain = { before: 'Good leads.', strong: '', after: '' };
  assert.deepEqual(quoteParts({ quote: 'Good leads.' }), plain);
  assert.deepEqual(quoteParts({ quote: 'Good leads.', emphasis: 'x' }), plain);
});
