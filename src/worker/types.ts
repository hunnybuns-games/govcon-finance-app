export type Env = {
	DB: D1Database;
	ASSETS: Fetcher;
};

export type Variables = {
	userId: string;
	userRole: string;
};

export type AppEnv = { Bindings: Env; Variables: Variables };
