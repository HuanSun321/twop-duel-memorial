// Public Supabase client config for Realtime Broadcast/Presence only.
// Uses the publishable key (never any secret/service_role key).
export const SUPABASE_URL = 'https://xpnvnnlwdqhhfwxftfes.supabase.co';
export const SUPABASE_KEY = 'sb_publishable_-M6_QdOtoimlGOfR4ZtyHw_Uabv-odx';
// Default direct WebSocket relay URL (empty = use Supabase Realtime ap-southeast-1,
// directly reachable in Mainland China without a proxy).
export const DEFAULT_RELAY_URL = '';
// Optional high-speed Cloudflare Workers + Durable Objects relay (HK edge; requires overseas/proxy access).
export const CF_RELAY_URL = 'https://twop-duel-relay.twopduel-hk.workers.dev';
export const SHARE_BASE_URL = 'https://huansun321.github.io/twop-duel-memorial/';
