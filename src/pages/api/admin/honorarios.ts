import { env } from 'cloudflare:workers';
import type { APIRoute } from 'astro';
import { processor,origin } from '../../../honorarios';
export const prerender=false;
export const POST:APIRoute=async({request,url})=>{
 const fail=(message:string,status=400)=>new Response(message,{status,headers:{'content-type':'text/plain;charset=utf-8','cache-control':'no-store'}});
 if(request.headers.get('Origin')!==origin||url.origin!==origin||Number(request.headers.get('content-length')||Infinity)>400)return fail('Origen inválido',403);
 const data=new URLSearchParams(await request.text()),raw=data.get('amount')||'',mode=data.get('mode'),ref=data.get('ref')||'';
 if(!/^\d{2,6}$/.test(raw)||!['payment','subscription'].includes(mode||'')||!/^[a-f0-9]{24}$/.test(ref))return fail('Revise el importe y la modalidad.');
 const monthly=mode==='subscription',cents=Number(raw)*100;
 if(cents<1000||cents>99999999)return fail('Revise el importe.');
 try{
 const stripe=await processor();
 if(!stripe)return fail('Configure la clave activa de Stripe de ASINN en el administrador.',503);
 const meta={asinn_ref:ref};
 const s=await stripe.checkout.sessions.create({
  mode:monthly?'subscription':'payment',payment_method_types:['card'],client_reference_id:ref,metadata:meta,locale:'es-419',
  ...(monthly?{subscription_data:{metadata:meta}}:{payment_intent_data:{metadata:meta}}),
  line_items:[{price_data:{currency:'mxn',unit_amount:cents,product_data:{name:monthly?'ASINN | Iguala mensual':'ASINN | Honorarios profesionales'},...(monthly?{recurring:{interval:'month' as const}}:{})},quantity:1}],
  success_url:origin+'/#pago-'+ref,cancel_url:origin+'/#pago-'+ref
 },{idempotencyKey:'honorarios-'+ref});
 await env.DB.prepare('INSERT OR IGNORE INTO asinn_honorarios(ref,session_id) VALUES(?,?)').bind(ref,s.id).run();
 return fail('Referencia privada de '+(monthly?'iguala mensual':'pago único')+' por $'+raw+' MXN. Comparta este enlace solo con el cliente correspondiente.\n\n'+origin+'/#pago-'+ref+'\n\nCódigo: '+ref+'\nVence: '+new Date(s.expires_at*1000).toLocaleString('es-MX',{timeZone:'America/Mexico_City'})+' (centro de México).\nVerifique cobros y renovaciones en Stripe.',200);
 }catch{return fail('No se pudo emitir la referencia. Revise Stripe y la configuración del portal.',503)}
};
