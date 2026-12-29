import React, {useRef} from 'react';
import {Inbox} from 'lucide-react';

export function PageHeader({
  title,
  subtitle,
  badge,
  actions,
}: {
  title: string;
  subtitle?: string;
  badge?: React.ReactNode;
  actions?: React.ReactNode;
}) {
  return (
    <div className="pl-header">
      <div className="pl-header-main">
        <div className="pl-header-title-row">
          <h1 className="pl-title">{title}</h1>
          {badge}
        </div>
        {subtitle && <p className="pl-subtitle">{subtitle}</p>}
      </div>
      {actions && <div className="pl-header-actions">{actions}</div>}
    </div>
  );
}

export interface StatStripItem {
  key?: string;
  label: string;
  value: React.ReactNode;
  accent?: boolean;
  alert?: boolean;
  hint?: string;
  title?: string;
}

export function StatStrip({items, ariaLabel = 'Resumo de indicadores'}: {items: StatStripItem[]; ariaLabel?: string}) {
  return (
    <div className="pl-stat-strip" role="region" aria-label={ariaLabel}>
      {items.map((item, idx) => (
        <article
          key={item.key ?? `${item.label}-${idx}`}
          className={`pl-stat-card${item.accent ? ' is-accent' : ''}${item.alert ? ' is-alert' : ''}`}
          title={item.title}
        >
          <strong className="pl-stat-value">{item.value}</strong>
          <span className="pl-stat-label">{item.label}</span>
          {item.hint && <small className="pl-stat-hint">{item.hint}</small>}
        </article>
      ))}
    </div>
  );
}

export interface UnderlineTabItem<K extends string = string> {
  key: K;
  label: string;
  icon?: React.ReactNode;
  count?: number;
}

export function UnderlineTabs<K extends string>({
  items,
  activeKey,
  onChange,
  ariaLabel,
  className = '',
}: {
  items: UnderlineTabItem<K>[];
  activeKey: K;
  onChange: (key: K) => void;
  ariaLabel: string;
  className?: string;
}) {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
    const len = items.length;
    if (!len) return;
    let next = -1;
    if (e.key === 'ArrowRight') next = (index + 1) % len;
    else if (e.key === 'ArrowLeft') next = (index - 1 + len) % len;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = len - 1;
    if (next >= 0) {
      e.preventDefault();
      onChange(items[next].key);
      refs.current[next]?.focus();
    }
  };

  return (
    <div className={`pl-tabs-scroll ${className}`}>
      <div className="pl-tabs" role="tablist" aria-label={ariaLabel}>
        {items.map((item, idx) => {
          const active = item.key === activeKey;
          return (
            <button
              key={item.key}
              ref={el => {refs.current[idx] = el;}}
              type="button"
              role="tab"
              aria-selected={active}
              tabIndex={active ? 0 : -1}
              className={`pl-tab${active ? ' is-active' : ''}`}
              onClick={() => onChange(item.key)}
              onKeyDown={e => handleKeyDown(e, idx)}
            >
              {item.icon && <span className="pl-tab-icon" aria-hidden="true">{item.icon}</span>}
              <span className="pl-tab-label">{item.label}</span>
              {typeof item.count === 'number' && (
                <span className="pl-tab-count">{item.count}</span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function FilterBar({
  children,
  className = '',
  ariaLabel = 'Filtros',
}: {
  children: React.ReactNode;
  className?: string;
  ariaLabel?: string;
}) {
  return (
    <div className={`pl-filter-bar ${className}`} role="search" aria-label={ariaLabel}>
      {children}
    </div>
  );
}

export function EmptyState({
  title,
  text,
  icon,
  action,
}: {
  title: string;
  text: string;
  icon?: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <div className="pl-empty">
      <div className="pl-empty-icon" aria-hidden="true">
        {icon || <Inbox size={20} strokeWidth={1.6}/>}
      </div>
      <h3 className="pl-empty-title">{title}</h3>
      <p className="pl-empty-text">{text}</p>
      {action && <div className="pl-empty-action">{action}</div>}
    </div>
  );
}
