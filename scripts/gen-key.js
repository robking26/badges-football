#!/usr/bin/env node
/* Mint a per-customer API key and print an FBA_KEYS_JSON snippet.

   Usage:
     node scripts/gen-key.js --label "Acme Sportsbook" --owner acme --plan integration
     node scripts/gen-key.js -l "Acme" -o acme -p scale --rpm 3000 --daily 0

   Plans: demo | coverage | integration | scale | internal
   Add the printed entry to the FBA_KEYS_JSON env var in the Vercel project
   (merge with any existing keys). Revoke by removing it or setting "active":false. */

const crypto = require('crypto');

function arg(names, def) {
  for (const n of names) {
    const i = process.argv.indexOf(n);
    if (i !== -1 && process.argv[i + 1] != null) return process.argv[i + 1];
  }
  return def;
}

const PLANS = { demo: 1, coverage: 1, integration: 1, scale: 1, internal: 1 };

const label = arg(['--label', '-l'], 'API key');
const owner = arg(['--owner', '-o'], (label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '') || 'customer'));
const plan = arg(['--plan', '-p'], 'coverage');
if (!PLANS[plan]) { console.error('Unknown plan "' + plan + '". Use: ' + Object.keys(PLANS).join(', ')); process.exit(1); }

const rpm = arg(['--rpm'], null);
const daily = arg(['--daily'], null);

const key = 'bf_live_' + crypto.randomBytes(18).toString('hex');

const rec = { label: label, owner: owner, plan: plan, active: true };
if (rpm != null) rec.rpm = parseInt(rpm, 10);
if (daily != null) rec.daily = parseInt(daily, 10);

console.log('\nAPI key (give this to the customer, store it securely — it is not recoverable):\n');
console.log('  ' + key + '\n');
console.log('Add this entry to FBA_KEYS_JSON (merge with existing keys):\n');
console.log(JSON.stringify({ [key]: rec }, null, 2));
console.log('\nExample request:');
console.log('  curl "https://badges.football/v1/account" -H "Authorization: Bearer ' + key + '"\n');
