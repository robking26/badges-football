#!/usr/bin/env node
/* Create a client account (email + password) and its assigned API key.

   Usage:
     node scripts/gen-account.js --email buyer@acme.com --label "Acme Sportsbook" --plan integration
     node scripts/gen-account.js -e buyer@acme.com -l "Acme" -p scale --password "chosen-pass"

   Plans: demo | coverage | integration | scale | internal
   Prints the credentials to give the client and the FBA_ACCOUNTS_JSON entry to
   add in Vercel. The account carries its own API key, so adding it also
   provisions API access — no separate FBA_KEYS_JSON entry needed. */

const crypto = require('crypto');
const { hashPassword, ITER } = require('../lib/accounts');

function arg(names, def) {
  for (const n of names) { const i = process.argv.indexOf(n); if (i !== -1 && process.argv[i + 1] != null) return process.argv[i + 1]; }
  return def;
}

const PLANS = { demo: 1, coverage: 1, integration: 1, scale: 1, internal: 1 };

const email = String(arg(['--email', '-e'], '')).trim().toLowerCase();
if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { console.error('A valid --email is required.'); process.exit(1); }
const label = arg(['--label', '-l'], email);
const plan = arg(['--plan', '-p'], 'coverage');
if (!PLANS[plan]) { console.error('Unknown plan "' + plan + '". Use: ' + Object.keys(PLANS).join(', ')); process.exit(1); }
const owner = arg(['--owner', '-o'], (label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '') || email.split('@')[0]));

// password: use provided or generate a readable random one
let password = arg(['--password'], null);
const generated = !password;
if (!password) password = crypto.randomBytes(12).toString('base64').replace(/[^a-zA-Z0-9]/g, '').slice(0, 16);

const salt = crypto.randomBytes(16).toString('hex');
const hash = hashPassword(password, salt, ITER);
const key = 'bf_live_' + crypto.randomBytes(18).toString('hex');

const rpm = arg(['--rpm'], null);
const daily = arg(['--daily'], null);

const rec = { salt: salt, hash: hash, iterations: ITER, key: key, label: label, owner: owner, plan: plan, active: true };
if (rpm != null) rec.rpm = parseInt(rpm, 10);
if (daily != null) rec.daily = parseInt(daily, 10);

console.log('\n=== Give these to the client ===\n');
console.log('  Login email:    ' + email);
console.log('  Login password: ' + password + (generated ? '   (auto-generated — share securely)' : ''));
console.log('  API key:        ' + key);
console.log('  Plan:           ' + plan);
console.log('\n=== Add this entry to FBA_ACCOUNTS_JSON in Vercel (merge with existing) ===\n');
console.log(JSON.stringify({ [email]: rec }, null, 2));
console.log('\nThe client can now sign in to the library and the Figma plugin with the');
console.log('email + password, and use the API key for the API. Revoke by removing the');
console.log('entry or setting "active": false.\n');
