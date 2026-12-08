import { test } from 'node:test';
import assert from 'node:assert/strict';
import { heuristicCv, diffProfile, normDate } from '../src/services/cvParser.js';
import { ownerProfile } from '../src/seed/profile.js';

const CV = `Riham Hassen
Addis Ababa, Ethiopia

EXPERIENCE
QA / Graduate Trainee - EthSwitch
Mar 2025 - Present
- Functional and API testing

Frontend Developer at Tofi Technologies, Sep 2024 – Feb 2025
• Built UI with React

EDUCATION
BSc in Computer Science, Hilcoe School of Technology and Computer Science, 2024

SKILLS
JavaScript, React, Python
`;

test('normDate handles common CV date formats', () => {
  assert.equal(normDate('Mar 2025'), '2025-03');
  assert.equal(normDate('September 2024'), '2024-09');
  assert.equal(normDate('03/2025'), '2025-03');
  assert.equal(normDate('2024'), '2024');
  assert.equal(normDate('Present'), '');
});

test('rule-based CV reading proposes blanks as fills and never applies them', () => {
  const cv = heuristicCv(CV);
  assert.equal(cv.experience.length, 2);
  assert.deepEqual([cv.experience[0].startDate, cv.experience[0].current], ['2025-03', true]);
  assert.equal(cv.education[0].degree, 'BSc');
  const profile = ownerProfile('Riham Hassen');
  const changes = diffProfile(profile, cv, 'cv.txt');
  const labels = changes.map((c) => c.label);
  assert.ok(labels.some((l) => /EthSwitch: Start date \(missing\)/.test(l)), labels.join(' | '));
  assert.ok(labels.some((l) => /Degree \(missing\)/.test(l)));
  assert.ok(labels.some((l) => /Graduation date \(missing\)/.test(l)));
  assert.ok(labels.includes('Skill: Python'));
  // Tofi dates match the profile → no conflict proposed
  assert.ok(!changes.some((c) => c.type === 'conflict' && /Tofi/.test(c.label)));
  // profile unchanged until approval
  assert.equal(profile.experience.find((e) => e.company === 'EthSwitch').startDate, '');
});
