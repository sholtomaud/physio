import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';

// Signed firmware (#70, docs/adr/0003-firmware-signing.md).

const sdkconfig = fs.readFileSync('firmware/hub/sdkconfig.defaults', 'utf8');
const set = (name: string) => new RegExp(`^${name}=y$`, 'm').test(sdkconfig);

test('the hub verifies updates against its key without burning eFuses', () => {
  assert.ok(set('CONFIG_SECURE_SIGNED_APPS_NO_SECURE_BOOT'));
  assert.ok(set('CONFIG_SECURE_SIGNED_APPS_RSA_SCHEME'));
  assert.ok(set('CONFIG_SECURE_SIGNED_ON_UPDATE_NO_SECURE_BOOT'));
  // Hardware Secure Boot and flash encryption are irreversible: opt-in
  // only, never in the defaults (ADR 0003).
  assert.ok(!set('CONFIG_SECURE_BOOT'));
  assert.ok(!set('CONFIG_SECURE_FLASH_ENC_ENABLED'));
  // The build stays unsigned, so it is reproducible; release.sh signs.
  assert.match(sdkconfig, /^CONFIG_SECURE_BOOT_BUILD_SIGNED_BINARIES=n$/m);
});

test('a release is signed, and refused without a key', () => {
  const script = fs.readFileSync('firmware/hub/release.sh', 'utf8');
  assert.match(script, /espsecure\S* sign-data --version 2/);
  assert.match(script, /signing-key\.sha256/);
});

// CI runs the tests in a container as a different user from the checkout's
// owner; trusting the directory for these read-only calls keeps git working.
const git = (...args: string[]) =>
  execFileSync('git', ['-c', 'safe.directory=*', ...args], {
    encoding: 'utf8',
  });

test('no private key is tracked, and the key folder is ignored', () => {
  const files = git('ls-files')
    .split('\n')
    .filter((f) => f && fs.existsSync(f) && fs.statSync(f).isFile());
  // -{5}, so neither this file nor CI's git grep matches itself.
  const marker = new RegExp('BEGIN [A-Z ]*PRIVATE KEY-{5}');
  const keys = files.filter((f) => marker.test(fs.readFileSync(f, 'latin1')));
  assert.deepEqual(keys, []);
  const ignored = git('check-ignore', 'firmware/hub/keys/signing-key.pem');
  assert.match(ignored, /signing-key\.pem/);
});
