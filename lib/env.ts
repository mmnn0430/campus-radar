import { env } from 'cloudflare:workers';
// Site environment variables and secrets (Sites → Settings). All optional.
export type SiteEnv = {
  ADMIN_EMAILS?: string;
  ADMIN_USER_IDS?: string;
  RESEND_API_KEY?: string;
  ALERT_FROM_EMAIL?: string;
  CRON_SECRET?: string;
};
export const siteEnv = () => env as unknown as SiteEnv;
