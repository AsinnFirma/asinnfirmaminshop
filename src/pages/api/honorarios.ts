import { env } from 'cloudflare:workers';
import type { APIRoute } from 'astro';
import { processor } from '../../honorarios';
export const prerender=false;
const headers={'cache-control':'private, no-store'};
export const GET:APIRoute=async()=>{
 try{return Response.json({available:!!(await processor())},{headers})}
 catch{return Response.json({available:false},{headers})}
};
export const POST:APIRoute=async({request,url})=>{
 const reply=(message:string,status=200)=>Response.json({message},{status,headers});
 if(request.headers.get('Origin')!==url.origin||Number(request.headers.get('content-length')||Infinity)>200)return reply('Solicitud inválida.',403);
 const ref=(new URLSearchParams(await request.text()).get('ref')||'').trim().toLowerCase();
 const invalid='Referencia no encontrada. Revise el código o solicítelo al despacho.';
 if(!/^[a-f0-9]{24}$/.test(ref))return reply(invalid,404);
 try{
 const limit=(env as unknown as {CHECKOUT_RATE_LIMITER:{limit:(k:{key:string})=>Promise<{success:boolean}>}}).CHECKOUT_RATE_LIMITER;
 if(!(await limit.limit({key:'fees:'+request.headers.get('cf-connecting-ip')})).success)return reply('Intente de nuevo en un minuto.',429);
 const row=await env.DB.prepare('SELECT session_id FROM asinn_honorarios WHERE ref=?').bind(ref).first<{session_id:string}>();
 if(!row)return reply(invalid,404);
 const stripe=await processor();if(!stripe)throw Error();
 const s=await stripe.checkout.sessions.retrieve(row.session_id);
 if(!s.livemode||s.client_reference_id!==ref||s.currency!=='mxn'||!s.amount_total)throw Error();
 if(s.status==='expired')return reply('La referencia venció. Solicite otra al despacho.');
 if(s.status==='complete')return reply(s.payment_status==='paid'?'Stripe confirmó el pago inicial de esta referencia.':'Pago en proceso. No repita la operación.');
 if(s.status!=='open'||!s.url||new URL(s.url).origin!=='https://checkout.stripe.com')throw Error();
 return Response.json({message:'Revise su importe',amount:'$'+(s.amount_total/100).toLocaleString('es-MX'),url:s.url,monthly:s.mode==='subscription'},{headers});
 }catch{return reply('No se pudo verificar el pago. Contacte al despacho antes de volver a pagar.',503)}
};
