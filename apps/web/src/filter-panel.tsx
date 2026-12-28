import React, {useId, useState, type ReactNode} from 'react';
import {ChevronDown, SlidersHorizontal, X} from 'lucide-react';

export function FilterPanel({description, activeCount, onClear, children}: {
  description: string;
  activeCount: number;
  onClear: () => void;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();

  return <section className="process-filter-box" aria-label="Filtros adicionais">
    <div className="process-filter-header">
      <button type="button" className="process-filter-toggle" aria-expanded={open}
        aria-controls={id} onClick={() => setOpen(!open)}>
        <SlidersHorizontal size={18} aria-hidden="true"/>
        <span>Mais filtros</span>
        {activeCount > 0 && <span className="process-filter-count">{activeCount} {activeCount === 1 ? 'ativo' : 'ativos'}</span>}
        <ChevronDown size={18} className={open ? 'expanded' : ''} aria-hidden="true"/>
      </button>
      <button type="button" className="process-filter-clear" onClick={onClear} disabled={!activeCount}>
        <X size={16} aria-hidden="true"/> Limpar filtros
      </button>
    </div>
    <div id={id} hidden={!open} className="process-filter-content">
      <p className="process-filter-description">{description}</p>
      {children}
    </div>
  </section>;
}
