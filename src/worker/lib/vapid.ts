// Minimal Web Push sender for payload-less notifications (no aes128gcm body encryption needed --
// the push carries no data, the service worker just shows a fixed "log your hours" notification
// on the 'push' event). Only VAPID JWT auth is required for that.

export type PushSubscription = {
	endpoint: string;
	p256dh: string;
	auth: string;
};

function base64UrlEncode(bytes: Uint8Array): string {
	let str = '';
	for (const b of bytes) str += String.fromCharCode(b);
	return btoa(str).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function textToBase64Url(text: string): string {
	return base64UrlEncode(new TextEncoder().encode(text));
}

async function importVapidPrivateKey(jwk: JsonWebKey): Promise<CryptoKey> {
	return crypto.subtle.importKey('jwk', jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
}

async function signVapidJwt(audience: string, subject: string, privateJwk: JsonWebKey): Promise<string> {
	const header = { typ: 'JWT', alg: 'ES256' };
	const claims = { aud: audience, exp: Math.floor(Date.now() / 1000) + 12 * 60 * 60, sub: subject };
	const unsigned = `${textToBase64Url(JSON.stringify(header))}.${textToBase64Url(JSON.stringify(claims))}`;

	const key = await importVapidPrivateKey(privateJwk);
	// crypto.subtle.sign for ECDSA already returns the raw IEEE P1363 (r||s) signature format
	// that JWS/VAPID requires -- no DER decoding step needed, unlike Node's non-Web-Crypto APIs.
	const signature = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(unsigned));

	return `${unsigned}.${base64UrlEncode(new Uint8Array(signature))}`;
}

export type PushResult = { ok: boolean; status: number; expired: boolean };

export async function sendPush(
	subscription: PushSubscription,
	vapidPublicKey: string,
	vapidPrivateJwk: JsonWebKey,
	vapidSubject: string,
): Promise<PushResult> {
	const endpointUrl = new URL(subscription.endpoint);
	const audience = `${endpointUrl.protocol}//${endpointUrl.host}`;
	const jwt = await signVapidJwt(audience, vapidSubject, vapidPrivateJwk);

	const res = await fetch(subscription.endpoint, {
		method: 'POST',
		headers: {
			Authorization: `vapid t=${jwt}, k=${vapidPublicKey}`,
			TTL: '60',
			'Content-Length': '0',
		},
	});

	// 404/410 mean the browser dropped the subscription -- caller should delete it.
	return { ok: res.ok, status: res.status, expired: res.status === 404 || res.status === 410 };
}
