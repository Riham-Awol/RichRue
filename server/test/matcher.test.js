// A skill the user describes using in their own experience text, but has not listed, is reported
// separately: partial credit, never silently added to their skills.
import { test } from 'node:test';
import assert from 'node:assert/strict';

process.env.AI_DISABLED = 'true';
const { computeMatch } = await import('../src/services/matcher.js');

test('skills mentioned only in experience text are "evidenced", not missing and not claimed', () => {
  const profile = {
    personal: { country: 'Kenya', city: 'Nairobi' },
    skills: { 'Technical Skills': ['Bookkeeping', 'IFRS'] },
    experience: [{ title: 'Accounts Intern', company: 'Mwangi & Co', startDate: '2023-08', endDate: '2024-01', bullets: ['Posted journal entries in QuickBooks.'] }],
    education: [{ degree: 'Bachelor of Commerce', field: 'Accounting', institution: 'University of Nairobi' }],
    projects: [], preferences: { targetRoles: ['Junior Accountant'] },
  };
  const job = { title: 'Junior Accountant', company: 'X', location: 'Nairobi, Kenya', workplaceType: 'onsite', requiredSkills: ['Bookkeeping', 'IFRS', 'QuickBooks', 'Xero'], preferredSkills: [], essentialRequirements: [], responsibilities: [] };
  const a = computeMatch(job, profile);
  assert.deepEqual(a.matchingSkills.sort(), ['Bookkeeping', 'IFRS']);
  assert.deepEqual(a.missingSkills, ['Xero']);
  assert.equal(a.evidencedSkills.length, 1);
  assert.equal(a.evidencedSkills[0].skill, 'QuickBooks');
  assert.match(a.evidencedSkills[0].where[0], /Accounts Intern at Mwangi & Co/);
  assert.ok(a.concerns.some((c) => /QuickBooks appears in your experience/.test(c)));
});
