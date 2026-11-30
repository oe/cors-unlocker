import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import browser from 'webextension-polyfill';
import { t, initializeLocale, translateError, useLocale } from '@/common/i18n';
import { initializeTheme } from '@/common/theme';
import { BrandMark } from '@/components/brand-mark';
import { Button } from '@/components/ui/button';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { ACTION_LABELS } from '@/components/action-fields';
import type { SdkApprovalInfo } from '@/background/sdk-approval';
import '@/common/tailwind.css';

function Approval() {
  useLocale();
  const id = new URLSearchParams(location.search).get('id');
  const [request, setRequest] = useState<SdkApprovalInfo | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    void browser.runtime.sendMessage({ type: 'getRuleApproval', payload: { id } }).then(value => {
      if (value?.error) throw new Error(value.error);
      setRequest(value);
    }).catch(cause => setError(String(cause)));
  }, [id]);
  const decide = async (accepted: boolean) => {
    setBusy(true); setError('');
    try {
      const result = await browser.runtime.sendMessage({ type: 'resolveRuleApproval', payload: { id, accepted } });
      if (result?.error) throw new Error(result.error);
    } catch (cause) { setError(cause instanceof Error ? cause.message : String(cause)); setBusy(false); }
  };
  const isDraft = request?.title === 'Create this rule draft?';
  return <main className="mx-auto flex max-w-lg flex-col gap-5 p-6">
    <header className="flex items-center gap-2 text-sm font-semibold"><BrandMark />Wireflip</header>
    <div><h1 className="text-xl font-semibold">{t(request?.title || 'Review website request')}</h1><p className="mt-2 break-all text-sm text-muted-foreground">{request?.origin || t('Loading…')}</p></div>
    {error ? <Alert variant="destructive"><AlertDescription>{translateError(error)}</AlertDescription></Alert> : null}
    {request ? <>
      <Card><CardHeader><CardTitle className="break-words">{request.name}</CardTitle><CardDescription>{t('Website request for this site only')}</CardDescription></CardHeader>
        <CardContent className="flex flex-col gap-3">
          {request.pattern ? <code className="break-all text-xs">{request.pattern}</code> : null}
          {typeof request.credentials === 'boolean' ? <p className="text-sm">{t(request.credentials ? 'Credentialed requests will be allowed.' : 'Credentials will not be enabled.')}</p> : null}
          {request.reason ? <p className="break-words text-sm">{request.reason}</p> : null}
          <p className="text-sm">{request.actions.map(action => t(ACTION_LABELS[action.type])).join(' · ')}</p>
          <details className="text-xs"><summary className="cursor-pointer">{t('Actions')}</summary><pre className="mt-2 max-h-36 overflow-auto whitespace-pre-wrap break-all">{JSON.stringify(request.actions, null, 2)}</pre></details>
        </CardContent>
      </Card>
      {!isDraft && <p className="text-xs text-muted-foreground">{t(__TARGET__ === 'chrome' && request.usesDebugger ? 'Chrome shows a debugging banner on matching tabs while this rule is enabled, even with recording off.' : __TARGET__ === 'firefox' && request.actions.some(action => action.type === 'mockResponse') ? 'You can disable this rule in Wireflip at any time. Firefox still contacts the server and keeps its status.' : 'You can disable this rule in Wireflip at any time.')}</p>}
    </> : null}
    <details className="text-xs text-muted-foreground"><summary className="cursor-pointer">{t('Website access')}</summary>
    <p className="text-xs text-muted-foreground">{t('Saved rules persist after refresh and reopening this site. Enabled rules can affect other tabs from this origin until disabled in Wireflip.')}</p>
    <p className="text-xs text-muted-foreground">{t('This approval applies once. Only the Wireflip popup can trust a site for future requests.')}</p>
    </details>
    {isDraft && <p className="text-sm">{t('This draft starts disabled. Review it before turning it on.')}</p>}
    <div className="flex justify-end gap-2">
      <Button variant="outline" disabled={busy} onClick={() => request ? void decide(false) : window.close()}>{t('Cancel')}</Button>
      <Button disabled={!request || busy} onClick={() => void decide(true)}>{t(busy ? 'Preparing…' : request?.button || 'Allow change')}</Button>
    </div>
  </main>;
}
void Promise.all([initializeLocale(), initializeTheme()]).then(() => createRoot(document.getElementById('root')!).render(<Approval />));
