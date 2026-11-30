import { t } from '@/common/i18n';
import { useState } from 'react';
import { Input } from '@/components/ui/input';
import { HTTP_TOKEN } from '@/common/validation';
import { Check, ChevronDown, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from '@/components/ui/popover';

type MultiSelectFieldProps = {
  custom?: 'method' | 'header';
  id: string;
  label: string;
  options: readonly string[];
  value: string[];
  allLabel: string;
  onChange: (value: string[]) => void;
};

function selectedLabel(value: string[], allLabel: string): string {
  if (value.length === 0) return allLabel;
  if (value.length <= 2) return value.join(', ');
  return t('{count} selected', { count: value.length });
}

export function MultiSelectField({
  id,
  label,
  options,
  custom,
  value,
  allLabel,
  onChange,
}: MultiSelectFieldProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const token = custom === 'method' ? query.trim().toUpperCase() : query.trim();
  const validToken = HTTP_TOKEN.test(query.trim());
  const choices = [...new Map([...options, ...value].map(item => [item.toLowerCase(), item])).values()];
  const matches = choices.filter(item => item.toLowerCase().includes(token.toLowerCase()));
  const existing = choices.find(item => item.toLowerCase() === token.toLowerCase());
  const addToken = () => {
    if (!validToken) return;
    if (!value.includes(existing ?? token)) onChange([...value, existing ?? token]);
    setQuery('');
  };
  const selected = new Set(value);
  const toggle = (option: string) => {
    onChange(selected.has(option)
      ? value.filter((item) => item !== option)
      : [...value, option]);
  };

  return (
    <Popover open={open} onOpenChange={next => { setOpen(next); if (!next) setQuery(''); }}>
      <div className="relative flex min-h-7 min-w-0 items-center rounded-md border bg-background">
        <PopoverTrigger render={<Button id={id} type="button" variant="ghost"
          className="absolute inset-0 h-full w-full justify-end px-2"
          aria-label={`${label}: ${selectedLabel(value, allLabel)}`} />}>
          <ChevronDown data-icon="inline-end" />
        </PopoverTrigger>
        <span className="pointer-events-none relative flex min-w-0 flex-wrap items-center gap-1 py-1 pr-7 pl-2 text-xs">
          {value.length ? value.map(item => <button key={item} type="button"
            className="pointer-events-auto inline-flex max-w-full items-center gap-0.5 rounded bg-muted px-1 hover:bg-accent focus-visible:outline-ring"
            aria-label={t('Remove {item}', { item })} title={t('Remove {item}', { item })} onClick={() => toggle(item)}>
            <span className="truncate">{item}</span><X aria-hidden="true" className="size-3 shrink-0" />
          </button>) : allLabel}
        </span>
      </div>
      <PopoverContent align="start" className="w-(--anchor-width) min-w-56 gap-1 p-1">
        <PopoverHeader className="px-2 py-1">
          <PopoverTitle>{label}</PopoverTitle>
          <PopoverDescription>{t("Select any combination.")}</PopoverDescription>
        </PopoverHeader>
        {custom && <Input aria-label={t('Select or add')} placeholder={t('Select or add')} value={query}
          aria-invalid={!!token && !validToken}
          onChange={event => setQuery(event.target.value)}
          onKeyDown={event => { if (event.key === 'Enter' && token && !event.nativeEvent.isComposing) { event.preventDefault(); addToken(); } }} />}
        {token && !validToken && <p role="alert" className="px-2 text-xs text-destructive">{t('Enter a valid HTTP token without spaces.')}</p>}
        {token && !existing && validToken && <Button type="button" size="sm" variant="secondary" onClick={addToken}>+ {token}</Button>}
        <div role="listbox" aria-label={label} aria-multiselectable="true" className="flex max-h-64 flex-col gap-0.5 overflow-y-auto">
          {!token && <Button
            type="button"
            variant="ghost"
            size="sm"
            role="option"
            aria-selected={value.length === 0}
            className="w-full justify-between font-normal"
            onClick={() => onChange([])}
          >
            <span className="truncate">{allLabel}</span>
            <Check className={value.length === 0 ? undefined : 'invisible'} data-icon="inline-end" />
          </Button>}
          {matches.map((option) => (
            <Button
              key={option}
              type="button"
              variant="ghost"
              size="sm"
              role="option"
              aria-selected={selected.has(option)}
              className="w-full justify-between font-normal"
              onClick={() => toggle(option)}
            >
              <span className="truncate">{option}</span>
              <Check className={selected.has(option) ? undefined : 'invisible'} data-icon="inline-end" />
            </Button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}
