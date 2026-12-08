import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validate, type Schema } from './schema.ts';

const schema: Schema = {
  type: 'object',
  required: ['key', 'year'],
  additionalProperties: false,
  properties: {
    key: { type: 'string', pattern: '^[A-Z]' },
    year: { type: 'integer', minimum: 1800 },
    kind: { enum: ['article', 'book'] },
    cite: { type: 'array', items: { type: 'string' }, minItems: 1 },
  },
};

test('a valid value has no errors', () => {
  assert.deepEqual(
    validate(schema, { key: 'A1', year: 2001, cite: ['x'] }),
    []
  );
});

test('reports missing, extra, wrong-type, pattern, enum, minimum and minItems errors with paths', () => {
  const errors = validate(schema, {
    key: 'a',
    year: 1700,
    kind: 'blog',
    cite: [],
    extra: 1,
  });
  assert.deepEqual(errors.sort(), [
    '$.cite: expected at least 1 item(s)',
    '$.extra: unexpected property',
    '$.key: does not match ^[A-Z]',
    '$.kind: must be one of article, book',
    '$.year: must be >= 1800',
  ]);
  assert.deepEqual(validate(schema, { key: 'A', year: 2001.5 }), [
    '$.year: expected integer',
  ]);
  assert.deepEqual(validate(schema, {}).sort(), [
    '$.key: required',
    '$.year: required',
  ]);
});

test('validates array items and $ref definitions', () => {
  const s: Schema = {
    type: 'array',
    items: { $ref: '#/definitions/n' },
    definitions: { n: { type: 'number' } },
  };
  assert.deepEqual(validate(s, [1, 'two']), ['$[1]: expected number']);
});
