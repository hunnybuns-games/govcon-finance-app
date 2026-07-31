// Reminder pushes carry no payload (see src/worker/lib/vapid.ts) -- just show a fixed message.
self.addEventListener('push', (event) => {
	event.waitUntil(
		self.registration.showNotification("Don't forget to log today's hours", {
			body: 'Open GovCon Finance to add your time before end of day.',
			icon: '/icon.svg',
			tag: 'timesheet-reminder',
		}),
	);
});

self.addEventListener('notificationclick', (event) => {
	event.notification.close();
	event.waitUntil(
		self.clients.matchAll({ type: 'window' }).then((clients) => {
			for (const client of clients) {
				if ('focus' in client) return client.focus();
			}
			if (self.clients.openWindow) return self.clients.openWindow('/timesheets');
		}),
	);
});
