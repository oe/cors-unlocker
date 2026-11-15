import { useState } from 'react';
import browser from 'webextension-polyfill';
import { t } from '@/common/i18n';
import { BROWSER_TARGET } from '@/common/capabilities';
import { isProxyAppState, type IProxyAppState, type IProxyRule } from '@/common/proxy-state';
import { BINDING_ERROR, SCENARIO_ERROR, SCENARIO_MAX_BYTES, exportScenario, isLocalScenarioUrl, parseScenario, resolveScenario, scenarioCapabilityError, validateSharedScenario, type ScenarioPackage } from '@/common/scenario';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Switch } from '@/components/ui/switch';

const safeError = (error: unknown) => {
  const allowed = [SCENARIO_ERROR, BINDING_ERROR, 'Workspace changed. Preview the scenario again.', 'Scenario exceeds the current rule or group limit.'];
  return error instanceof Error && allowed.includes(error.message) ? error.message : 'Scenario operation failed. Reload and inspect the workspace before retrying.';
};
export function ScenarioDialog({ state, reload, initialGroup, close }: {
  state: IProxyAppState; reload: () => Promise<void>; initialGroup?: string; close: () => void;
}) {
  const [mode, setMode] = useState('import');
  const [groupId, setGroupId] = useState(initialGroup || state.profiles[0]?.id || '');
  const [pkg, setPkg] = useState<ScenarioPackage | null>(null);
  const [inputs, setInputs] = useState<Record<string, string>>({});
  const [preview, setPreview] = useState<{ rules: Omit<IProxyRule, 'id' | 'createdAt' | 'updatedAt'>[]; state: IProxyAppState } | null>(null);
  const [saved, setSaved] = useState<{ groupId: string; mapping: string[] } | null>(null);
  const [reviewed, setReviewed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const selected = state.profiles.find(p => !!p.scenario && p.id === (saved?.groupId || groupId));
  const capability = pkg ? scenarioCapabilityError(pkg) : undefined;
  const stale = preview && JSON.stringify(preview.state) !== JSON.stringify(state);
  const reset = () => { setPreview(null); setError(''); setNotice(''); setReviewed(false); setSaved(null); };
  const read = async (file?: File) => {
    reset(); setPkg(null); setInputs({});
    if (!file) return;
    try {
      if (file.size > SCENARIO_MAX_BYTES) throw new Error(SCENARIO_ERROR);
      const parsed = parseScenario(await file.text());
      setPkg(parsed); setInputs(Object.fromEntries(parsed.bindings.map(b => [b.key, b.default ?? ''])));
    } catch { setError(SCENARIO_ERROR); }
  };
  const updatePackage = (key: 'name' | 'purpose' | 'prerequisites' | 'steps' | 'expected', text: string) => {
    if (pkg) setPkg({ ...pkg, [key]: ['name', 'purpose'].includes(key) ? text : text.split('\n').filter(Boolean) });
    setReviewed(false); setError('');
  };
  const buildExport = () => {
    reset(); setInputs({}); setPkg(null);
    try { setPkg(exportScenario(state, groupId)); } catch { setError(SCENARIO_ERROR); }
  };
  const download = () => {
    if (!pkg || !reviewed) return;
    try {
      const text = JSON.stringify(validateSharedScenario(pkg), null, 2);
      const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
      const anchor = document.createElement('a'); anchor.href = url; anchor.download = 'wireflip-scenario.json'; anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setNotice('Scenario downloaded. Original content and local addresses are not included.');
    } catch (e) { setError(safeError(e)); }
  };
  const write = async (payload: unknown) => {
    const response = await browser.runtime.sendMessage({ type: 'proxyStateOperation', payload });
    if (!isProxyAppState(response?.state)) throw new Error(response?.error || 'Scenario operation failed.');
    await reload(); return response.state;
  };
  const save = async () => {
    if (!pkg || !preview || stale || busy) return;
    setBusy(true); setError('');
    try {
      const next = await write({ kind: 'importScenario', scenario: pkg, bindings: inputs, expectedState: preview.state });
      const group = next.profiles[next.profiles.length - 1];
      setSaved({ groupId: group.id, mapping: pkg.rules.map((r, i) => `${r.ref} → ${group.ruleIds[i]}`) });
      setNotice('Saved as a paused new group. No requests are changed until you explicitly enable it.');
      setPreview(null);
    } catch (e) { setError(safeError(e)); }
    finally { setBusy(false); }
  };
  const groupAction = async (action: 'enable' | 'pause' | 'delete') => {
    if (!selected || busy) return;
    setBusy(true); setError('');
    try {
      if (action === 'enable') {
        const groupRules = state.rules.filter(r => selected.ruleIds.includes(r.id));
        if (!groupRules.length || groupRules.some(r => !isLocalScenarioUrl(r.match.urlPattern)
          || r.match.initiatorOrigins.some(origin => !isLocalScenarioUrl(origin, true))
          || r.actions.some(a => a.type === 'redirect' && !isLocalScenarioUrl(a.url)))) throw new Error(BINDING_ERROR);
        if (BROWSER_TARGET === 'firefox' && groupRules.some(r => r.actions.some(a => ['mockResponse', 'networkFailure'].includes(a.type)))) throw new Error(SCENARIO_ERROR);
      }
      await write(action === 'delete' ? { kind: 'deleteScenario', id: selected.id, expectedState: state } : { kind: 'updateGroup', id: selected.id, enabled: action === 'enable' });
      setNotice(action === 'delete' ? 'Group and its rules deleted. Other rules are unchanged.' : action === 'pause' ? 'Group paused. Verify a fresh upstream response to confirm recovery.' : 'Group enabled. Browser preparation is asynchronous; verify the actual response before reporting ready.');
      if (action === 'delete') { setSaved(null); setGroupId(''); }
    } catch (e) { setError(safeError(e)); }
    finally { setBusy(false); }
  };
  return <Dialog open onOpenChange={open => { if (!open && !busy) close(); }}>
    <DialogContent className="flex max-h-[90dvh] flex-col sm:max-w-3xl">
      <DialogHeader><DialogTitle>{t('Scenario packages')}</DialogTitle><DialogDescription>{t('Share one rule group as reviewable data. Imports are paused and local-only; full workspace backup stays separate.')}</DialogDescription></DialogHeader>
      <Tabs value={mode} onValueChange={value => { if (value) { setMode(value); setPkg(null); reset(); } }}><TabsList><TabsTrigger value="import">{t('Import scenario')}</TabsTrigger><TabsTrigger value="export">{t('Export scenario')}</TabsTrigger></TabsList></Tabs>
      <div className="flex min-h-0 flex-col gap-4 overflow-y-auto px-1 pb-2">
        {error ? <Alert role="alert"><AlertDescription>{t(error)}</AlertDescription></Alert> : null}
        {notice ? <Alert role="status"><AlertDescription>{t(notice)}</AlertDescription></Alert> : null}
        {mode === 'export' || (!pkg && state.profiles.some(p => p.scenario)) ? <FieldGroup><Field><FieldLabel htmlFor="scenario-group">{t(mode === 'export' ? 'Selected rule group' : 'Saved scenarios')}</FieldLabel>
          <select id="scenario-group" className="h-9 w-full rounded-md border bg-background px-2" value={groupId} disabled={busy} onChange={e => { setGroupId(e.target.value); setPkg(null); reset(); }}>
            <option value="">{t('Choose a group')}</option>{state.profiles.filter(p => mode === 'export' || p.scenario).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select></Field></FieldGroup> : null}
        {mode === 'import' ? <FieldGroup><Field><FieldLabel htmlFor="scenario-file">{t('Scenario JSON file')}</FieldLabel><Input id="scenario-file" type="file" accept=".json,application/json" disabled={busy} onChange={e => { void read(e.target.files?.[0]); e.target.value = ''; }} /></Field></FieldGroup> :
          <><p className="text-sm text-muted-foreground">{t('Original names, URLs, query strings, headers, bodies, ownership and history are never copied. Replace missing content with synthetic data; no automatic PII detector is claimed.')}</p><Button variant="outline" disabled={!groupId || busy} onClick={buildExport}>{t('Prepare shared preview')}</Button></>}
        {pkg ? <>
          <p className="text-sm">{t('Browser requirements')}: {pkg.requirements.join(', ')} · {t('Loopback only')}</p>
          {capability ? <Alert role="alert"><AlertDescription>{t(capability)}</AlertDescription></Alert> : null}
          {mode === 'export' ? <FieldGroup>
            {(['name', 'purpose', 'prerequisites', 'steps', 'expected'] as const).map(key => <Field key={key}><FieldLabel htmlFor={`scenario-${key}`}>{t({ name: 'Scenario name', purpose: 'Purpose', prerequisites: 'Prerequisites', steps: 'Reproduction steps', expected: 'Expected results' }[key])}</FieldLabel>
              <Textarea id={`scenario-${key}`} maxLength={key === 'name' ? 60 : 1600} value={Array.isArray(pkg[key]) ? (pkg[key] as string[]).join('\n') : pkg[key] as string} onChange={e => updatePackage(key, e.target.value)} /></Field>)}
            <p className="text-sm text-muted-foreground">{t('Only write public instructions here. Arbitrary personal data cannot be detected automatically. Missing bindings remain explicit in the shared file.')}</p>
          </FieldGroup> : <>
            <h3 className="font-semibold">{pkg.name}</h3><p className="whitespace-pre-wrap break-words">{pkg.purpose}</p>
            {(['prerequisites', 'steps', 'expected'] as const).map(key => <section key={key}><h4 className="font-medium">{t({ prerequisites: 'Prerequisites', steps: 'Reproduction steps', expected: 'Expected results' }[key])}</h4><ol className="list-decimal pl-5">{pkg[key].map((line, i) => <li key={i} className="whitespace-pre-wrap break-words">{line}</li>)}</ol></section>)}
            <FieldGroup>{pkg.bindings.map(binding => <Field key={binding.key}><FieldLabel htmlFor={`scenario-${binding.key}`}>{binding.key} · {t(binding.kind === 'origin' ? 'Local page origin' : binding.kind === 'url' ? 'Exact local request URL' : binding.kind === 'body' ? 'Synthetic response body' : binding.kind === 'headers' ? 'Synthetic headers JSON' : 'Header names JSON')}</FieldLabel>
              <Textarea id={`scenario-${binding.key}`} value={inputs[binding.key] || ''} maxLength={binding.kind === 'body' ? 16384 : 4096} disabled={busy || !!saved} onChange={e => { setInputs({ ...inputs, [binding.key]: e.target.value }); setPreview(null); setError(''); }} /></Field>)}</FieldGroup>
          </>}
          {mode === 'export' ? <>
            <FieldGroup>{pkg.bindings.filter(b => ['body','headers','headerNames'].includes(b.kind)).map(binding => <Field key={binding.key}><FieldLabel htmlFor={`shared-${binding.key}`}>{t('Shared synthetic default')} · {binding.key} · {binding.kind}</FieldLabel><Textarea id={`shared-${binding.key}`} maxLength={binding.kind === 'body' ? 16384 : 4096} value={binding.default || ''} onChange={e => { setReviewed(false); setPkg({...pkg,bindings:pkg.bindings.map(b => b.key === binding.key ? {...b,default:e.target.value || undefined} : b)}); }} /></Field>)}</FieldGroup>
            <p className="text-sm text-muted-foreground">{t('Optional defaults must be newly authored synthetic data. Original content is never prefilled. Headers allow Content-Type, Cache-Control and non-sensitive X- names only; bodies are JSON or plain text for Fetch/XHR.')}</p>
            <details open><summary>{t('Shared JSON preview')}</summary><pre className="max-h-64 overflow-auto whitespace-pre-wrap break-all rounded-md border p-3 text-xs" data-scenario-shared>{JSON.stringify(pkg, null, 2)}</pre></details>
            <div className="flex items-center gap-3"><Switch checked={reviewed} onCheckedChange={setReviewed} aria-label={t('I reviewed the shared content')} /><span>{t('I reviewed the shared content')}</span></div>
            <Button disabled={!reviewed || busy} onClick={download}>{t('Download scenario')}</Button>
          </> : !saved ? <>
            <Button variant="outline" disabled={!!capability || busy} onClick={() => { try { setPreview({ rules: resolveScenario(pkg, inputs), state: structuredClone(state) }); setError(''); } catch (e) { setPreview(null); setError(safeError(e)); } }}>{t('Preview local changes')}</Button>
            {preview ? <><p>{t('Adds {count} new rules in one paused group. Existing rules and settings are retained.', { count: preview.rules.length })}</p><pre className="max-h-64 overflow-auto whitespace-pre-wrap break-all rounded-md border p-3 text-xs" data-scenario-bound>{JSON.stringify(preview.rules, null, 2)}</pre>
              {stale ? <Alert role="alert"><AlertDescription>{t('Workspace changed. Preview the scenario again.')}</AlertDescription></Alert> : null}
              <Button disabled={!!stale || busy} onClick={() => void save()}>{t('Save paused scenario')}</Button></> : null}
          </> : <><p>{t('New rule mapping')}</p><pre className="overflow-auto whitespace-pre-wrap break-all text-xs">{saved.mapping.join('\n')}</pre></>}
        </> : null}
        {mode === 'import' && selected ? <section className="flex flex-col gap-2 rounded-md border p-3"><h3 className="font-medium">{selected.name} · {t(selected.enabled ? 'Enabled' : 'Group paused')}</h3>
          <details><summary>{t('Preview local changes')}</summary><pre className="max-h-64 overflow-auto whitespace-pre-wrap break-all text-xs">{JSON.stringify(state.rules.filter(r => selected.ruleIds.includes(r.id)), null, 2)}</pre></details>
          {!saved ? <><p>{t('New rule mapping')}</p><pre className="overflow-auto whitespace-pre-wrap break-all text-xs">{Object.entries(selected.scenario?.ruleRefs || {}).map(([ref,id]) => `${ref} → ${id}`).join('\n')}</pre></> : null}
          <p className="text-sm text-muted-foreground">{t('Enabled rules affect all matching local tabs. Pausing stops this group; deleting here removes its rules too.')}</p>
          <div className="flex flex-wrap gap-2"><Button disabled={busy || selected.enabled} onClick={() => void groupAction('enable')}>{t('Enable selected scenario')}</Button><Button variant="outline" disabled={busy || !selected.enabled} onClick={() => void groupAction('pause')}>{t('Stop scenario')}</Button>
            <Button variant="outline" disabled={busy} onClick={() => { if (confirm(t('Delete this group and all its rules?'))) void groupAction('delete'); }}>{t('Delete scenario and rules')}</Button></div>
        </section> : null}
      </div>
    </DialogContent>
  </Dialog>;
}
