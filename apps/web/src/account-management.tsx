import React,{useRef,useState} from 'react';
import {Check,Copy,KeyRound,LogOut,RefreshCw} from 'lucide-react';
import type {CurrentUser} from '../../../packages/shared/index.js';
import {field} from './api.js';
import {Logo} from './ui.js';
import {PasswordInput} from './password-input.js';
import type {Save} from './forms.js';

export function TemporaryPasswordInput(){
  const [value,setValue]=useState(''),[visible,setVisible]=useState(false),[copied,setCopied]=useState(false),[manualCopy,setManualCopy]=useState(false);
  const input=useRef<HTMLInputElement>(null);
  function generate(){const bytes=crypto.getRandomValues(new Uint8Array(10));setValue('INSP-'+Array.from(bytes,byte=>byte.toString(16).padStart(2,'0')).join(''));setVisible(true);setCopied(false);setManualCopy(false);}
  return <div className="full temporary-password"><label>Palavra-passe temporária<PasswordInput label="Palavra-passe temporária" ref={input} name="password" visible={visible} onVisibilityChange={setVisible} value={value} onChange={event=>{setValue(event.target.value);setCopied(false);setManualCopy(false);}} minLength={12} maxLength={200} autoComplete="new-password" required/><small>Pelo menos 12 caracteres. O utilizador terá de escolher uma nova palavra-passe no primeiro acesso.</small></label><div className="password-tools"><button type="button" className="text-button" onClick={generate}><RefreshCw size={16}/> Gerar palavra-passe</button>{value&&<button type="button" className="text-button" onClick={async()=>{try{await navigator.clipboard.writeText(value);setCopied(true);}catch{setVisible(true);setManualCopy(true);requestAnimationFrame(()=>{input.current?.focus();input.current?.select();});}}}>{copied?<Check size={16}/>:<Copy size={16}/>} {copied?'Copiada':'Copiar'}</button>}</div>{manualCopy&&<p className="hint" role="status">A palavra-passe está selecionada. Copie-a com Ctrl+C ou com a opção de copiar do telemóvel.</p>}<p className="hint">Guarde-a e entregue-a ao utilizador. A palavra-passe não poderá ser consultada posteriormente.</p></div>;
}

export function TemporaryPasswordForm({user,save,busy}:{user:CurrentUser;save:Save;busy:boolean}){
  return <form className="stack" onSubmit={async event=>{event.preventDefault();await save(`/api/users/${user.id}/temporary-password`,{password:field(event.currentTarget,'password')});}}><p className="muted">Definir acesso temporário para <strong>{user.name}</strong> ({user.email}). As sessões atuais desta conta serão terminadas.</p><TemporaryPasswordInput/><button className="button primary" disabled={busy}><KeyRound size={17}/> Guardar palavra-passe temporária</button></form>;
}

export function ChangePasswordForm({save,busy,requiredChange=false}:{save:Save;busy:boolean;requiredChange?:boolean}){
  const [error,setError]=useState('');
  return <form className="stack" onSubmit={async event=>{
    event.preventDefault();const form=event.currentTarget;setError('');
    if(field(form,'password')!==field(form,'confirmation')){setError('As novas palavras-passe não coincidem.');return;}
    if(await save('/api/auth/password',{current:field(form,'current'),password:field(form,'password')}))form.reset();
  }}>{error&&<p className="inline-error" role="alert">{error}</p>}<label>{requiredChange?'Palavra-passe temporária':'Palavra-passe atual'}<PasswordInput label={requiredChange?'Palavra-passe temporária':'Palavra-passe atual'} name="current" autoComplete="current-password" required maxLength={200}/></label><label>Nova palavra-passe<PasswordInput label="Nova palavra-passe" name="password" minLength={12} maxLength={200} autoComplete="new-password" required/><small>Pelo menos 12 caracteres.{requiredChange?' Escolha uma diferente da temporária.':''}</small></label><label>Confirmar nova palavra-passe<PasswordInput label="Confirmar nova palavra-passe" name="confirmation" minLength={12} maxLength={200} autoComplete="new-password" required/></label><button className="button primary" disabled={busy}>{requiredChange?'Guardar e entrar':'Guardar palavra-passe'}</button></form>;
}

export function FirstAccessScreen({user,save,busy}:{user:CurrentUser;save:Save;busy:boolean}){
  return <main className="first-access"><section className="first-access-card panel"><Logo/><div className="eyebrow">PRIMEIRO ACESSO</div><h1>Escolha a sua palavra-passe</h1><p className="muted">Olá, {user.name.split(' ')[0]}. A sua palavra-passe é temporária. Defina uma nova para entrar na plataforma.</p><ChangePasswordForm save={save} busy={busy} requiredChange/><button className="text-button first-access-logout" disabled={busy} onClick={()=>void save('/api/auth/logout',{})}><LogOut size={17}/> Terminar sessão</button></section></main>;
}
