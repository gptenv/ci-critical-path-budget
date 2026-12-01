import assert from 'node:assert/strict';
import test from 'node:test';
import service from './service.mjs';

test('the documented example matches the service result', () => {
  assert.deepEqual(service.run(service.schema.parse(service.example)), service.expected);
});
