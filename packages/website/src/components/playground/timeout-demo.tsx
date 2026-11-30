import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Clock3, Folder, RotateCcw } from 'lucide-react';
import type { InterceptSession } from 'wireflip';

const endpoint = '/playground/projects.json';
const storageKey = 'wireflip:timeout-demo-rule';
const deadline = 1500;
const delay = 3500;

type View =
  | { kind: 'loading' }
  | { kind: 'projects'; projects: string[]; status: number; elapsed: number }
  | { kind: 'timeout'; elapsed: number }
  | { kind: 'error'; message: string };

async function loadProjects(previewDelay = false): Promise<View> {
  const controller = new AbortController();
  const start = performance.now();
  let timer: number | undefined;
  const stop = window.setTimeout(() => controller.abort(), deadline);
  try {
    // The extension delays the network request. The installation-free preview holds
    // delivery to the app, using the same deadline and the same real JSON response.
    const delivery = previewDelay ? new Promise<void>((resolve, reject) => {
      timer = window.setTimeout(resolve, delay);
      controller.signal.addEventListener('abort', () => reject(controller.signal.reason), { once: true });
    }) : Promise.resolve();
    const read = async () => {
      const response = await fetch(endpoint, { signal: controller.signal, cache: 'no-store' });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();
      if (!Array.isArray(data.projects) || !data.projects.every((p: unknown) => typeof p === 'string')) throw new Error('Unexpected projects response');
      return { projects: data.projects as string[], status: response.status };
    };
    const [result] = await Promise.all([read(), delivery]);
    return { kind: 'projects', ...result, elapsed: Math.round(performance.now() - start) };
  } catch (error) {
    if (controller.signal.aborted) return { kind: 'timeout', elapsed: Math.round(performance.now() - start) };
    return { kind: 'error', message: error instanceof Error ? error.message : 'Request failed' };
  } finally {
    window.clearTimeout(stop);
    window.clearTimeout(timer);
  }
}

export default function TimeoutDemo({ session, connecting }: { session: InterceptSession | null; connecting: boolean }) {
  const [view, setView] = useState<View>({ kind: 'loading' });
  const [ruleId, setRuleId] = useState('');
  type RulePhase = 'unknown' | 'disabled' | 'paused' | 'preparing' | 'ready';
  const [phase, setPhase] = useState<RulePhase>('unknown');
  const previousRule = useRef('');
  const [preview, setPreview] = useState(false);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [restored, setRestored] = useState(false);
  const canActivate = session?.capabilities.ruleActivation && session.capabilities.ruleManagement;
  const active = preview || (!!ruleId && phase !== 'disabled' && phase !== 'paused');
  const requestVersion = useRef(0);

  function remember(id: string) {
    setRuleId(id);
    try {
      if (id) localStorage.setItem(storageKey, id);
      else localStorage.removeItem(storageKey);
    } catch { /* Recovery still works in the current page. */ }
  }

  useEffect(() => {
    let live = true;
    const refresh = async () => {
      const current = ++requestVersion.current;
      const next = await loadProjects();
      if (live && current === requestVersion.current) setView(next);
    };
    try { setRuleId(localStorage.getItem(storageKey) || ''); } catch { /* Optional storage */ }
    void refresh();
    const onStorage = (event: StorageEvent) => {
      if (event.key !== storageKey && event.key !== null) return;
      previousRule.current = '';
      setPhase('unknown');
      setRuleId(event.newValue || '');
      setPreview(false);
      setRestored(false);
      setView({ kind: 'loading' });
      void refresh();
    };
    window.addEventListener('storage', onStorage);
    return () => { live = false; window.removeEventListener('storage', onStorage); };
  }, []);

  useEffect(() => {
    if (!session || !ruleId || busy) return;
    let live = true;
    let revision = 0;
    const sync = async () => {
      const current = ++revision;
      try {
        const { rule } = await session.getStatus({ ruleId });
        if (!live || current !== revision) return;
        if (rule === undefined) { setPhase('unknown'); return; }
        const next: RulePhase = rule?.groupPaused ? 'paused' : !rule?.enabled ? 'disabled' : rule.ready ? 'ready' : 'preparing';
        const signature = ruleId + ':' + (rule === null ? 'removed' : next);
        if (signature === previousRule.current) return;
        previousRule.current = signature;
        setPhase(next);
        const version = ++requestVersion.current;
        const projects = await loadProjects();
        if (live && version === requestVersion.current) {
          setView(projects);
          setRestored((next === 'disabled' || next === 'paused') && projects.kind === 'projects');
          if (rule === null) remember('');
        }
      } catch {
        if (live && current === revision) { previousRule.current = ''; setPhase('unknown'); }
      }
    };
    void sync();
    const onVisible = () => { if (!document.hidden) void sync(); };
    window.addEventListener('focus', sync);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      live = false;
      window.removeEventListener('focus', sync);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [ruleId, session, busy]);

  async function run(useExtension = false, remove = false) {
    ++requestVersion.current;
    setError('');
    setRestored(false);
    let expectTimeout = false;
    try {
      if (active || remove) {
        if (ruleId) {
          if (!session) throw new Error('Reconnect Wireflip to remove the demo rule, or remove it in the extension.');
          setBusy('Confirm removal in Wireflip…');
          const result = await session.deleteRule(ruleId);
          if (!result.deleted) throw new Error('The rule is still active. Try restoring again.');
          previousRule.current = '';
          remember('');
          setPhase('unknown');
        }
        setPreview(false);
      } else if (view.kind === 'projects' || (ruleId && phase === 'disabled')) {
        if ((useExtension || ruleId) && canActivate && session) {
          setBusy('Confirm the delay in Wireflip…');
          const rule = ruleId ? await session.enableRule(ruleId) : await session.requestRule({
            name: 'Playground · Projects timeout',
            urlPattern: new URL(endpoint, location.href).href,
            methods: ['GET'],
            actions: [{ type: 'delay', milliseconds: delay }],
          });
          setPhase(rule.ready ? 'ready' : 'preparing');
          previousRule.current = rule.id + ':' + (rule.ready ? 'ready' : 'preparing');
          remember(rule.id);
          if (!rule.ready) throw new Error(rule.error || 'The delay is not ready. Restore the demo and try again.');
        } else setPreview(true);
        expectTimeout = true;
      }
      setBusy(expectTimeout ? 'Waiting for projects…' : 'Loading projects…');
      setView({ kind: 'loading' });
      const next = await loadProjects(expectTimeout && !useExtension && !ruleId);
      setView(next);
      if ((active || remove) && next.kind === 'projects') setRestored(true);
      if (expectTimeout && next.kind === 'projects') setError('The request finished before the deadline. Restore the demo and try again.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Wireflip could not complete the change.');
    } finally { setBusy(''); }
  }

  return <section className="surface grid overflow-hidden md:grid-cols-[1fr_1fr]" aria-label="API timeout demo">
    <div className="flex flex-col items-start gap-4 p-5 sm:p-8">
      <h2 className="text-2xl font-semibold tracking-tight">Make the projects API time out</h2>
      <p className="max-w-md text-sm leading-6 text-neutral-600">Delay the response by {delay / 1000} seconds. The project list gives up after {deadline / 1000} seconds.</p>
      <button className="button-primary focus-ring disabled:opacity-60" disabled={!!busy || (!!ruleId && (connecting || !session || phase === 'paused')) || view.kind === 'loading'} onClick={() => void run()}>
        {active ? <RotateCcw size={16}/> : <Clock3 size={16}/>}
        {busy || (phase === 'paused' && ruleId ? 'Group paused' : phase === 'disabled' && ruleId ? 'Simulate timeout again' : active ? 'Restore projects' : view.kind === 'timeout' || view.kind === 'error' ? 'Retry loading projects' : 'Simulate timeout')}
      </button>
      <p className="text-xs leading-5 text-neutral-600">{ruleId ? !session ? 'Reconnect Wireflip to manage the saved demo rule.' : {
        ready: 'Live extension rule · Wireflip may ask you to confirm removal.',
        disabled: 'The demo rule is disabled.',
        paused: 'The demo rule’s group is paused. Enable the group in Wireflip to run it.',
        preparing: 'The demo rule is enabled but not ready. Check it in Wireflip or restore the demo.',
        unknown: 'Checking the saved demo rule. You can also manage it in Wireflip.',
      }[phase] : 'Page preview · Only this page delays the sample response.'}</p>
      {ruleId && session && !busy && (phase === 'disabled' || phase === 'paused') && <button className="focus-ring text-sm text-blue-700 underline" onClick={() => void run(false, true)}>Remove demo rule</button>}
      {canActivate && !ruleId && !active && !busy && view.kind === 'projects' && <button className="focus-ring text-sm text-blue-700 underline" onClick={() => void run(true)}>Try with a real Wireflip rule</button>}
      {restored && !connecting && !canActivate && <a className="focus-ring text-sm text-blue-700 underline" href="/docs/#install">Use Wireflip on your own site →</a>}
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    </div>
    <div className="border-t border-neutral-200 bg-neutral-50 p-5 sm:p-8 md:border-l md:border-t-0" aria-live="polite">
      <h3 className="font-semibold">Sample projects</h3>
      {view.kind === 'projects' ? <><ul className="mt-4 grid gap-2">{view.projects.map(project => <li key={project} className="flex items-center gap-3 rounded-lg border border-neutral-200 bg-white px-3 py-2 text-sm"><Folder size={16} className="text-blue-600"/>{project}</li>)}</ul>
        <p className="mt-3 flex items-center gap-2 text-xs text-emerald-800"><CheckCircle2 size={14}/>{restored ? 'Restored' : 'Loaded'} · HTTP {view.status} · {view.elapsed} ms</p></> :
       view.kind === 'timeout' ? <div className="mt-4 rounded-lg border border-amber-300 bg-amber-50 p-4"><p className="font-semibold text-amber-900">Projects timed out</p><p className="mt-1 text-sm text-amber-900">The app stopped waiting after {(view.elapsed / 1000).toFixed(1)} seconds.</p></div> :
       <p className="mt-4 text-sm text-neutral-600">{view.kind === 'error' ? 'Could not load projects: ' + view.message : 'Loading projects…'}</p>}
    </div>
  </section>;
}
