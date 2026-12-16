import { isAdmin, json, viewer } from '@/lib/auth';
import { mailConfigured } from '@/lib/alerts';
import { siteEnv } from '@/lib/env';
export async function GET(request: Request) {
  const v = viewer(request);
  const env = siteEnv();
  return json({
    signedIn: !!v,
    email: v?.email || null,
    admin: isAdmin(v, env),
    adminConfigured: !!(env.ADMIN_EMAILS || env.ADMIN_USER_IDS),
    mailConfigured: mailConfigured(env),
    cronConfigured: !!env.CRON_SECRET,
  });
}
