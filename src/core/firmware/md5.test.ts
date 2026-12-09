import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { md5 } from './md5.ts';

test('md5 matches the RFC 1321 test suite', () => {
  const enc = (s: string) => new TextEncoder().encode(s);
  assert.equal(md5(enc('')), 'd41d8cd98f00b204e9800998ecf8427e');
  assert.equal(md5(enc('abc')), '900150983cd24fb0d6963f7d28e17f72');
  assert.equal(
    md5(
      enc(
        '12345678901234567890123456789012345678901234567890123456789012345678901234567890'
      )
    ),
    '57edf4a22be3c955ac49da2e2107b67a'
  );
});

test('md5 matches node:crypto across block boundaries', () => {
  for (const n of [55, 56, 63, 64, 65, 119, 120, 1000, 70_001]) {
    const bytes = new Uint8Array(n).map((_, i) => (i * 31 + 7) & 0xff);
    assert.equal(
      md5(bytes),
      createHash('md5').update(bytes).digest('hex'),
      `n=${n}`
    );
  }
});
