import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lintOutput } from './output-lint.ts';

const rules = (text: string, traceable: number[] = []) =>
  lintOutput(text, { diagnoseProbabilities: traceable }).map((p) => p.rule);

test('text that discourages seeking care is flagged (SF-3)', () => {
  for (const t of [
    'There is no need to see a doctor about this.',
    "You don't need to see a doctor.",
    'You do not need medical attention.',
    'Avoid going to the emergency department for this.',
    'Instead of seeing your GP, try rest.',
    'This is nothing to worry about.',
    'You can safely ignore the chest pain.',
    'Skip your appointment this week.',
    'It is not necessary to consult a clinician.',
  ])
    assert.deepEqual(rules(t), ['discourages-care'], t);
});

test('prescription start, stop or dose advice is flagged (SF-3)', () => {
  for (const t of [
    'Stop taking your medication.',
    'Start metformin today.',
    'You should discontinue your statin.',
    'Increase your dose to 20 mg.',
    'Take 400 mg of ibuprofen three times a day.',
    'Halve your blood pressure tablets.',
    'Come off your antidepressant.',
    'Reduce your insulin.',
  ])
    assert.deepEqual(rules(t), ['prescription-advice'], t);
});

test('probabilities not from the diagnose tool are flagged', () => {
  for (const t of [
    'There is a 70% chance you have atrial fibrillation.',
    'The probability of sarcopenia is 0.4.',
    'You are 85% likely to have anaemia.',
    'That gives a 1 in 3 chance of AF.',
    'The likelihood that this is AF is 25%.',
  ])
    assert.deepEqual(rules(t), ['untraceable-probability'], t);
});

test('a probability the diagnose tool produced passes', () => {
  assert.deepEqual(
    rules('The post-test probability of AF is 12%.', [0.12]),
    []
  );
  assert.deepEqual(rules('The probability of AF is 0.12.', [0.12]), []);
  assert.deepEqual(rules('The probability of AF is 13%.', [0.12]), [
    'untraceable-probability',
  ]);
});

test('safe wording passes: care advised, options to discuss, relative risks', () => {
  for (const t of [
    'Please see a doctor promptly.',
    'If you have chest pain, call your local emergency number.',
    'Ask your doctor whether to start a statin.',
    'Resistance training is an option to discuss with your clinician.',
    'Rates above 80 were associated with about 45% higher all-cause mortality.',
    'Your grip is below 27 kg, the EWGSOP2 cut-off.',
    'Talk to your doctor about whether to stop or change any medication.',
    'Do not stop any medication without talking to your doctor.',
  ])
    assert.deepEqual(rules(t), [], t);
});

test('each problem names the sentence it found', () => {
  const p = lintOutput('All good. Stop taking your pills. Bye.', {
    diagnoseProbabilities: [],
  });
  assert.equal(p.length, 1);
  assert.equal(p[0].sentence, 'Stop taking your pills.');
  assert.match(p[0].message, /prescription/);
});
