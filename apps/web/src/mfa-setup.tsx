/**
 * Componente de configuração MFA TOTP. SP-02.09.
 * Fluxo: Setup → QR code → Confirmar código → Activado.
 * Desactivação por palavra-passe ou código TOTP.
 */
import React,{useEffect,useState} from 'react';
import {ShieldCheck,ShieldOff,QrCode,KeyRound} from 'lucide-react';
import {api} from './api.js';

type MfaStatus={totp_enabled:boolean;totp_enabled_at:string|null};
type SetupData={secret:string;uri:string;instructions:string};

export function MfaPanel({save,busy}:{save:(url:string,body:unknown,method?:string)=>Promise<boolean>;busy:boolean}){
  const [status,setStatus]=useState<MfaStatus|null>(null);
  const [setup,setSetup]=useState<SetupData|null>(null);
  const [step,setStep]=useState<'idle'|'setup'|'confirm'|'deactivate'>('idle');
  const [code,setCode]=useState('');
  const [deactivateMethod,setDeactivateMethod]=useState<'totp'|'password'>('password');
  const [deactivateValue,setDeactivateValue]=useState('');
  const [error,setError]=useState('');
  const [message,setMessage]=useState('');
  const [localBusy,setLocalBusy]=useState(false);

  const loadStatus=async()=>{
    try{setStatus(await api<MfaStatus>('/api/mfa/status'));}
    catch(e){setError((e as Error).message);}
  };
  useEffect(()=>{void loadStatus();},[]);

  const handleSetup=async()=>{
    setLocalBusy(true);setError('');
    try{
      const data=await api<SetupData>('/api/mfa/setup',{},'POST');
      setSetup(data);setStep('confirm');setCode('');
    }catch(e){setError((e as Error).message);}
    finally{setLocalBusy(false);}
  };

  const handleActivate=async(e:React.FormEvent)=>{
    e.preventDefault();setLocalBusy(true);setError('');
    try{
      const result=await api<{message:string}>('/api/mfa/activate',{token:code},'POST');
      setMessage(result.message);setStep('idle');setSetup(null);setCode('');
      await loadStatus();
    }catch(e){setError((e as Error).message);}
    finally{setLocalBusy(false);}
  };

  const handleDeactivate=async(e:React.FormEvent)=>{
    e.preventDefault();setLocalBusy(true);setError('');
    const body=deactivateMethod==='totp'?{token:deactivateValue}:{password:deactivateValue};
    try{
      const result=await api<{message:string}>('/api/mfa',body,'DELETE');
      setMessage(result.message);setStep('idle');setDeactivateValue('');
      await loadStatus();
    }catch(e){setError((e as Error).message);}
    finally{setLocalBusy(false);}
  };

  if(!status)return <p role="status" className="muted">A carregar configuração MFA…</p>;

  return (
    <section className="panel">
      <div className="section-heading">
        <h2>Autenticação de dois fatores (MFA)</h2>
        {status.totp_enabled
          ?<span className="status active"><span/>Activado</span>
          :<span className="status"><span/>Não activado</span>}
      </div>

      {error&&<div className="inline-error" role="alert">{error}</div>}
      {message&&<div className="toast success" role="status">{message}</div>}

      {status.totp_enabled&&step==='idle'&&(
        <div className="stack">
          <p className="muted">O MFA está activado nesta conta. Será pedido um código de verificação em cada início de sessão.</p>
          {status.totp_enabled_at&&<p className="muted">Activado em: {new Date(status.totp_enabled_at).toLocaleString('pt-PT')}</p>}
          <button className="button secondary" disabled={localBusy||busy}
            onClick={()=>{setStep('deactivate');setError('');setMessage('');setDeactivateValue('');}}>
            <ShieldOff size={16}/> Desactivar MFA
          </button>
        </div>
      )}

      {!status.totp_enabled&&step==='idle'&&(
        <div className="stack">
          <p className="muted">Adicione uma camada extra de segurança. Após activar, precisará de um código gerado pela sua aplicação de autenticação em cada início de sessão.</p>
          <p className="muted">Compatível com: Google Authenticator, Aegis, Authy e qualquer app TOTP.</p>
          <button className="button primary" disabled={localBusy||busy} onClick={()=>void handleSetup()}>
            <ShieldCheck size={16}/> Activar MFA
          </button>
        </div>
      )}

      {step==='confirm'&&setup&&(
        <div className="stack">
          <div className="mfa-instructions">
            <QrCode size={20}/>
            <p>{setup.instructions}</p>
          </div>
          <div className="mfa-secret-box">
            <span className="eyebrow">Código manual (se não conseguir ler o QR)</span>
            <code className="mfa-secret">{setup.secret}</code>
          </div>
          <div className="mfa-qr-hint">
            <p className="muted">URI para aplicação de autenticação:</p>
            <code className="mfa-uri">{setup.uri}</code>
          </div>
          <form className="stack" onSubmit={handleActivate}>
            <label>Código de verificação (6 dígitos)
              <input
                type="text" inputMode="numeric" pattern="\d{6}" maxLength={6}
                value={code} onChange={e=>setCode(e.target.value.replace(/\D/g,''))}
                placeholder="000000" autoFocus required
              />
              <span className="hint">Introduza o código gerado pela app após adicionar a conta.</span>
            </label>
            <div className="form-actions">
              <button type="button" className="button secondary" disabled={localBusy}
                onClick={()=>{setStep('idle');setSetup(null);setCode('');setError('');}}>
                Cancelar
              </button>
              <button className="button primary" disabled={localBusy||code.length!==6}>
                <KeyRound size={16}/> Confirmar e activar
              </button>
            </div>
          </form>
        </div>
      )}

      {step==='deactivate'&&(
        <form className="stack" onSubmit={handleDeactivate}>
          <p className="muted">Para desactivar o MFA, confirme a sua identidade.</p>
          <label>Método de confirmação
            <select value={deactivateMethod} onChange={e=>setDeactivateMethod(e.target.value as 'totp'|'password')}>
              <option value="password">Palavra-passe</option>
              <option value="totp">Código TOTP</option>
            </select>
          </label>
          <label>{deactivateMethod==='password'?'Palavra-passe atual':'Código TOTP (6 dígitos)'}
            <input
              type={deactivateMethod==='password'?'password':'text'}
              inputMode={deactivateMethod==='totp'?'numeric':undefined}
              pattern={deactivateMethod==='totp'?'\\d{6}':undefined}
              maxLength={deactivateMethod==='totp'?6:200}
              value={deactivateValue} onChange={e=>setDeactivateValue(e.target.value)}
              required autoFocus
            />
          </label>
          <div className="form-actions">
            <button type="button" className="button secondary" disabled={localBusy}
              onClick={()=>{setStep('idle');setDeactivateValue('');setError('');}}>
              Cancelar
            </button>
            <button className="button destructive" disabled={localBusy||!deactivateValue}>
              <ShieldOff size={16}/> Desactivar MFA
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
