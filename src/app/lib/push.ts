import { api } from './api';

function urlBase64ToUint8Array(base64Url: string): Uint8Array {
	const padded = base64Url.padEnd(base64Url.length + ((4 - (base64Url.length % 4)) % 4), '=');
	const base64 = padded.replace(/-/g, '+').replace(/_/g, '/');
	const raw = atob(base64);
	return Uint8Array.from([...raw].map((char) => char.charCodeAt(0)));
}

export function pushSupported(): boolean {
	return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

async function getRegistration(): Promise<ServiceWorkerRegistration> {
	return navigator.serviceWorker.getRegistration('/sw.js').then((existing) => existing ?? navigator.serviceWorker.register('/sw.js'));
}

export async function getCurrentSubscription(): Promise<PushSubscription | null> {
	if (!pushSupported()) return null;
	const registration = await getRegistration();
	return registration.pushManager.getSubscription();
}

export async function subscribeToPush(): Promise<void> {
	if (!pushSupported()) throw new Error('Push notifications are not supported in this browser');

	const permission = await Notification.requestPermission();
	if (permission !== 'granted') throw new Error('Notification permission was not granted');

	const registration = await getRegistration();
	const { publicKey } = await api.get<{ publicKey: string }>('/push/vapid-public-key');

	const subscription = await registration.pushManager.subscribe({
		userVisibleOnly: true,
		applicationServerKey: urlBase64ToUint8Array(publicKey) as BufferSource,
	});

	const json = subscription.toJSON();
	await api.post('/push/subscribe', { endpoint: json.endpoint, keys: json.keys });
}

export async function unsubscribeFromPush(): Promise<void> {
	const subscription = await getCurrentSubscription();
	if (!subscription) return;
	await api.post('/push/unsubscribe', { endpoint: subscription.endpoint }).catch(() => undefined);
	await subscription.unsubscribe();
}
