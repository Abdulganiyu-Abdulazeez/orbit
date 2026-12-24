import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from './Icon';

interface SelectProps<T extends string | number> {
  options: ReadonlyArray<{ value: T; label: string; color?: string }>;
  value: T;
  onChange: (value: T) => void;
  id?: string;
  label?: string;
  className?: string;
}

const GAP = 6;
const MENU_MAX = 300;

/** Orbit's own dropdown, used everywhere instead of the browser's. */
export function Select<T extends string | number>({
  options,
  value,
  onChange,
  id,
  label,
  className = '',
}: SelectProps<T>) {
  const listId = useId();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLUListElement>(null);
  const typedRef = useRef({ text: '', at: 0 });
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [box, setBox] = useState<React.CSSProperties>({});
  const selected = Math.max(
    0,
    options.findIndex((o) => o.value === value),
  );

  const show = () => {
    const rect = buttonRef.current!.getBoundingClientRect();
    const below = window.innerHeight - rect.bottom - GAP * 2;
    const above = rect.top - GAP * 2;
    const up = below < Math.min(MENU_MAX, options.length * 38 + 12) && above > below;
    const width = Math.max(rect.width, 170);
    setBox({
      left: Math.max(8, Math.min(rect.left, window.innerWidth - width - 8)),
      width,
      maxHeight: Math.min(MENU_MAX, up ? above : below),
      ...(up
        ? { bottom: window.innerHeight - rect.top + GAP, transformOrigin: 'bottom' }
        : { top: rect.bottom + GAP, transformOrigin: 'top' }),
    });
    setActive(selected);
    setOpen(true);
  };

  const choose = (index: number) => {
    onChange(options[index].value);
    setOpen(false);
  };

  useEffect(() => {
    if (!open) return;
    const outside = (e: Event) => {
      const target = e.target as Node;
      if (!buttonRef.current?.contains(target) && !menuRef.current?.contains(target)) {
        setOpen(false);
      }
    };
    const close = () => setOpen(false);
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('scroll', outside, true);
    window.addEventListener('resize', close);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('scroll', outside, true);
      window.removeEventListener('resize', close);
    };
  }, [open]);

  useLayoutEffect(() => {
    if (open) menuRef.current?.children[active]?.scrollIntoView({ block: 'nearest' });
  }, [open, active]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    const last = options.length - 1;
    if (e.key === 'Tab') setOpen(false);
    else if (e.key === 'Escape' && open) {
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
    } else if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) {
      e.preventDefault();
      if (!open) show();
      else if (e.key === 'Home') setActive(0);
      else if (e.key === 'End') setActive(last);
      else setActive((i) => Math.min(last, Math.max(0, i + (e.key === 'ArrowDown' ? 1 : -1))));
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (open) choose(active);
      else show();
    } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey) {
      // Typing jumps to the option that starts with those letters
      const typed = typedRef.current;
      typed.text = e.timeStamp - typed.at > 700 ? e.key : typed.text + e.key;
      typed.at = e.timeStamp;
      const match = options.findIndex((o) =>
        o.label.toLowerCase().startsWith(typed.text.toLowerCase()),
      );
      if (match >= 0) {
        if (!open) show();
        setActive(match);
      }
    }
  };

  const dot = (color?: string) =>
    color && <span className="w-2 h-2 rounded-full shrink-0" style={{ background: color }} />;

  return (
    <>
      <button
        ref={buttonRef}
        id={id}
        type="button"
        role="combobox"
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-activedescendant={open ? `${listId}-${active}` : undefined}
        onClick={() => (open ? setOpen(false) : show())}
        onKeyDown={onKeyDown}
        className={`select-button ${className}`}
      >
        {dot(options[selected]?.color)}
        <span className="truncate flex-1 text-left">{options[selected]?.label}</span>
        <Icon name="chevron" className="select-chevron w-3.5 h-3.5 shrink-0" />
      </button>
      {open &&
        createPortal(
          <ul
            ref={menuRef}
            id={listId}
            role="listbox"
            aria-label={label}
            style={box}
            className="select-menu menu-in glass-effect"
          >
            {options.map((option, i) => (
              <li
                key={option.value}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={i === selected}
                data-active={i === active}
                onPointerMove={() => setActive(i)}
                onClick={() => choose(i)}
              >
                {dot(option.color)}
                <span className="truncate flex-1">{option.label}</span>
                {i === selected && <Icon name="check" className="w-3.5 h-3.5 shrink-0" />}
              </li>
            ))}
          </ul>,
          document.body,
        )}
    </>
  );
}
