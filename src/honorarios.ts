import { env } from 'cloudflare:workers';
import Stripe from 'stripe';
import { getSecret } from './features/secrets/store';
export const origin='https://asinnfirmaminshop.asinnfirma.workers.dev';
export async function processor(){
 const key=await getSecret(env.DB,'stripe_secret_key');
 if(!key || !/^(sk|rk)_live_/.test(key))return null;
 const stripe=new Stripe(key,{httpClient:Stripe.createFetchHttpClient(),timeout:8000,maxNetworkRetries:1});
 const account=await stripe.accounts.retrieve();
 if(!account.charges_enabled||account.id!==(await env.DB.prepare('SELECT cuenta FROM asinn_portal_config WHERE id=1').first<string>('cuenta')))return null;
 return stripe;
}
