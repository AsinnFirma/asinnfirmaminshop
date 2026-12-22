import { env } from 'cloudflare:workers';
import { EmailMessage } from 'cloudflare:email';
import type { APIRoute } from 'astro';
export const prerender = false;
export const POST: APIRoute = async ({request,url})=>{
  const reply=(message:string,status=200)=>Response.json({message},{status,headers:{'Cache-Control':'no-store'}});
  if(request.headers.get('Origin')!==url.origin || !request.headers.get('content-type')?.startsWith('application/x-www-form-urlencoded'))return reply('Solicitud inválida.',403);
  const size=Number(request.headers.get('content-length'));
  if(!size||size>20000)return reply('Revise el tamaño del mensaje.',400);
  try{
    const form=new URLSearchParams(await request.text());
    const read=(key:string)=>(form.get(key)||'').trim();
    const name=read('nombre'),contact=read('medio'),msg=read('mensaje');
    if(read('website')||!name||!msg||msg.length>1400||name.length>90||contact.length>150||!(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact)||(/^\+?[0-9 ().-]+$/.test(contact)&&/^\d{10,15}$/.test(contact.replace(/\D/g,'')))))return reply('Escriba su nombre, teléfono de 10 dígitos o correo válido, y un mensaje.',400);
    const {PORTAL_MAIL,PORTAL_LIMIT}=env as unknown as {PORTAL_MAIL:{send:(m:EmailMessage)=>Promise<unknown>},PORTAL_LIMIT:{limit:(k:{key:string})=>Promise<{success:boolean}>}};
    if(!(await PORTAL_LIMIT.limit({key:request.headers.get('cf-connecting-ip')||'unknown'})).success)return reply('Espere un minuto antes de volver a intentarlo.',429);
    const from='info@asinnfirma.com',to=await env.DB.prepare('SELECT destino FROM asinn_portal_config WHERE id=1').first<string>('destino');
    if(!to||/[\r\n]/.test(to))throw Error();
    const content='Nombre: '+name+'\nContacto: '+contact+'\n\n'+msg;
    const body=btoa(Array.from(new TextEncoder().encode(content),b=>String.fromCharCode(b)).join('')).match(/.{1,76}/g)!.join('\r\n');
    const raw=['From: ASINN <'+from+'>','To: '+to,'Subject: ASINN | Consulta desde el portal','Date: '+new Date().toUTCString(),'Message-ID: <'+crypto.randomUUID()+'@asinnfirma.com>','MIME-Version: 1.0','Content-Type: text/plain; charset=utf-8','Content-Transfer-Encoding: base64','',body,''].join('\r\n');
    await PORTAL_MAIL.send(new EmailMessage(from,to,raw));
    return reply('Consulta enviada. Gracias por contactar a ASINN FIRMA JURÍDICA.');
  }catch{console.error('Portal contact delivery failed');return reply('No pudimos confirmar el envío. Escriba a info@asinnfirma.com o use WhatsApp.',503)}
};
