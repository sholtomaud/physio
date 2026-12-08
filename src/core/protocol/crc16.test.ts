import { test } from 'node:test';
import assert from 'node:assert/strict';
import { crc16 } from './crc16.ts';

test('CRC-16/CCITT-FALSE matches the catalogue check value (DV-3)', () => {
  // The standard check input "123456789" gives 0x29B1 for this CRC.
  assert.equal(crc16(new TextEncoder().encode('123456789')), 0x29b1);
  assert.equal(crc16(new Uint8Array()), 0xffff);
});
