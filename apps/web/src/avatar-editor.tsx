import React, {useEffect, useRef, useState} from 'react';
import {Camera, Trash2, Upload, ZoomIn} from 'lucide-react';
import {ConfirmDialog, InlineAlert} from './notice.js';

const MAX_BYTES = 2 * 1024 * 1024;
const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const OUTPUT_SIZE = 256;
const PREVIEW_SIZE = 200;

export function avatarUrl(user: {id: number; avatar_updated_at?: string | null}): string | null {
  if (!user.avatar_updated_at) return null;
  return `/api/users/${user.id}/avatar?v=${encodeURIComponent(String(user.avatar_updated_at))}`;
}

export function UserAvatar({
  user,
  size = 28,
  className = '',
}: {
  user: {id: number; name: string; avatar_updated_at?: string | null};
  size?: number;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  const src = avatarUrl(user);

  useEffect(() => { setFailed(false); }, [src]);

  const initial = (user.name?.trim()[0] || '?').toUpperCase();
  return (
    <span
      className={`avatar ${className}`.trim()}
      style={{width: size, height: size, fontSize: Math.max(11, Math.round(size * 0.42))}}
      aria-hidden="true"
    >
      {src && !failed
        ? <img src={src} alt={user.name} onError={() => setFailed(true)}/>
        : initial}
    </span>
  );
}

export function AvatarEditor({
  user,
  csrf,
  onUpdated,
}: {
  user: {id: number; name: string; avatar_updated_at?: string | null};
  csrf: string;
  onUpdated: () => Promise<void> | void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [imgEl, setImgEl] = useState<HTMLImageElement | null>(null);
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({x: 0, y: 0});
  const dragRef = useRef<{x: number; y: number; ox: number; oy: number} | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);

  const drawCanvas = (canvas: HTMLCanvasElement, img: HTMLImageElement, scaleZoom: number, off: {x: number; y: number}, dim: number) => {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, dim, dim);
    ctx.fillStyle = '#EEF2F6';
    ctx.fillRect(0, 0, dim, dim);
    const baseScale = Math.max(dim / img.naturalWidth, dim / img.naturalHeight);
    const scale = baseScale * scaleZoom;
    const drawW = img.naturalWidth * scale;
    const drawH = img.naturalHeight * scale;
    const ratio = dim / PREVIEW_SIZE;
    const maxShiftX = Math.max(0, (drawW - dim) / 2);
    const maxShiftY = Math.max(0, (drawH - dim) / 2);
    const clampedX = Math.max(-maxShiftX, Math.min(maxShiftX, off.x * ratio));
    const clampedY = Math.max(-maxShiftY, Math.min(maxShiftY, off.y * ratio));
    const dx = (dim - drawW) / 2 + clampedX;
    const dy = (dim - drawH) / 2 + clampedY;
    ctx.drawImage(img, dx, dy, drawW, drawH);
  };

  useEffect(() => {
    if (!imgEl || !canvasRef.current) return;
    drawCanvas(canvasRef.current, imgEl, zoom, offset, PREVIEW_SIZE);
  }, [imgEl, zoom, offset]);

  const onSelectFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    setError(null);
    setSuccess(null);
    const file = e.target.files?.[0];
    if (!file) return;
    if (!ALLOWED_TYPES.includes(file.type)) {
      setError('Formato inválido. Selecione uma imagem JPG, JPEG, PNG ou WebP.');
      e.target.value = '';
      return;
    }
    if (file.size > MAX_BYTES) {
      setError('A imagem selecionada excede o limite de 2 MB.');
      e.target.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        setImgEl(img);
        setZoom(1);
        setOffset({x: 0, y: 0});
      };
      img.onerror = () => setError('Não foi possível ler a imagem selecionada.');
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleSave = async () => {
    if (!imgEl) return;
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      const out = document.createElement('canvas');
      out.width = OUTPUT_SIZE;
      out.height = OUTPUT_SIZE;
      drawCanvas(out, imgEl, zoom, offset, OUTPUT_SIZE);
      const blob = await new Promise<Blob>((resolve, reject) => {
        out.toBlob(b => {
          if (b) { resolve(b); return; }
          out.toBlob(b2 => (b2 ? resolve(b2) : reject(new Error('Falha ao otimizar a imagem.'))), 'image/png', 0.92);
        }, 'image/webp', 0.88);
      });
      const fd = new FormData();
      const ext = blob.type === 'image/png' ? 'png' : 'webp';
      fd.append('file', blob, `avatar.${ext}`);
      const res = await fetch('/api/account/avatar', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {'x-csrf-token': csrf},
        body: fd,
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || body.message || 'Não foi possível guardar a fotografia.');
      setImgEl(null);
      if (fileRef.current) fileRef.current.value = '';
      setSuccess('Fotografia de perfil atualizada com sucesso.');
      await onUpdated();
    } catch (err) {
      setError((err as Error).message || 'Não foi possível guardar a fotografia.');
    } finally {
      setBusy(false);
    }
  };

  const handleRemove = async () => {
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await fetch('/api/account/avatar', {
        method: 'DELETE',
        credentials: 'same-origin',
        headers: {'x-csrf-token': csrf},
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || body.message || 'Não foi possível remover a fotografia.');
      setConfirmRemove(false);
      setSuccess('Fotografia removida. O avatar padrão foi reposto.');
      await onUpdated();
    } catch (err) {
      setError((err as Error).message || 'Não foi possível remover a fotografia.');
    } finally {
      setBusy(false);
    }
  };

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {x: e.clientX, y: e.clientY, ox: offset.x, oy: offset.y};
  };
  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dragRef.current) return;
    setOffset({
      x: dragRef.current.ox + (e.clientX - dragRef.current.x),
      y: dragRef.current.oy + (e.clientY - dragRef.current.y),
    });
  };
  const onPointerUp = () => { dragRef.current = null; };

  return (
    <section className="panel avatar-editor-panel">
      <h2>Fotografia de perfil</h2>
      <p className="muted" style={{marginTop: -4, marginBottom: 14, fontSize: 13}}>
        Formatos aceites: JPG, JPEG, PNG ou WebP (até 2 MB). A imagem é otimizada automaticamente para toda a plataforma.
      </p>

      {error && <div style={{marginBottom: 12}}><InlineAlert tone="error" message={error}/></div>}
      {success && <div style={{marginBottom: 12}}><InlineAlert tone="success" message={success}/></div>}

      <input
        ref={fileRef}
        type="file"
        accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
        hidden
        onChange={onSelectFile}
      />

      {!imgEl ? (
        <div className="avatar-editor-row">
          <UserAvatar user={user} size={84} className="avatar-large"/>
          <div className="avatar-editor-actions">
            <button
              type="button"
              className="button primary"
              disabled={busy}
              onClick={() => fileRef.current?.click()}
            >
              <Camera size={16}/> {user.avatar_updated_at ? 'Alterar fotografia' : 'Carregar fotografia'}
            </button>
            {user.avatar_updated_at && (
              <button
                type="button"
                className="button secondary"
                disabled={busy}
                onClick={() => setConfirmRemove(true)}
              >
                <Trash2 size={16}/> Remover fotografia
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="avatar-cropper-box">
          <div className="avatar-cropper-stage">
            <canvas
              ref={canvasRef}
              width={PREVIEW_SIZE}
              height={PREVIEW_SIZE}
              className="avatar-cropper-canvas"
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerUp}
              aria-label="Pré-visualização e recorte da fotografia"
            />
            <span className="avatar-cropper-hint">Arraste para reposicionar</span>
          </div>
          <label className="avatar-cropper-zoom">
            <span><ZoomIn size={14}/> Zoom ({Math.round(zoom * 100)}%)</span>
            <input
              type="range"
              min={1}
              max={3}
              step={0.05}
              value={zoom}
              onChange={e => setZoom(Number(e.target.value))}
            />
          </label>
          <div className="avatar-editor-actions">
            <button type="button" className="button primary" disabled={busy} onClick={handleSave}>
              <Upload size={16}/> {busy ? 'A guardar...' : 'Guardar fotografia'}
            </button>
            <button
              type="button"
              className="button secondary"
              disabled={busy}
              onClick={() => {
                setImgEl(null);
                if (fileRef.current) fileRef.current.value = '';
              }}
            >
              Cancelar
            </button>
          </div>
        </div>
      )}

      {confirmRemove && (
        <ConfirmDialog
          title="Remover fotografia de perfil"
          description="Tem a certeza de que pretende remover a sua fotografia de perfil?"
          consequence="O avatar padrão com a inicial do seu nome será reposto em toda a plataforma."
          confirmLabel="Remover fotografia"
          danger
          busy={busy}
          onConfirm={handleRemove}
          onCancel={() => setConfirmRemove(false)}
        />
      )}
    </section>
  );
}
