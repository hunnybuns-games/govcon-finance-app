export type Env = {
	DB: D1Database;
	ASSETS: Fetcher;
	VAPID_PUBLIC_KEY: string;
	VAPID_SUBJECT: string;
	VAPID_PRIVATE_KEY_JWK: string;
};

export type Variables = {
	userId: string;
	userRole: string;
};

export type AppEnv = { Bindings: Env; Variables: Variables };
