import { test, expect, chromium, type BrowserContext, type Page } from '@playwright/test';
import { mkdtempSync, readFileSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { ScenarioPackage } from '../../src/common/scenario';
import { messages } from '../../src/common/locales';

test.setTimeout(240000);
const extension = 'chrome-extension://knhlkjdfmgkmelcjfnbbhpphkmjjacng/src/options/index.html';
const origin = 'http://127.0.0.1:3000';
const output = process.env.SCENARIO_EVIDENCE_DIR || path.join(tmpdir(), 'wireflip-scenario-evidence');
mkdirSync(output, {recursive:true});
async function launch(): Promise<{context: BrowserContext; control: Page; profile: string}> {
  const profile = mkdtempSync(path.join(tmpdir(), 'wireflip-scenario-profile-'));
  const extensionPath = path.resolve('dist/chrome');
  const context = await chromium.launchPersistentContext(profile, {headless: process.env.WIREFLIP_HEADLESS === '1', executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
    args: [`--disable-extensions-except=${extensionPath}`,`--load-extension=${extensionPath}`]});
  const control = await context.newPage(); await control.goto(extension);
  return {context, control, profile};
}
async function state(control: Page) { return control.evaluate(async () => (await chrome.storage.local.get('proxyAppState')).proxyAppState); }
async function operation(control: Page, payload: unknown) { return control.evaluate(payload => chrome.runtime.sendMessage({type:'proxyStateOperation',payload}), payload); }
async function open(control: Page) { await control.getByRole('button',{name:'Scenario packages',exact:true}).click(); }
async function importUI(control: Page, pkg: ScenarioPackage, filename: string, values: Record<string,string>) {
  await open(control);
  await control.locator('#scenario-file').setInputFiles({name:filename,mimeType:'application/json',buffer:Buffer.from(JSON.stringify(pkg))});
  for (const [key,value] of Object.entries(values)) await control.locator('#scenario-'+key).fill(value);
  await control.getByRole('button',{name:'Preview local changes',exact:true}).click();
  await expect(control.locator('[data-scenario-bound]')).toBeVisible();
  await control.getByRole('button',{name:'Save paused scenario',exact:true}).click();
  await expect(control.getByRole('status')).toContainText('Saved as a paused new group');
}
async function exportUI(control: Page, pkg: ScenarioPackage, groupId: string, canary: string) {
  await control.getByRole('tab',{name:'Export scenario',exact:true}).click();
  await control.locator('#scenario-group').selectOption(groupId);
  await control.getByRole('button',{name:'Prepare shared preview'}).click();
  for (const key of ['name','purpose','prerequisites','steps','expected'] as const) await control.locator('#scenario-'+key).fill(Array.isArray(pkg[key]) ? (pkg[key] as string[]).join('\n') : pkg[key] as string);
  for (const b of pkg.bindings) if (b.default !== undefined) await control.locator('#shared-'+b.key).fill(b.default);
  expect(await control.locator('[data-scenario-shared]').innerText()).not.toContain(canary);
  await control.getByRole('switch',{name:'I reviewed the shared content',exact:true}).click();
  const downloading = control.waitForEvent('download'); await control.getByRole('button',{name:'Download scenario',exact:true}).click();
  const download = await downloading; const filename = path.join(output, pkg.name.replaceAll(' ','-')+'.json'); await download.saveAs(filename);
  const text = readFileSync(filename,'utf8'); expect(text).not.toContain(canary); return JSON.parse(text) as ScenarioPackage;
}
async function request(page: Page, endpoint: string, timeout = 4000) {
  return page.evaluate(async ({endpoint,timeout}) => {
    const abort = new AbortController(); const timer = setTimeout(() => abort.abort(),timeout);
    try { const response = await fetch(endpoint,{cache:'no-store',signal:abort.signal}); return {status:response.status,body:await response.text(),error:''}; }
    catch(e) { return {status:0,body:'',error:e instanceof Error ? e.name : 'unknown'}; }
    finally { clearTimeout(timer); }
  }, {endpoint:origin+'/scenario-api/'+endpoint,timeout});
}

test('exports selected groups to another clean profile, reproduces distinct HTTP faults, then restores fresh data', async () => {
  const sender = await launch(), receiver = await launch();
  const canary = 'SYNTHETIC_CANARY_81fc'; const logs: string[] = [];
  for (const holder of [sender,receiver]) holder.context.on('console',message => logs.push(message.text()));
  const app = await receiver.context.newPage(), peer = await receiver.context.newPage(), unrelated = await receiver.context.newPage();
  const errors: string[] = []; for (const page of [receiver.control,app,peer,unrelated]) page.on('pageerror',e => errors.push(e.message));
  try {
    await app.goto(origin+'/scenarios/'); await peer.goto(origin+'/scenarios/'); await unrelated.goto('http://localhost:3000/scenarios/');
    // A pre-existing receiver rule/settings must survive every import/stop/delete.
    await operation(receiver.control,{kind:'createGroup',name:'Existing local work'});
    const existing = await state(receiver.control);
    await operation(receiver.control,{kind:'add',groupId:existing.profiles[0].id,input:{name:'Existing disabled rule',source:'user',enabled:false,match:{initiatorOrigins:[origin],urlPattern:origin+'/untouched'},actions:[{type:'block'}]}});
    const baseline = await state(receiver.control);
    const results: unknown[] = [];
    for (const [file,paths] of [['stale-200',{b2:'data'}],['http-and-network-failure',{b2:'http',b5:'network'}],['slow-then-recover',{b2:'slow'}]] as const) {
      const pkg = JSON.parse(readFileSync(path.resolve('../../examples/scenarios/'+file+'.json'),'utf8')) as ScenarioPackage;
      const values: Record<string,string> = {b1:origin}; for(const [key,endpoint] of Object.entries(paths)) values[key]=origin+'/scenario-api/'+endpoint;
      await importUI(sender.control,pkg,file+'.json',values);
      const source = await state(sender.control); const group = source.profiles.at(-1);
      // Source arbitrary names must not cross JSON preview/download channels.
      await operation(sender.control,{kind:'updateGroup',id:group.id,name:canary});
      const shared = await exportUI(sender.control,pkg,group.id,canary);
      await sender.control.getByRole('button',{name:'Close',exact:true}).click();
      await importUI(receiver.control,shared,'received.json',values);
      const paused = await state(receiver.control); expect(paused.profiles.at(-1).enabled).toBe(false);
      expect(paused.rules[0]).toEqual(baseline.rules[0]); expect(paused.settings).toEqual(baseline.settings);
      const endpoint = Object.values(paths)[0]; expect((await request(app,endpoint)).status).toBe(200);
      expect(JSON.parse((await request(app,endpoint)).body).updatedAt).toBeGreaterThan(946684800000);
      await receiver.control.getByRole('button',{name:'Enable selected scenario',exact:true}).click();
      if (file === 'stale-200') {
        await expect.poll(async () => JSON.parse((await request(app,'data')).body).updatedAt).toBe(946684800000);
        expect(JSON.parse((await request(peer,'data')).body).updatedAt).toBe(946684800000);
        expect(JSON.parse((await request(unrelated,'data')).body).updatedAt).toBeGreaterThan(946684800000);
        await app.getByRole('button',{name:'Fetch data',exact:true}).click(); await expect(app.locator('#result')).toContainText('stale data');
        // Exact query and case must not broaden the bound URL.
        expect((await request(app,'Data')).status).toBe(404);
        expect((await request(app,'data?sample=1')).body).not.toContain('946684800000');
        await app.reload(); await expect.poll(async () => JSON.parse((await request(app,'data')).body).updatedAt).toBe(946684800000);
        await app.getByRole('button',{name:'Fetch data',exact:true}).click(); await expect(app.locator('#result')).toContainText('stale data');
      } else if (file === 'http-and-network-failure') {
        await expect.poll(async () => (await request(app,'http')).status).toBe(503);
        await expect.poll(async () => (await request(app,'network')).status).toBe(0);
        await app.getByRole('button',{name:'Probe HTTP',exact:true}).click(); await expect(app.locator('#result')).toContainText('HTTP 503');
        await app.getByRole('button',{name:'Probe network',exact:true}).click(); await expect(app.locator('#result')).toContainText('Network failure');
      } else {
        await expect.poll(async () => (await request(app,'slow',400)).error).toBe('AbortError');
        await app.getByRole('button',{name:'Probe slow',exact:true}).click(); await expect(app.locator('#result')).toContainText('Client timeout');
      }
      await receiver.control.bringToFront();
      await receiver.control.screenshot({timeout: 15000, path:path.join(output,file+'-imported.png')});
      await receiver.control.getByRole('button',{name:'Stop scenario',exact:true}).click();
      await expect.poll(async () => (await request(app,endpoint,400)).status).toBe(200);
      const a = JSON.parse((await request(app,'data')).body), b = JSON.parse((await request(app,'data')).body); expect(b.updatedAt).toBeGreaterThan(a.updatedAt);
      await app.getByRole('button',{name:'Recovery · fetch new data',exact:true}).click(); await expect(app.locator('#result')).toContainText('recovered');
      receiver.control.once('dialog',dialog => dialog.accept()); await receiver.control.getByRole('button',{name:'Delete scenario and rules',exact:true}).click();
      await expect(receiver.control.getByRole('status')).toContainText('Group and its rules deleted');
      const after = await state(receiver.control); expect(after.rules).toEqual(baseline.rules); expect(after.profiles).toEqual(baseline.profiles);
      await receiver.control.getByRole('button',{name:'Close',exact:true}).click();
      await operation(sender.control,{kind:'deleteScenario',id:group.id,expectedState:await state(sender.control)});
      results.push({file,exportDownload:'passed',secondProfileImport:'passed',paused:'passed',actualResponse:'passed',recovery:'passed'});
    }
    expect(logs.join('\n')).not.toContain(canary); expect(errors).toEqual([]);
    await receiver.control.setViewportSize({width:390,height:844}); await open(receiver.control); await receiver.control.screenshot({path:path.join(output,'scenario-mobile.png')});
    expect(await receiver.control.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    for (const locale of ['en','zh-CN','ko','ja','fr','es']) {
      await receiver.control.evaluate(locale => chrome.storage.local.set({uiLanguage:locale}), locale);
      await expect(receiver.control.locator('html')).toHaveAttribute('lang',locale);
      await expect(receiver.control.getByRole('heading',{name:messages['Scenario packages'][locale],exact:true})).toBeVisible();
      expect(await receiver.control.locator('[data-slot=dialog-content]').evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
      await receiver.control.screenshot({path:path.join(output,'scenario-'+locale+'-mobile.png')});
    }
    writeFileSync(path.join(output,'results.json'),JSON.stringify({results,consoleErrors:errors,canary:'absent from shared files and console'},null,2));
  } finally { await sender.context.close(); await receiver.context.close(); rmSync(sender.profile,{recursive:true,force:true}); rmSync(receiver.profile,{recursive:true,force:true}); }
});

test('keeps exact scope while editing and rejects a stale scenario deletion through the ordinary workspace', async () => {
  const holder = await launch(); const control = holder.control;
  try {
    const pkg = JSON.parse(readFileSync(path.resolve('../../examples/scenarios/slow-then-recover.json'),'utf8')) as ScenarioPackage;
    await importUI(control,pkg,'slow.json',{b1:origin,b2:origin+'/scenario-api/slow'});
    await control.getByRole('button',{name:'Close',exact:true}).click();
    const initial = await state(control); const group = initial.profiles[0];
    await control.getByRole('button',{name:'Edit Scenario r1',exact:true}).click();
    await expect(control.getByText('Scenario URLs are exact and case-sensitive. Wildcards are not allowed.',{exact:true})).toBeVisible();
    await control.locator('#rule-name').fill('Renamed scenario rule'); await control.getByRole('button',{name:'Save rule',exact:true}).click();
    await expect.poll(async () => (await state(control)).rules[0].name).toBe('Renamed scenario rule');
    expect((await state(control)).rules[0].match.caseSensitive).toBe(true);
    await control.screenshot({path:path.join(output,'scenario-editor-exact-scope.png')});
    await control.getByRole('button',{name:'Delete group '+group.name,exact:true}).click();
    const confirm = control.getByRole('dialog'); await expect(confirm).toContainText('Delete this group and all its rules?');
    await operation(control,{kind:'config',config:{debugMode:true}});
    await confirm.getByRole('button',{name:'Delete group',exact:true}).click();
    await expect(confirm).toContainText('Workspace changed. Preview the scenario again.');
    expect((await state(control)).rules).toHaveLength(1);
    await confirm.getByRole('button',{name:'Cancel',exact:true}).click();
    await control.getByRole('button',{name:'Delete group '+group.name,exact:true}).click();
    await control.getByRole('dialog').getByRole('button',{name:'Delete group',exact:true}).click();
    await expect.poll(async () => (await state(control)).rules.length).toBe(0);
    expect((await state(control)).settings.debugMode).toBe(true);
  } finally { await holder.context.close(); rmSync(holder.profile,{recursive:true,force:true}); }
});
