import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sayNumber } from '../../app/core/say-number.js';

test('a calculator prints numbers as a person writes them', () => {
  assert.equal(sayNumber(30000), '30,000');
  assert.equal(sayNumber(1234567.891), '1,234,567.891');
  assert.equal(sayNumber(0.5), '0.5');
  assert.equal(sayNumber(0.00000003), '0.00000003');
  assert.equal(sayNumber(0.000012345), '0.000012');
  assert.equal(sayNumber(-40000), '-40,000');
  assert.equal(sayNumber(0), '0');
  assert.equal(sayNumber(3e-12), '3 × 10⁻¹²');
  assert.equal(sayNumber(3e15), '3 × 10¹⁵');
  assert.equal(sayNumber(NaN), '—');
});
