import { t, translateError } from '@/common/i18n';
import { useEffect, useState, type ReactNode } from 'react';
import browser from 'webextension-polyfill';
import { Info } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { MultiSelectField } from '@/components/multi-select-field';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Field, FieldDescription, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { CodeEditor } from '@/components/code-editor';
import { isProxyAction, type IProxyAction, ruleGroup, type IProxyProfile, type IProxyRule } from '@/common/proxy-state';
import { ActionFields, ACTION_LABELS } from '@/components/action-fields';
import { explainRuleMatch } from '@/common/rule-explanation';
import { needsProxy } from '@/common/quick-controls';
import { COMMON_METHODS, needsCustomMethodMatcher, RESOURCE_TYPES } from '@/common/request-match';
import { jsonProblem } from '@/common/json-editor';
import { cn } from '@/lib/utils';

const INVALID_ACTION_JSON = 'Invalid action JSON. Fix the syntax in Advanced JSON.';

export const ACTION_TEMPLATES: Record<string, IProxyAction[]> = {
  cors: [{
    type: 'cors',
    allowCredentials: false,
    allowOrigin: '*',
    allowMethods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS', 'PATCH'],
    allowHeaders: [],
  }],
  responseHeaders: [{ type: 'setResponseHeaders', headers: { 'X-Debug': 'true' } }],
  requestHeaders: [{ type: 'setRequestHeaders', headers: { 'X-Debug': 'true' } }],
  mock: [{
    type: 'mockResponse',
    status: 200,
    headers: { 'Content-Type': 'application/json' },
    body: '{\n  "ok": true\n}',
  }],
  redirect: [{ type: 'redirect', url: 'https://example.com/' }],
  block: [{ type: 'block' }],
  delay: [{ type: 'delay', milliseconds: 1000 }],
  failure: [{ type: 'networkFailure', reason: 'Failed' }],
};

type ActionTemplate = keyof typeof ACTION_TEMPLATES;

function actionTemplateLabel(template: ActionTemplate, isFirefox: boolean): string {
  const labels: Record<ActionTemplate, string> = {
    cors: 'Repair CORS',
    responseHeaders: 'Set response headers',
    requestHeaders: 'Set request headers',
    mock: isFirefox ? 'Replace response body' : 'Mock response',
    redirect: 'Redirect',
    block: 'Block request',
    delay: 'Delay',
    failure: 'Network failure',
  };
  return t(labels[template]);
}

export type RuleDraft = {
  groupId?: string;
  capturedRequest?: string;
  id?: string;
  source?: IProxyRule['source'];
  legacyRuleId?: number;
  name: string;
  enabled: boolean;
  origins: string;
  urlPattern: string;
  caseSensitive?: boolean;
  methods: string[];
  resourceTypes: string[];
  actions: string;
};

export const EMPTY_DRAFT: RuleDraft = {
  name: 'New proxy rule',
  enabled: true,
  origins: '',
  urlPattern: '',
  methods: [],
  resourceTypes: ['XHR', 'Fetch'],
  actions: JSON.stringify(ACTION_TEMPLATES.responseHeaders, null, 2),
};

export function draftFromRule(rule: IProxyRule, profiles?: IProxyProfile[]): RuleDraft {
  return {
    ...(profiles ? { groupId: ruleGroup(rule.id, profiles)?.id || '' } : {}),
    id: rule.id,
    source: rule.source,
    legacyRuleId: rule.legacyRuleId,
    name: rule.name,
    enabled: rule.enabled,
    origins: rule.match.initiatorOrigins.join(', '),
    urlPattern: rule.match.urlPattern,
    caseSensitive: rule.match.caseSensitive,
    methods: rule.match.methods || [],
    resourceTypes: [...(rule.match.resourceTypes || [])],
    actions: JSON.stringify(rule.actions, null, 2),
  };
}

function splitList(value: string): string[] | undefined {
  const items = value.split(',').map((item) => item.trim()).filter(Boolean);
  return items.length > 0 ? items : undefined;
}

function actionScriptContains(actions: string, type: IProxyAction['type']): boolean {
  try {
    const parsed = JSON.parse(actions);
    return Array.isArray(parsed) && parsed.some((action) => action?.type === type);
  } catch {
    return false;
  }
}

export function RuleEditorForm({
  draft,
  onOpenChange,
  onSaved,
  renderWorkspace,
  guide,
  onDirtyChange,
  profiles,
}: {
  draft: RuleDraft | null;
  profiles?: IProxyProfile[];
  onOpenChange: (open: boolean) => void;
  onSaved: (rule?: IProxyRule, groupId?: string) => Promise<void>;
  guide?: ReactNode;
  renderWorkspace?: (parts: RuleEditorParts) => ReactNode;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  // Capture the opener before the edit form moves focus into its portal.
  const [editOpener] = useState(() => !renderWorkspace && draft?.id && document.activeElement instanceof HTMLElement
    ? document.activeElement : null);
  const [form, setForm] = useState<RuleDraft>(draft || EMPTY_DRAFT);
  const [actionTemplate, setActionTemplate] = useState<ActionTemplate>('responseHeaders');
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [advancedJsonOpen, setAdvancedJsonOpen] = useState(false);
  const [actionJsonReveal, setActionJsonReveal] = useState(0);
  const [baseline, setBaseline] = useState(JSON.stringify(draft || EMPTY_DRAFT));
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [discard, setDiscard] = useState(false);
  const [testUrl, setTestUrl] = useState('');
  const [testOrigin, setTestOrigin] = useState('');
  const [testMethod, setTestMethod] = useState('GET');
  const [testType, setTestType] = useState('Fetch');
  const [testResult, setTestResult] = useState<string | null>(null);
  const dirty = JSON.stringify(form) !== baseline;
  useEffect(() => { onDirtyChange?.(dirty); }, [dirty, onDirtyChange]);
  useEffect(() => {
    const prevent = (event: BeforeUnloadEvent) => { if (dirty) { event.preventDefault(); event.returnValue = ''; } };
    window.addEventListener('beforeunload', prevent);
    return () => window.removeEventListener('beforeunload', prevent);
  }, [dirty]);
  const requestClose = () => { if (pending) return; if (dirty) setDiscard(true); else onOpenChange(false); };
  let actions: IProxyAction[] | null = null;
  try {
    const value = JSON.parse(form.actions);
    if (Array.isArray(value) && value.every((action) => {
      if (!action || typeof action !== 'object') return false;
      if (action.type === 'redirect' && typeof action.url !== 'string') return false;
      if (action.type === 'networkFailure' && typeof action.reason !== 'string') return false;
      if (action.type === 'delay' && typeof action.milliseconds !== 'number') return false;
      if (action.type === 'mockResponse' && typeof action.status !== 'number') return false;
      const headers = action.headers;
      if (['setRequestHeaders', 'setResponseHeaders', 'mockResponse'].includes(action.type)
        && (!headers || Array.isArray(headers) || typeof headers !== 'object' || !Object.values(headers).every((v) => typeof v === 'string'))) return false;
      return isProxyAction({ ...action,
        ...(['setRequestHeaders', 'setResponseHeaders', 'mockResponse'].includes(action.type) ? { headers: { valid: '' } } : {}),
        ...(action.type === 'delay' ? { milliseconds: 0 } : {}),
        ...(action.type === 'mockResponse' ? { status: 200 } : {}),
        ...(action.type === 'redirect' ? { url: 'https://example.com' } : {}),
        ...(action.type === 'networkFailure' ? { reason: 'Failed' } : {}),
      });
    })) actions = value;
  } catch { /* Invalid JSON remains editable in the advanced field. */ }
  const setActions = (value: IProxyAction[]) => setForm({ ...form, actions: JSON.stringify(value, null, 2) });
  const testMatch = () => {
    try {
      if (!/^https?:$/.test(new URL(testUrl).protocol) || !/^https?:$/.test(new URL(testOrigin).protocol)) throw new Error('Enter an HTTP or HTTPS page origin and request URL.');
      const rule: IProxyRule = {
        id: 'preview', name: form.name, enabled: true, source: 'user', createdAt: 0, updatedAt: 0,
        match: { caseSensitive: form.caseSensitive, initiatorOrigins: splitList(form.origins) || [], urlPattern: form.urlPattern, methods: form.methods.length ? form.methods : undefined, resourceTypes: form.resourceTypes },
        actions: [],
      };
      const reasons = explainRuleMatch(rule, new URL(testOrigin).origin, { url: testUrl, method: testMethod, resourceType: testType }, __TARGET__ === 'firefox');
      setTestResult(reasons.length ? reasons.join(' · ') : 'Conditions match. Execution still depends on rule state, browser support and other rules.');
    } catch (cause) { setTestResult(cause instanceof Error ? cause.message : 'Invalid test input.'); }
  };
  useEffect(() => { setTestResult(null); }, [form.origins, form.urlPattern, form.methods, form.resourceTypes, testUrl, testOrigin, testMethod, testType]);
  const isFirefox = __TARGET__ === 'firefox';
  const replacesResponseBody = isFirefox && actionScriptContains(form.actions, 'mockResponse');

  useEffect(() => {
    if (draft) {
      setForm(draft);
      setBaseline(JSON.stringify(draft));
      setActionTemplate((Object.keys(ACTION_TEMPLATES).find((key) => {
        try { return ACTION_TEMPLATES[key][0].type === JSON.parse(draft.actions)[0]?.type; }
        catch { return false; }
      }) || 'responseHeaders') as ActionTemplate);
      setError(null);
      setAdvancedJsonOpen(false);
      setActionJsonReveal(0);
    }
  }, [draft]);

  const selectedGroupId = form.groupId ?? ruleGroup(form.id || '', profiles || [])?.id ?? '';
  const selectedGroup = profiles?.find((profile) => profile.id === selectedGroupId);
  const groupPaused = selectedGroup?.enabled === false;
  const save = async () => {
    try {
      setPending(true);
      if (jsonProblem(form.actions)) {
        setAdvancedJsonOpen(true);
        setActionJsonReveal((request) => request + 1);
        throw new Error(INVALID_ACTION_JSON);
      }
      const actions = JSON.parse(form.actions);
      if (!Array.isArray(actions) || actions.length === 0 || !actions.every(isProxyAction)) {
        throw new Error('Check action fields: valid header names, status 100–599, delay 0–30,000 ms and HTTP(S) redirect URLs are required.');
      }
      if (isFirefox && needsCustomMethodMatcher(form.methods) && actions.some((action: IProxyAction) => action.type === 'cors')) {
        throw new Error('Firefox CORS rules require standard request methods.');
      }
      const origins = splitList(form.origins);
      if (!form.name.trim() || !origins?.length || !form.urlPattern.trim()) {
        throw new Error('Name, page origins, and URL pattern are required.');
      }
      const response = await browser.runtime.sendMessage({
        type: 'saveProxyRule',
        payload: {
          ...(form.groupId !== undefined ? { groupId: profiles ? selectedGroup?.id || null : form.groupId || null } : {}),
          rule: {
            ...(form.id ? { id: form.id } : {}),
            name: form.name.trim(),
            enabled: form.enabled,
            source: form.source === 'legacy-cors' && actions.length === 1 && actions[0].type === 'cors' ? 'legacy-cors' : 'user',
            ...(form.legacyRuleId !== undefined ? { legacyRuleId: form.legacyRuleId } : {}),
            match: {
              initiatorOrigins: origins,
              urlPattern: form.urlPattern.trim(),
              ...(form.caseSensitive !== undefined ? { caseSensitive: form.caseSensitive } : {}),
              methods: form.methods.length ? form.methods : undefined,
              resourceTypes: form.resourceTypes.length > 0 ? form.resourceTypes : undefined,
            },
            actions,
          },
        },
      });
      if (!response?.success) throw new Error(response?.error || 'Unable to save rule.');
      setBaseline(JSON.stringify(form));
      onDirtyChange?.(false);
      await onSaved(response.rule, profiles ? selectedGroup?.id || '' : form.groupId);
      if (!renderWorkspace) onOpenChange(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to save rule.');
    } finally {
      setPending(false);
    }
  };


  const deleteRule = async () => {
    if (!draft?.id || pending) return;
    setPending(true);
    try {
      const result = await browser.runtime.sendMessage({ type: 'deleteProxyRule', payload: { id: draft.id } });
      if (!result?.success) throw new Error(result?.error || 'Unable to update rules.');
      await onSaved();
      onOpenChange(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to update rules.');
    } finally {
      setConfirmDelete(false);
      setPending(false);
    }
  };

  const matchFields = <FieldGroup>
          <FieldGroup className={cn(renderWorkspace && profiles && 'grid gap-4 @xl/field-group:grid-cols-2')}>
          <Field>
            <FieldLabel htmlFor="rule-name">{t("Name")}</FieldLabel>
            <Input id="rule-name" autoFocus={!renderWorkspace && !!draft?.id && !form.capturedRequest} value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} />
          </Field>
          {profiles ? <Field>
            <FieldLabel htmlFor="rule-group">{t('Group')}</FieldLabel>
            <select id="rule-group" className={cn('h-9 w-full rounded-md border bg-background px-3 text-sm', renderWorkspace && 'h-8')} value={selectedGroup?.id || ''} disabled={!!profiles.find(profile => profile.id === draft?.groupId)?.scenario} onChange={(event) => setForm({ ...form, groupId: event.target.value })}>
              <option value="">{t('Ungrouped')}</option>
              {profiles.map((profile) => <option key={profile.id} value={profile.id}>{profile.name}</option>)}
            </select>
            <FieldDescription>{t('Group off pauses its rules without changing their switches.')}</FieldDescription>
            {groupPaused ? <p role="status" className="text-sm text-amber-700 dark:text-amber-400">{t('Group paused. This rule will not apply until the group is enabled.')}</p> : null}
          </Field> : null}
          </FieldGroup>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field>
              <FieldLabel htmlFor="rule-origins">{t("Page origins")}</FieldLabel>
              <Input id="rule-origins" value={form.origins} onChange={(event) => setForm({ ...form, origins: event.target.value })} placeholder={form.caseSensitive ? 'http://localhost:3000' : 'https://app.example.com or *'} />
              <FieldDescription>{t(form.caseSensitive ? 'Scenario scope uses loopback origins only. Wildcards are not allowed.' : 'Comma-separated origins. Use * only when every page should match.')}</FieldDescription>
            </Field>
            <Field>
              <FieldLabel htmlFor="rule-pattern">{t("Request URL pattern")}</FieldLabel>
              <Input id="rule-pattern" value={form.urlPattern} onChange={(event) => setForm({ ...form, urlPattern: event.target.value })} placeholder={form.caseSensitive ? 'http://localhost:3000/data' : '*://api.example.com/*'} />
              <FieldDescription>{t(form.caseSensitive ? 'Scenario URLs are exact and case-sensitive. Wildcards are not allowed.' : 'Use * as a wildcard. Matching is case-insensitive.')}</FieldDescription>
            </Field>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field>
              <FieldLabel htmlFor="rule-methods">{t("Methods")}</FieldLabel>
              <MultiSelectField id="rule-methods" label={t("Methods")} options={COMMON_METHODS} custom={form.caseSensitive ? undefined : 'method'}
                allLabel={t('All methods')} value={form.methods} onChange={methods => setForm({ ...form, methods })} />
            </Field>
            <Field>
              <FieldLabel htmlFor="rule-resources">{t("Resource types")}</FieldLabel>
              <MultiSelectField
                id="rule-resources"
                label={t("Resource types")}
                options={form.caseSensitive ? ['Fetch', 'XHR'] : RESOURCE_TYPES}
                value={form.resourceTypes}
                allLabel={t("All resource types")}
                onChange={(resourceTypes) => setForm({ ...form, resourceTypes })}
              />
              <FieldDescription>{form.caseSensitive ? "Fetch / XHR" : isFirefox ? t("Firefox reports Fetch and XMLHttpRequest together as XHR.") : t("Choose one or more CDP resource types; no selection matches all.")}</FieldDescription>
            </Field>
          </div>
</FieldGroup>;
  const actionFields = <FieldGroup>          <section aria-label={t("Actions")} className="flex flex-col gap-4">
            {renderWorkspace || (actions && actions.length > 1) ? <h3 className="text-base font-semibold">{t("Actions")}</h3> : null}
            {actions ? actions.map((action, index) => <section key={index} aria-label={t('Action {count}', { count: index + 1 })} className={cn('flex flex-col', renderWorkspace ? 'gap-4 rounded-lg border p-4' : 'gap-2 border-b pb-2 last:border-0')}>
              {!renderWorkspace && actions.length === 1 ? <Field>
                <FieldLabel>{t('Change type')}</FieldLabel>
                <Select value={Object.keys(ACTION_TEMPLATES).find((key) => ACTION_TEMPLATES[key][0].type === action.type)} onValueChange={(value) => {
                  if (value && ACTION_TEMPLATES[value]) setActions(structuredClone(ACTION_TEMPLATES[value]));
                }}>
                  <SelectTrigger className="w-full" aria-label={t('Change type')}><SelectValue>{t(isFirefox && action.type === 'mockResponse' ? 'Replace response body' : ACTION_LABELS[action.type])}</SelectValue></SelectTrigger>
                  <SelectContent><SelectGroup>{Object.keys(ACTION_TEMPLATES).map((key) => <SelectItem key={key} value={key}>{actionTemplateLabel(key, isFirefox)}</SelectItem>)}</SelectGroup></SelectContent>
                </Select>
              </Field> : null}
              {renderWorkspace || actions.length > 1 ? <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-sm font-medium">{index + 1}. {t(ACTION_LABELS[action.type])}</h4>
                {actions!.length > 1 ? <Button variant="ghost" size="sm" onClick={() => setActions(actions!.filter((_, i) => i !== index))}>{t('Remove action {count}', { count: index + 1 })}</Button> : null}
              </div> : null}
              <ActionFields action={action} onChange={(value) => setActions(actions!.map((item, i) => i === index ? value : item))} />
            </section>) : <Alert variant="destructive"><AlertDescription>{t("Invalid action structure. Correct it in Advanced JSON below.")}</AlertDescription></Alert>}
            <details open={renderWorkspace ? true : undefined}><summary className="cursor-pointer text-sm font-medium">{t("More actions")}</summary>
            <p className="my-2 text-xs text-muted-foreground">{t("Actions use engine precedence, not a general-purpose script sequence. A block or mock can prevent later effects.")}</p>
            <div className="flex flex-wrap items-center gap-2">
              <Select value={actionTemplate} onValueChange={(value) => { if (value && value in ACTION_TEMPLATES) setActionTemplate(value); }}>
                <SelectTrigger aria-label={t("Action to add")}><SelectValue>{actionTemplateLabel(actionTemplate, isFirefox)}</SelectValue></SelectTrigger>
                <SelectContent><SelectGroup>{Object.keys(ACTION_TEMPLATES).map((key) => <SelectItem key={key} value={key}>{actionTemplateLabel(key, isFirefox)}</SelectItem>)}</SelectGroup></SelectContent>
              </Select>
              <Button variant="outline" disabled={!actions} onClick={() => setActions([...(actions || []), ...structuredClone(ACTION_TEMPLATES[actionTemplate])])}>{t("Add action")}</Button>
            </div></details>
          </section>
          <details open={advancedJsonOpen} onToggle={(event) => setAdvancedJsonOpen(event.currentTarget.open)}><summary className="cursor-pointer text-sm font-medium">{t("Advanced JSON")}</summary>
          {replacesResponseBody ? (
            <Alert>
              <Info />
              <AlertTitle>{t("Firefox response replacement")}</AlertTitle>
              <AlertDescription> {t("Firefox still sends the request and preserves the server status. The JSON status value remains for portable Chrome rules and is ignored by Firefox.")} </AlertDescription>
            </Alert>
          ) : null}
          <Field data-invalid={!!error}>
            <FieldLabel htmlFor="rule-actions">{t("Action configuration (JSON)")}</FieldLabel>
            <CodeEditor
              id="rule-actions"
              label={t("Action configuration (JSON)")}
              value={form.actions}
              focusRequest={error === INVALID_ACTION_JSON ? actionJsonReveal : 0}
              onValueChange={(actions) => { setError(null); setForm({ ...form, actions }); }}
            />
            {error ? <FieldDescription className="text-destructive">{translateError(error)}</FieldDescription> : null}
            {!error ? <FieldDescription>{t("Compose multiple validated actions without executing arbitrary JavaScript.")}</FieldDescription> : null}
          </Field>
          </details>
</FieldGroup>;
  const testFields = <>
            <FieldGroup className="mt-4">
              <Field><FieldLabel>{t("Test page origin")}</FieldLabel><Input aria-label={t("Test page origin")} placeholder="https://app.example.com" value={testOrigin} onChange={(e) => setTestOrigin(e.target.value)} /></Field>
              <Field><FieldLabel>{t("Test request URL")}</FieldLabel><Input aria-label={t("Test request URL")} placeholder="https://api.example.com/users" value={testUrl} onChange={(e) => setTestUrl(e.target.value)} /></Field>
              <Field><FieldLabel>{t("Test method")}</FieldLabel><Input list="test-method-options" aria-label={t("Test method")} value={testMethod} onChange={(e) => setTestMethod(e.target.value.toUpperCase())} /><datalist id="test-method-options">{[...new Set([...COMMON_METHODS, ...form.methods])].map(method => <option key={method} value={method} />)}</datalist></Field>
              <Field><FieldLabel>{t("Test resource type")}</FieldLabel><Select value={testType} onValueChange={(value) => value && setTestType(value)}><SelectTrigger aria-label={t("Test resource type")}><SelectValue /></SelectTrigger><SelectContent><SelectGroup>{RESOURCE_TYPES.map((type) => <SelectItem key={type} value={type}>{type}</SelectItem>)}</SelectGroup></SelectContent></Select></Field>
              <Button variant="outline" onClick={testMatch}>{t("Test conditions")}</Button>
              {testResult ? <p role="status" className="text-sm">{testResult.split(' · ').map((reason) => translateError(reason)).join(' · ')}</p> : null}
              <FieldDescription>{t("Tests these conditions without sending a request.")}</FieldDescription>
            </FieldGroup>
          </>;
  const errorMessage = error ? <Alert variant="destructive"><AlertDescription>{translateError(error)}</AlertDescription></Alert> : null;
  const parts: RuleEditorParts = {
    groupPaused,
    name: form.name, enabled: form.enabled, dirty, pending,
    actionJsonReveal: error === INVALID_ACTION_JSON ? actionJsonReveal : 0,
    setEnabled: (enabled) => setForm({ ...form, enabled }),
    save: () => void save(), close: requestClose,
    matchFields, actionFields, testFields, errorMessage,
    debuggerHint: __TARGET__ === 'chrome' && form.enabled && !groupPaused && !!actions && needsProxy({ source: form.source === 'legacy-cors' && actions.length === 1 && actions[0].type === 'cors' ? 'legacy-cors' : 'user', match: { methods: form.methods }, actions }) ? t('Chrome shows a debugging banner on matching tabs while this rule is enabled, even with recording off.') : undefined,
  };
  return <>
    {renderWorkspace ? renderWorkspace(parts) :
      <Dialog open={!!draft} onOpenChange={(open) => { if (!open && !guide) requestClose(); }}>
        <DialogContent finalFocus={() => editOpener?.isConnected ? editOpener : true} className="flex max-h-[90dvh] flex-col overflow-hidden sm:max-w-2xl">
          <DialogHeader className="shrink-0 pr-6"><DialogTitle>{form.id ? t("Edit proxy rule") : t("Create proxy rule")}</DialogTitle><DialogDescription className="sr-only">{t("Save your change, then repeat the request on the page to check the result.")}</DialogDescription></DialogHeader>
          <div data-tour-editor={!!guide} className="flex min-h-0 flex-col gap-4 overflow-y-auto">
          {form.capturedRequest ? <>
            <p title={form.capturedRequest} className="line-clamp-2 break-all text-xs text-muted-foreground">{form.methods} {form.capturedRequest}</p>
            {actionFields}
            <details><summary className="cursor-pointer text-sm font-medium">{t('Request matching')}</summary>
              <p className="my-2 text-xs text-muted-foreground">{t('Matches the captured URL, including query parameters. Edit the pattern to change its scope.')}</p>
              {matchFields}
            </details>
          </> : <>{matchFields}{actionFields}</>}
          <details><summary className="cursor-pointer text-sm font-medium">{t("Test matching")}</summary>{testFields}</details>
          {errorMessage}
          </div>
          {parts.debuggerHint && !guide && <p className="text-xs text-muted-foreground">{parts.debuggerHint}</p>}
          {guide}
          <DialogFooter className="shrink-0 flex-row justify-end">
            {draft?.id && !guide && <Button className="mr-auto text-destructive" variant="ghost" disabled={pending} onClick={() => setConfirmDelete(true)}>{t("Delete rule")}</Button>}
            <Button variant="outline" disabled={pending} onClick={requestClose}>{t("Cancel")}</Button><Button data-tour-target={!!guide} disabled={pending} onClick={save}>{pending ? t("Saving…") : t("Save rule")}</Button></DialogFooter>
        </DialogContent>
      </Dialog>}
    {confirmDelete && <Dialog open onOpenChange={open => { if (!open && !pending) setConfirmDelete(false); }}><DialogContent>
      <DialogHeader><DialogTitle>{t("Delete proxy rule?")}</DialogTitle><DialogDescription>{t('Delete {name} and its unsaved edits? This cannot be undone.', { name: draft?.name || '' })}</DialogDescription></DialogHeader>
      <DialogFooter><Button variant="outline" disabled={pending} onClick={() => setConfirmDelete(false)}>{t("Cancel")}</Button><Button variant="destructive" disabled={pending} onClick={deleteRule}>{t("Delete rule")}</Button></DialogFooter>
    </DialogContent></Dialog>}
    <Dialog open={discard} onOpenChange={setDiscard}><DialogContent>
      <DialogHeader><DialogTitle>{t("Discard unsaved changes?")}</DialogTitle><DialogDescription>{t("Your edits have not been saved.")}</DialogDescription></DialogHeader>
      <DialogFooter><Button variant="outline" onClick={() => setDiscard(false)}>{t("Keep editing")}</Button><Button variant="destructive" onClick={() => { setDiscard(false); onDirtyChange?.(false); onOpenChange(false); }}>{t("Discard changes")}</Button></DialogFooter>
    </DialogContent></Dialog>
  </>;
}

export type RuleEditorParts = {
  name: string; enabled: boolean; dirty: boolean; pending: boolean; debuggerHint?: string; groupPaused: boolean;
  actionJsonReveal: number;
  setEnabled: (enabled: boolean) => void; save: () => void; close: () => void;
  matchFields: ReactNode; actionFields: ReactNode; testFields: ReactNode; errorMessage: ReactNode;
};

export function RuleDialog(props: Omit<React.ComponentProps<typeof RuleEditorForm>, 'renderWorkspace'>) {
  return <RuleEditorForm {...props} />;
}
