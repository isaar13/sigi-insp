/**
 * TOTP (RFC 6238) implementado com node:crypto. Sem dependências externas.
 * Compatível com Google Authenticator, Aegis, Authy, etc.
 */
import {createHmac,randomBytes} from 'node:crypto';

const STEP=30;      // janela de 30 segundos
const DIGITS=6;     // 6 dígitos
const WINDOW=1;     // aceitar ±1 janela (~30 s de tolerância)

/** Decodifica base32 sem padding para Buffer. */
function base32Decode(input:string):Buffer{
  const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const s=input.toUpperCase().replace(/=+$/,'');
  let bits=0,value=0;
  const output:number[]=[];
  for(const char of s){
    const idx=alphabet.indexOf(char);
    if(idx===-1)throw new Error('Caracter base32 inválido.');
    value=(value<<5)|idx;
    bits+=5;
    if(bits>=8){output.push((value>>>(bits-8))&0xff);bits-=8;}
  }
  return Buffer.from(output);
}

/** Codifica Buffer em base32 sem padding. */
export function base32Encode(buf:Buffer):string{
  const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits=0,value=0,out='';
  for(const byte of buf){
    value=(value<<8)|byte;
    bits+=8;
    while(bits>=5){out+=alphabet[(value>>>(bits-5))&31];bits-=5;}
  }
  if(bits>0)out+=alphabet[(value<<(5-bits))&31];
  return out;
}

/** Gera um secret TOTP aleatório (20 bytes = 160 bits, codificado em base32). */
export function generateTotpSecret():string{
  return base32Encode(randomBytes(20));
}

/** Calcula o código TOTP para um dado secret e counter (timestamp / STEP). */
function hotp(secret:string,counter:number):string{
  const key=base32Decode(secret);
  const buf=Buffer.alloc(8);
  // counter como big-endian 64-bit (apenas 32 bits inferiores usados em prática)
  buf.writeUInt32BE(Math.floor(counter/0x100000000),0);
  buf.writeUInt32BE(counter>>>0,4);
  const mac=createHmac('sha1',key).update(buf).digest();
  const offset=mac[mac.length-1]&0x0f;
  const code=((mac[offset]&0x7f)<<24)|((mac[offset+1]&0xff)<<16)|((mac[offset+2]&0xff)<<8)|(mac[offset+3]&0xff);
  return String(code%Math.pow(10,DIGITS)).padStart(DIGITS,'0');
}

/** Verifica um código TOTP, tolerando ±WINDOW janelas. */
export function verifyTotp(secret:string,token:string):boolean{
  if(!/^\d{6}$/.test(token))return false;
  const counter=Math.floor(Date.now()/1000/STEP);
  for(let delta=-WINDOW;delta<=WINDOW;delta++){
    if(hotp(secret,counter+delta)===token)return true;
  }
  return false;
}

/** Gera o URI otpauth:// para QR code (compatível com Google Authenticator). */
export function totpUri(secret:string,account:string,issuer='INSP'):string{
  const params=new URLSearchParams({secret,issuer,algorithm:'SHA1',digits:String(DIGITS),period:String(STEP)});
  return `otpauth://totp/${encodeURIComponent(issuer)}:${encodeURIComponent(account)}?${params}`;
}
