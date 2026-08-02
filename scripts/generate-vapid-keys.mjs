#!/usr/bin/env node
// Generates a fresh VAPID keypair for push notifications. Run this once for production --
// the keypair committed in wrangler.jsonc / .dev.vars is dev-only and must never be reused
// for a real deployment (see README "Push notification reminders").

import { generateKeyPairSync } from 'node:crypto';

const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });

const base64url = (buf) => buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

const pubDer = publicKey.export({ type: 'spki', format: 'der' });
const rawPoint = pubDer.subarray(pubDer.length - 65); // uncompressed EC point, what PushManager.subscribe needs

console.log('VAPID_PUBLIC_KEY (put this in wrangler.jsonc "vars"):\n');
console.log(base64url(rawPoint));

console.log('\nVAPID_PRIVATE_KEY_JWK (set as a secret, never commit it):\n');
console.log(JSON.stringify(privateKey.export({ format: 'jwk' })));

console.log('\nSet the secret with:\n  npx wrangler secret put VAPID_PRIVATE_KEY_JWK\n(paste the JWK above when prompted)');
