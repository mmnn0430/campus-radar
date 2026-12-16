import { env } from 'cloudflare:workers';
// The deployment migration owns the schema; requests only query data.
export const database = () => env.DB;
