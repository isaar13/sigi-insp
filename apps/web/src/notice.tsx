import React from 'react';
import {
  AlertTriangle, ArrowLeft, CheckCircle2, Info, Lock,
  RefreshCw, ShieldAlert, XCircle,
} from 'lucide-react';
import {Dialog} from './ui.js';

export type NoticeTone = 'info' | 'success' | 'warning' | 'alert' | 'error' | 'neutral' | 'restricted';

const toneIcons: Record<NoticeTone, React.ReactNode> = {
  info: <Info size={20} strokeWidth={1.8}/>,
  success: <CheckCircle2 size={20} strokeWidth={1.8}/>,
  warning: <AlertTriangle size={20} strokeWidth={1.8}/>,
  alert: <AlertTriangle size={20} strokeWidth={1.8}/>,
  error: <XCircle size={20} strokeWidth={1.8}/>,
  neutral: <Info size={20} strokeWidth={1.8}/>,
  restricted: <Lock size={22} strokeWidth={1.8}/>,
};

export function NoticeCard({
  tone = 'info',
  title,
  description,
  responsible,
  guidance,
  icon,
  actions,
}: {
  tone?: NoticeTone;
  title: string;
  description: string;
  responsible?: string;
  guidance?: string;
  icon?: React.ReactNode;
  actions?: React.ReactNode;
}) {
  return (
    <section className={`sigi-notice-card is-${tone}`} role={tone === 'error' ? 'alert' : 'status'}>
      <div className="sigi-notice-icon" aria-hidden="true">{icon ?? toneIcons[tone]}</div>
      <div className="sigi-notice-body">
        <h3>{title}</h3>
        <p className="sigi-notice-desc">{description}</p>
        {responsible && (
          <p className="sigi-notice-meta">
            <strong>Responsável pela autorização:</strong> {responsible}
          </p>
        )}
        {guidance && <p className="sigi-notice-guidance">{guidance}</p>}
        {actions && <div className="sigi-notice-actions">{actions}</div>}
      </div>
    </section>
  );
}

export function RestrictedAccess({
  title = 'Acesso restrito',
  description = 'Não tem permissão para aceder a esta área.',
  responsible = 'Administrador do sistema ou direção da unidade responsável',
  guidance = 'Caso necessite deste acesso para o exercício das suas funções, contacte o responsável indicado para regularizar a sua atribuição de perfil.',
  onBack,
}: {
  title?: string;
  description?: string;
  responsible?: string;
  guidance?: string;
  onBack?: () => void;
}) {
  const handleBack = () => {
    if (onBack) { onBack(); return; }
    if (window.history.length > 1) window.history.back();
    else window.location.assign('/');
  };
  return (
    <NoticeCard
      tone="restricted"
      icon={<ShieldAlert size={24} strokeWidth={1.8}/>}
      title={title}
      description={description}
      responsible={responsible}
      guidance={guidance}
      actions={
        <button type="button" className="button primary" onClick={handleBack}>
          <ArrowLeft size={16}/> Voltar
        </button>
      }
    />
  );
}

export function InlineAlert({
  tone = 'info',
  title,
  message,
  onRetry,
}: {
  tone?: Exclude<NoticeTone, 'restricted'>;
  title?: string;
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div className={`sigi-inline-alert is-${tone}`} role={tone === 'error' ? 'alert' : 'status'}>
      <span className="sigi-inline-alert-icon" aria-hidden="true">{toneIcons[tone]}</span>
      <div className="sigi-inline-alert-copy">
        {title && <strong>{title}</strong>}
        <span>{message}</span>
      </div>
      {onRetry && (
        <button type="button" className="button secondary" style={{minHeight: '32px', padding: '4px 10px', fontSize: '12px'}} onClick={onRetry}>
          <RefreshCw size={13}/> Tentar novamente
        </button>
      )}
    </div>
  );
}

export function ConfirmDialog({
  title,
  description,
  consequence,
  confirmLabel = 'Confirmar',
  cancelLabel = 'Cancelar',
  danger = false,
  busy = false,
  onConfirm,
  onCancel,
}: {
  title: string;
  description: string;
  consequence?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <Dialog title={title} module="Confirmação" busy={busy} onClose={onCancel}>
      <div className="stack">
        <p style={{fontSize: '14px', color: '#1E3A50', lineHeight: 1.55}}>{description}</p>
        {consequence && <InlineAlert tone={danger ? 'error' : 'warning'} message={consequence}/>}
        <div className="hr-dossier-footer">
          <button type="button" className="button secondary" disabled={busy} onClick={onCancel}>{cancelLabel}</button>
          <button type="button" className={`button ${danger ? 'destructive' : 'primary'}`} disabled={busy} onClick={onConfirm}>{confirmLabel}</button>
        </div>
      </div>
    </Dialog>
  );
}
