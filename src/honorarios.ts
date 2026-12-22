import { env } from 'cloudflare:workers';
import Stripe from 'stripe';
import { getSecret } from './features/secrets/store';
export const origin='https://asinnfirmaminshop.asinnfirma.workers.dev';
export async function processor(){
 const key=await getSecret(env.DB,'stripe_secret_key');
 if(!key)throw Error('configuration');
 if(/^(sk|rk)_test_/.test(key))throw Error('test');
 if(!/^(sk|rk)_live_/.test(key))throw Error('configuration');
 const stripe=new Stripe(key,{httpClient:Stripe.createFetchHttpClient(),timeout:8000,maxNetworkRetries:1});
 const account=await stripe.accounts.retrieve();
 if(!account.charges_enabled||account.id!==(await env.DB.prepare('SELECT cuenta FROM asinn_portal_config WHERE id=1').first<string>('cuenta')))throw Error('account');
 return stripe;
}

export function hostedLink(raw:string){
 try {
  const u=new URL(raw);
  if(u.origin!=='https://buy.stripe.com'||u.username||u.password||u.pathname.startsWith('/test_')||!/^\/[A-Za-z0-9]{10,120}$/.test(u.pathname))return null;
  return u.origin+u.pathname;
 }catch{return null}
}
