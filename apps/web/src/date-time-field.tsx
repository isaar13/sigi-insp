import React, {useEffect, useId, useLayoutEffect, useRef, useState} from 'react';
import {CalendarDays, Check, ChevronLeft, ChevronRight, Clock3, X} from 'lucide-react';
import {localDate} from './api.js';
import {officialHolidays} from '../../../packages/shared/holidays.js';

const monthNamesPt = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];

const pad = (value: number) => String(value).padStart(2, '0');
const dayDate = (value: string) => new Date(`${value}T12:00:00Z`);
const dayKey = (value: Date) => value.toISOString().slice(0, 10);
const monthOf = (value: string) => `${value.slice(0, 7)}-01`;
const shiftDay = (value: string, amount: number) => {
  const date = dayDate(value);
  date.setUTCDate(date.getUTCDate() + amount);
  return dayKey(date);
};
const monthLabel = (value: string) => new Intl.DateTimeFormat('pt-PT', {
  timeZone: 'UTC', month: 'long', year: 'numeric',
}).format(dayDate(value));
const fullDay = (value: string) => new Intl.DateTimeFormat('pt-PT', {
  timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
}).format(dayDate(value));

export function displayDate(value: string) {
  return value ? value.slice(0, 10).split('-').reverse().join('/') : '';
}

export function parseDate(value: string): string | null {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value.trim());
  if (!match) return null;
  const [, day, month, year] = match;
  const date = dayDate(`${year}-${month}-${day}`);
  if (+year < 1 || Number.isNaN(date.getTime()) || date.getUTCFullYear() !== +year ||
      date.getUTCMonth() !== +month - 1 || date.getUTCDate() !== +day) return null;
  return `${year}-${month}-${day}`;
}

export function displayDateTime(value: string) {
  if (!value) return '';
  const [date, time] = value.split('T');
  return `${date.split('-').reverse().join('/')} · ${time}`;
}

export function parseDateTime(value: string): string | null {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})\s*(?:[·,]\s*)?(\d{2}):(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const [, day, month, year, hour, minute] = match;
  const date = new Date(Date.UTC(+year, +month - 1, +day));
  if (+year < 1900 || +hour > 23 || +minute > 59 || date.getUTCFullYear() !== +year ||
      date.getUTCMonth() !== +month - 1 || date.getUTCDate() !== +day) return null;
  return `${year}-${month}-${day}T${hour}:${minute}`;
}

interface Props {
  label: string;
  name: string;
  value: string;
  onChange: (value: string) => void;
  min?: string;
  required?: boolean;
  align?: 'start' | 'end';
  mode?: 'date' | 'datetime';
}

interface DateProps extends Omit<Props, 'value' | 'onChange' | 'mode'> {
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
}

/** O mesmo seletor dos pedidos, sem horário, mantendo YYYY-MM-DD no formulário. */
export function DateField({value, defaultValue = '', onChange, ...props}: DateProps) {
  const [localValue, setLocalValue] = useState(defaultValue);
  return <DateTimeField {...props} mode="date" value={value ?? localValue} onChange={next => {
    setLocalValue(next);
    onChange?.(next);
  }}/>;
}

export function DateTimeField({label, name, value, onChange, min, required, align = 'start', mode = 'datetime'}: Props) {
  const withTime = mode === 'datetime';
  const display = withTime ? displayDateTime : displayDate;
  const parse = withTime ? parseDateTime : parseDate;
  const today = () => withTime ? `${localDate()}T09:00` : localDate();
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const panel = useRef<HTMLElement>(null);
  const emitted = useRef(value);
  const [draft, setDraft] = useState(display(value));
  const [open, setOpen] = useState(false);
  const [touched, setTouched] = useState(false);
  const initial = value || min || today();
  const [selection, setSelection] = useState(initial);
  const [month, setMonth] = useState(monthOf(initial));
  const selectedDay = selection.slice(0, 10);
  const selectedHour = selection.slice(11, 13);
  const selectedMinute = selection.slice(14, 16);
  const parsed = parse(draft);
  const error = !draft ? (required ? (withTime ? 'Escolha a data e a hora.' : 'Escolha a data.') : '') : !parsed
    ? `Use o formato ${withTime ? 'dd/mm/aaaa · hh:mm' : 'dd/mm/aaaa'}, com uma data válida.`
    : min && parsed < min ? `Escolha a partir de ${display(min)}.` : '';

  useEffect(() => {
    if (value !== emitted.current) {
      emitted.current = value;
      setDraft(display(value));
    }
  }, [value]);
  useEffect(() => {input.current?.setCustomValidity(error);}, [error]);
  useLayoutEffect(() => {
    if (!open || !panel.current) return;
    const popup = panel.current;
    // A camada do popover evita que a janela de edição recorte o calendário.
    const floating = typeof popup.showPopover === 'function';
    if (floating) popup.showPopover();
    const position = () => {
      const control = root.current?.querySelector('.date-time-control')?.getBoundingClientRect();
      if (!control || !floating) return;
      const viewport = window.visualViewport;
      const topEdge = (viewport?.offsetTop || 0) + 12;
      const bottomEdge = (viewport?.offsetTop || 0) + (viewport?.height || innerHeight) - 12;
      popup.style.maxHeight = `${Math.max(0, bottomEdge - topEdge)}px`;
      const bounds = popup.getBoundingClientRect();
      const below = control.bottom + 8;
      const above = control.top - bounds.height - 8;
      const top = below + bounds.height <= bottomEdge ? below : above >= topEdge ? above
        : Math.max(topEdge, bottomEdge - bounds.height);
      const left = align === 'end' ? control.right - bounds.width : control.left;
      Object.assign(popup.style, {top: `${top}px`, left: `${Math.max(12, Math.min(left, innerWidth - bounds.width - 12))}px`});
    };
    position();
    const outside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', outside);
    window.addEventListener('resize', position);
    window.addEventListener('scroll', position, true);
    window.visualViewport?.addEventListener('resize', position);
    if (!floating) popup.scrollIntoView({block: 'nearest'});
    return () => {
      document.removeEventListener('pointerdown', outside);
      window.removeEventListener('resize', position);
      window.removeEventListener('scroll', position, true);
      window.visualViewport?.removeEventListener('resize', position);
      if (floating && popup.matches(':popover-open')) popup.hidePopover();
    };
  }, [open, align]);

  function choose(next: string) {
    setSelection(min && next < min ? min : next);
  }
  function chooseDay(day: string) {
    choose(withTime ? `${day}T${selectedHour}:${selectedMinute}` : day);
  }
  function toggle() {
    if (!open) {
      const next = parsed && (!min || parsed >= min) ? parsed : min || today();
      setSelection(next);
      setMonth(monthOf(next));
    }
    setOpen(!open);
  }
  function close() {setOpen(false); input.current?.focus();}
  function confirm() {
    emitted.current = selection;
    setDraft(display(selection));
    onChange(selection);
    setTouched(true);
    close();
  }
  function changeMonth(amount: number) {
    const date = dayDate(month);
    date.setUTCMonth(date.getUTCMonth() + amount);
    setMonth(dayKey(date));
  }
  function moveDay(event: React.KeyboardEvent, day: string) {
    const weekday = (dayDate(day).getUTCDay() + 6) % 7;
    const steps: Record<string, number> = {ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7, Home: -weekday, End: 6 - weekday};
    if (!(event.key in steps) && !['PageUp', 'PageDown'].includes(event.key)) return;
    event.preventDefault();
    let next = shiftDay(day, steps[event.key] || 0);
    if (event.key === 'PageUp' || event.key === 'PageDown') {
      const date = dayDate(monthOf(day));
      date.setUTCMonth(date.getUTCMonth() + (event.key === 'PageUp' ? -1 : 1));
      const last = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
      date.setUTCDate(Math.min(dayDate(day).getUTCDate(), last));
      next = dayKey(date);
    }
    if (min && next < min.slice(0, 10)) next = min.slice(0, 10);
    chooseDay(next);
    setMonth(monthOf(next));
    requestAnimationFrame(() => panel.current?.querySelector<HTMLButtonElement>(`[data-date="${next}"]`)?.focus());
  }
  const offset = (dayDate(month).getUTCDay() + 6) % 7;
  const days = Array.from({length: 42}, (_, i) => shiftDay(month, i - offset));
  const currentYear = Number(month.slice(0, 4));
  const currentMonthIdx = Number(month.slice(5, 7)) - 1;
  const holidayMap = new Map<string, string>();
  for (const yr of new Set([currentYear - 1, currentYear, currentYear + 1])) {
    for (const h of officialHolidays(yr)) holidayMap.set(h.date, h.name);
  }
  const yearStart = 1940;
  const yearEnd = Math.max(new Date().getUTCFullYear() + 15, currentYear + 5);
  const years = Array.from({length: yearEnd - yearStart + 1}, (_, i) => yearEnd - i);
  const focusDay = days.includes(selectedDay) ? selectedDay : days.find(day => day.slice(0, 7) === month.slice(0, 7) && (!min || day >= min.slice(0, 10)));
  const previousDisabled = Boolean(min && month <= monthOf(min));
  const limitDay = selectedDay === min?.slice(0, 10);

  return <div className="date-time-field" data-align={align} data-mode={mode} ref={root} onKeyDown={event => {
    if (event.key === 'Escape' && open) {event.preventDefault(); event.stopPropagation(); close();}
  }} onBlur={event => {
    if (!event.currentTarget.contains(event.relatedTarget as Node)) setOpen(false);
  }}>
    <label htmlFor={id}>{label}</label>
    <div className={`date-time-control ${open ? 'is-open' : ''} ${touched && error ? 'has-error' : ''}`}>
      <input ref={input} id={id} type="text" value={draft} placeholder={withTime ? 'dd/mm/aaaa · hh:mm' : 'dd/mm/aaaa'} autoComplete="off"
        required={required} aria-invalid={Boolean(touched && error)} aria-describedby={`${id}-hint`}
        aria-controls={open ? `${id}-calendar` : undefined} onInvalid={() => setTouched(true)}
        onBlur={() => setTouched(true)} onKeyDown={event => {
          if (event.key === 'ArrowDown' && !open) {event.preventDefault(); toggle();}
        }} onChange={event => {
          const text = event.target.value;
          const next = parse(text) || '';
          emitted.current = next;
          setDraft(text);
          onChange(next);
        }}/>
      <button className="date-time-trigger" type="button" aria-label={`Escolher ${withTime ? 'data e hora' : 'data'}: ${label}`}
        aria-haspopup="dialog" aria-expanded={open} aria-controls={open ? `${id}-calendar` : undefined} onClick={toggle}>
        <CalendarDays size={18}/>
      </button>
    </div>
    <input type="hidden" name={name} value={value}/>
    {(touched && error) ? (
      <span className="date-time-hint is-error" id={`${id}-hint`} role="alert">{error}</span>
    ) : withTime ? (
      <span className="date-time-hint" id={`${id}-hint`}>Horário de 24 horas</span>
    ) : (
      <span className="sr-only" id={`${id}-hint`}>Formato dd/mm/aaaa</span>
    )}
    {open && <section ref={panel} popover="manual" className="date-time-popup" id={`${id}-calendar`} role="dialog"
      aria-modal="false" aria-label={`Calendário: ${label}`}>
      <div className="date-picker-heading"><span><CalendarDays size={15}/> Escolher data</span>
        <button type="button" onClick={close} className="date-picker-close" aria-label="Fechar calendário"><X size={15}/></button>
      </div>
      <div className="date-picker-month">
        <button type="button" onClick={() => changeMonth(-1)} disabled={previousDisabled} aria-label="Mês anterior"><ChevronLeft size={17}/></button>
        <div className="date-picker-selects" aria-live="polite">
          <select aria-label="Mês" value={currentMonthIdx} onChange={e => setMonth(`${currentYear}-${pad(Number(e.target.value) + 1)}-01`)}>
            {monthNamesPt.map((m, i) => <option key={m} value={i}>{m}</option>)}
          </select>
          <select aria-label="Ano" value={currentYear} onChange={e => setMonth(`${e.target.value}-${pad(currentMonthIdx + 1)}-01`)}>
            {years.map(y => <option key={y} value={y}>{y}</option>)}
          </select>
        </div>
        <button type="button" onClick={() => changeMonth(1)} aria-label="Mês seguinte"><ChevronRight size={17}/></button>
      </div>
      <div className="date-picker-grid" role="grid" aria-label={monthLabel(month)}>
        <div role="row" className="date-picker-weekdays">{['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'].map((day, i) => <span role="columnheader" className={i >= 5 ? 'is-weekend' : ''} key={day}>{day}</span>)}</div>
        {Array.from({length: 6}, (_, row) => <div role="row" className="date-picker-week" key={row}>
          {days.slice(row * 7, row * 7 + 7).map((day, col) => {
            const disabled = Boolean(min && day < min.slice(0, 10));
            const holiday = holidayMap.get(day);
            const isWeekend = col >= 5;
            return <span role="gridcell" aria-selected={day === selectedDay} key={day}>
              <button type="button" data-date={day} disabled={disabled}
                title={holiday ? `${fullDay(day)} · Feriado: ${holiday}` : fullDay(day)}
                aria-label={holiday ? `${fullDay(day)}, feriado: ${holiday}` : fullDay(day)}
                tabIndex={day === focusDay ? 0 : -1} aria-current={day === localDate() ? 'date' : undefined}
                className={`${day === selectedDay ? 'chosen' : ''} ${day.slice(0, 7) !== month.slice(0, 7) ? 'other-month' : ''} ${day === localDate() ? 'current-day' : ''} ${isWeekend ? 'is-weekend' : ''} ${holiday ? 'is-holiday' : ''}`}
                onKeyDown={event => moveDay(event, day)} onClick={() => {
                  chooseDay(day);
                  if (day.slice(0, 7) !== month.slice(0, 7)) setMonth(monthOf(day));
                }}>{Number(day.slice(8))}{holiday && <i className="holiday-dot" aria-hidden="true"/>}</button>
            </span>;
          })}
        </div>)}
      </div>
      <div className="date-picker-legend"><span><i className="holiday-dot"/>Feriado (CV / Praia)</span><span><i className="today-dot"/>Hoje</span></div>
      {withTime && <div className="date-picker-time"><span><Clock3 size={16}/> Horário</span><div>
        <select aria-label={`Hora: ${label}`} value={selectedHour} onChange={event => choose(`${selectedDay}T${event.target.value}:${selectedMinute}`)}>
          {Array.from({length: 24}, (_, i) => <option key={i} value={pad(i)} disabled={limitDay && pad(i) < min!.slice(11, 13)}>{pad(i)}</option>)}
        </select><span>:</span>
        <select aria-label={`Minutos: ${label}`} value={selectedMinute} onChange={event => choose(`${selectedDay}T${selectedHour}:${event.target.value}`)}>
          {Array.from({length: 60}, (_, i) => <option key={i} value={pad(i)} disabled={limitDay && selectedHour === min!.slice(11, 13) && pad(i) < min!.slice(14, 16)}>{pad(i)}</option>)}
        </select>
      </div></div>}
      <div className="date-picker-footer"><div className="date-picker-shortcuts">
        {withTime ? <small>Horário de Cabo Verde · UTC−1</small> : <button type="button" className="date-picker-today" onClick={() => {
          const next = min && localDate() < min ? min : localDate();
          choose(next); setMonth(monthOf(next));
        }}>Hoje</button>}
        {!required && <button type="button" className="date-picker-clear" onClick={() => {
          emitted.current = ''; setDraft(''); onChange(''); setTouched(true); close();
        }}>Limpar</button>}
      </div>
        <button type="button" className="date-picker-confirm" onClick={confirm}><Check size={15}/> Confirmar</button>
      </div>
    </section>}
  </div>;
}
