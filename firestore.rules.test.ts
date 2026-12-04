import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';

const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
const rulesContent = fs.readFileSync(rulesPath, 'utf8');

// Verify structural invariants of the hardened ruleset against the Dirty Dozen
const checks: Array<{ name: string; test: () => boolean }> = [
  {
    name: 'Global default-deny safety net present',
    test: () => /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;/.test(rulesContent),
  },
  {
    name: 'No blanket signed-in list on users (PII isolation)',
    test: () => /match \/users\/\{userId\}[\s\S]*?allow list:\s*if isAdmin\(\);/.test(rulesContent),
  },
  {
    name: 'Self-assigned package & balance zeroed on user create',
    test: () =>
      rulesContent.includes("incoming().packageType == 'none'") &&
      rulesContent.includes('incoming().balance == 0'),
  },
  {
    name: 'Atomic getAfter payment verification for package upgrade',
    test: () =>
      rulesContent.includes('getAfter(/databases/$(database)/documents/payments/$(incoming().lastPaymentId))'),
  },
  {
    name: 'Exact Paystack KES package amount enforcement',
    test: () =>
      rulesContent.includes("data.packageType == 'primary' && data.amount == 500") &&
      rulesContent.includes("data.packageType == 'secondary' && data.amount == 1000") &&
      rulesContent.includes("data.packageType == 'premium' && data.amount == 2000"),
  },
  {
    name: 'Task terminal state locking prevents post-approval student edits',
    test: () =>
      rulesContent.includes("existing().status == 'assigned'") &&
      rulesContent.includes("incoming().status == 'completed'"),
  },
  {
    name: 'Atomic balance deduction on payout creation',
    test: () =>
      rulesContent.includes('getAfter(/databases/$(database)/documents/users/$(request.auth.uid)).data.balance'),
  },
  {
    name: 'Email verification enforced for admin and sensitive writes',
    test: () => rulesContent.includes('request.auth.token.email_verified == true'),
  },
  {
    name: 'Path ID poisoning guard applied to single-doc targets',
    test: () => rulesContent.includes("id.matches('^[a-zA-Z0-9_\\\\-]+$')"),
  },
  {
    name: 'Clients and taskTemplates strictly restricted to admins',
    test: () =>
      /match \/clients\/\{clientId\}[\s\S]*?allow get: if isAdmin\(\)/.test(rulesContent) &&
      /match \/taskTemplates\/\{templateId\}[\s\S]*?allow get: if isAdmin\(\)/.test(rulesContent),
  },
];

for (const check of checks) {
  assert.equal(check.test(), true, `Security check failed: ${check.name}`);
}

console.log(`All ${checks.length} CampusEarn Firestore security assertions passed.`);
