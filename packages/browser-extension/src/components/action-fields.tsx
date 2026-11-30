import { t } from '@/common/i18n';
import { COMMON_METHODS } from '@/common/request-match';
import { MultiSelectField } from './multi-select-field';
import { useId, useState } from 'react';
import type { IProxyAction, ProxyHeaderMap } from '@/common/proxy-state';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { CodeEditor } from '@/components/code-editor';
import { Field, FieldLabel, FieldDescription, FieldGroup } from '@/components/ui/field';
import { Switch } from '@/components/ui/switch';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

const FAILURE_REASONS = ['Failed', 'Aborted', 'TimedOut', 'AccessDenied', 'ConnectionClosed', 'ConnectionReset', 'ConnectionRefused', 'ConnectionAborted', 'ConnectionFailed', 'NameNotResolved', 'InternetDisconnected', 'AddressUnreachable', 'BlockedByClient', 'BlockedByResponse'];

export const ACTION_LABELS: Record<IProxyAction['type'], string> = {
  cors: 'Repair CORS', setRequestHeaders: 'Request headers', setResponseHeaders: 'Response headers',
  redirect: 'Redirect', block: 'Block request', mockResponse: 'Mock response', delay: 'Delay', networkFailure: 'Network failure',
};

function Headers({ value, onChange }: { value: ProxyHeaderMap; onChange: (value: ProxyHeaderMap) => void }) {
  const [error, setError] = useState('');
  const rows = Object.entries(value);
  const change = (index: number, name: string, text: string) => {
    if (rows.some(([other], i) => i !== index && other.toLowerCase() === name.toLowerCase())) {
      setError('Each header name must be unique.'); return;
    }
    setError('');
    onChange(Object.fromEntries(rows.map((row, i) => i === index ? [name, text] : row)));
  };
  return <FieldGroup>
    {rows.map(([name, text], index) => <Field key={index} className="@container">
      <FieldLabel>{t('Header {count}', { count: index + 1 })}</FieldLabel>
      <div className="grid min-w-0 gap-2 @md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
        <Input aria-label={t('Header {count} name', { count: index + 1 })} value={name} onChange={(e) => change(index, e.target.value, text)} placeholder="X-Debug" />
        <Input aria-label={t('Header {count} value', { count: index + 1 })} value={text} onChange={(e) => change(index, name, e.target.value)} placeholder={t("Value")} />
        <Button className="justify-self-end" size="sm" variant="ghost" aria-label={t('Remove header {count}', { count: index + 1 })} onClick={() => onChange(Object.fromEntries(rows.filter((_, i) => i !== index)))}>{t("Remove")}</Button>
      </div>
    </Field>)}
    {error ? <p role="alert" className="text-sm text-destructive">{t(error)}</p> : null}
    <Button variant="outline" disabled={Object.hasOwn(value, '')} onClick={() => onChange({ ...value, '': '' })}>{t("Add header")}</Button>
  </FieldGroup>;
}

export function ActionFields({ action, onChange }: { action: IProxyAction; onChange: (value: IProxyAction) => void }) {
  const id = useId();
  switch (action.type) {
    case 'setRequestHeaders':
    case 'setResponseHeaders':
      return <Headers value={action.headers} onChange={(headers) => onChange({ ...action, headers })} />;
    case 'mockResponse':
      return <FieldGroup>
        <Field><FieldLabel>{t("Response body")}</FieldLabel><CodeEditor label={t("Response body")} allowPlainText
          language={/json/i.test(Object.entries(action.headers).find(([name]) => name.toLowerCase() === 'content-type')?.[1] || '') || /^\s*[[{]/.test(action.body) ? 'json' : 'text'}
          value={action.body} onValueChange={(body) => onChange({ ...action, body })} /></Field>
        {__TARGET__ === 'firefox'
          ? <FieldDescription>{t('Firefox contacts the server and preserves its status; only the response body is replaced.')}</FieldDescription>
          : <Field><FieldLabel>{t('HTTP status')}</FieldLabel><Input aria-label={t('HTTP status')} type="number" min={100} max={599} value={action.status} onChange={(e) => onChange({ ...action, status: Number(e.target.value) })} /></Field>}
        <details><summary className="cursor-pointer text-sm font-medium">{t('Response headers')}</summary><div className="mt-3"><Headers value={action.headers} onChange={(headers) => onChange({ ...action, headers })} /></div></details>
      </FieldGroup>;
    case 'delay':
      return <Field><FieldLabel>{t("Delay in milliseconds")}</FieldLabel><Input aria-label={t("Delay in milliseconds")} type="number" min={0} max={30000} value={action.milliseconds} onChange={(e) => onChange({ ...action, milliseconds: Number(e.target.value) })} /><FieldDescription>0–30,000 ms</FieldDescription></Field>;
    case 'redirect':
      return <Field><FieldLabel>{t("Destination URL")}</FieldLabel><Input aria-label={t("Destination URL")} value={action.url} onChange={(e) => onChange({ ...action, url: e.target.value })} placeholder="https://localhost.example/api" /></Field>;
    case 'networkFailure':
      return <Field><FieldLabel>{t("Failure reason")}</FieldLabel><Select value={action.reason} onValueChange={(reason) => reason && onChange({ ...action, reason })}><SelectTrigger aria-label={t("Failure reason")}><SelectValue>{action.reason}</SelectValue></SelectTrigger><SelectContent><SelectGroup>{[...new Set([...FAILURE_REASONS, action.reason])].map((reason) => <SelectItem key={reason} value={reason}>{reason}</SelectItem>)}</SelectGroup></SelectContent></Select><FieldDescription>{t("Chrome error reason. Firefox cancels the request.")}</FieldDescription></Field>;
    case 'cors':
      return <FieldGroup>
        <Field><FieldLabel>{t("Allow credentials")}</FieldLabel><Switch aria-label={t("Allow credentials")} checked={action.allowCredentials} onCheckedChange={(allowCredentials) => onChange({ ...action, allowCredentials, allowOrigin: allowCredentials ? 'initiator' : action.allowOrigin })} /></Field>
        <Field><FieldLabel>{t("Echo page origin")}</FieldLabel><Switch aria-label={t("Echo page origin")} disabled={action.allowCredentials} checked={action.allowOrigin === 'initiator'} onCheckedChange={(echo) => onChange({ ...action, allowOrigin: echo ? 'initiator' : '*' })} /><FieldDescription>{t("Required when credentials are allowed.")}</FieldDescription></Field>
        <Field><FieldLabel htmlFor={id + '-methods'}>{t("Allowed methods")}</FieldLabel>
          <MultiSelectField id={id + '-methods'} label={t("Allowed methods")} options={COMMON_METHODS} custom="method"
            value={action.allowMethods} allLabel={t('None selected')} onChange={allowMethods => onChange({ ...action, allowMethods })} /></Field>
        <Field><FieldLabel htmlFor={id + '-headers'}>{t("Allowed headers")}</FieldLabel>
          <MultiSelectField id={id + '-headers'} label={t("Allowed headers")} options={['Authorization', 'Content-Type', 'Accept', 'X-Requested-With']} custom="header"
            value={action.allowHeaders} allLabel={t('None selected')} onChange={allowHeaders => onChange({ ...action, allowHeaders })} /></Field>
      </FieldGroup>;
    case 'block':
      return <p className="text-sm text-muted-foreground">{t("Matching requests are blocked. No additional configuration is needed.")}</p>;
  }
}
