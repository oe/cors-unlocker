"""Native Firefox scenario acceptance; reuse the isolated add-on/HTTP harness.

Run with the same FIREFOX_BINARY, GECKODRIVER and isolated MOZ_APP_DATA /
MOZ_LOCAL_APP_DATA environment as extension_test.py. No external account is used.
"""
import base64
import json
import unittest
from pathlib import Path

from extension_test import ARTIFACTS, EXTENSION, Fixture, FirefoxTests


SCENARIOS = Path(__file__).resolve().parents[4] / 'examples/scenarios'


class ScenarioTests(FirefoxTests):
    test_preferences = {'app.update.auto': False}

    def button(self, text):
        self.switch(self.control)
        self.wait(lambda: self.js('return [...document.querySelectorAll("button")].some(b=>b.textContent.trim()===arguments[0]&&!b.disabled);', text))
        self.js('[...document.querySelectorAll("button")].find(b=>b.textContent.trim()===arguments[0]).click();', text)

    def fill(self, selector, text):
        self.switch(self.control)
        self.wait(lambda: self.js('return !!document.querySelector(arguments[0]);', selector))
        element = self.command('POST', '/element', {'using': 'css selector', 'value': selector})
        element_id = next(iter(element.values()))
        self.command('POST', f'/element/{element_id}/clear', {})
        self.command('POST', f'/element/{element_id}/value', {'text': text})

    def open_package(self, filename):
        self.switch(self.control)
        self.navigate(EXTENSION + '/src/options/index.html')
        self.button('Scenario packages')
        self.fill('#scenario-file', str(SCENARIOS / filename))
        self.wait(lambda: self.js('return !!document.querySelector("#scenario-b1");'))

    def screenshot(self, name, selector=None):
        self.switch(self.control)
        if selector:
            self.js('document.querySelector(arguments[0]).scrollIntoView({block:"center"});', selector)
        image = self.command('GET', '/screenshot')
        (ARTIFACTS / f'{name}.png').write_bytes(base64.b64decode(image))

    def probe(self, url=None):
        self.switch(self.target)
        return self.async_js('''const started=performance.now();
        try {const response=await fetch(arguments[0],{cache:"no-store",signal:AbortSignal.timeout(400)});
          return {status:response.status,body:await response.json(),duration:performance.now()-started};}
        catch(error){return {failed:true,error:error.name,duration:performance.now()-started};}''', url or self.origin + '/scenario-api/slow?sample=AbC')

    def test_scenario_slow_ui_import_pause_enable_timeout_and_recovery(self):
        before = self.message('getProxyState')
        self.open_package('slow-then-recover.json')
        self.fill('#scenario-b1', self.origin)
        self.fill('#scenario-b2', self.origin + '/scenario-api/slow?sample=AbC')
        self.button('Preview local changes')
        self.wait(lambda: self.js('return !!document.querySelector("[data-scenario-bound]");'))
        self.screenshot('scenario-slow-bound-preview', '[data-scenario-bound]')
        self.assertEqual(self.message('getProxyState'), before)
        self.button('Save paused scenario')
        paused = self.wait(lambda: self.message('getProxyState'), lambda state: len(state['rules']) == len(before['rules']) + 1)
        group = paused['profiles'][-1]
        self.assertFalse(group['enabled'])
        self.assertEqual(paused['settings'], before['settings'])
        self.assertTrue(paused['rules'][-1]['match']['caseSensitive'])
        baseline = self.probe()
        self.assertEqual(baseline.get('status'), 200, baseline)
        self.button('Enable selected scenario')
        self.wait(lambda: self.message('getAdvancedProxyStatus', tabId=self.tab_id), lambda status: status.get('phase') == 'connected')
        path_case_mismatch = self.probe(self.origin + '/scenario-api/SLOW?sample=AbC')
        query_case_mismatch = self.probe(self.origin + '/scenario-api/slow?sample=abc')
        for response in [path_case_mismatch, query_case_mismatch]:
            self.assertEqual(response.get('status'), 200, response)
            self.assertLess(response['duration'], 400)
        timeout = self.probe()
        self.assertTrue(timeout.get('failed'), timeout)
        self.assertIn(timeout['error'], ['TimeoutError', 'AbortError'])
        self.assertGreaterEqual(timeout['duration'], 350)
        self.assertLess(timeout['duration'], 1000)
        self.button('Stop scenario')
        self.wait(lambda: self.message('getProxyState')['profiles'][-1]['enabled'], lambda enabled: enabled is False)
        previous_hits = Fixture.hits.get('/scenario-api/slow', 0)
        recovery = self.probe()
        self.assertEqual(recovery.get('status'), 200, recovery)
        self.assertEqual(recovery['body']['source'], 'server')
        self.assertGreater(Fixture.hits.get('/scenario-api/slow', 0), previous_hits)
        self.assertLess(recovery['duration'], 400)
        self.screenshot('scenario-slow-paused-recovery', '[role="status"]')
        (ARTIFACTS / 'scenario-slow-evidence.json').write_text(json.dumps({
            'windowHandle': self.command('GET', '/window'), 'groupInitiallyPaused': not group['enabled'],
            'baseline': baseline, 'enabledTimeout': timeout, 'pausedRecovery': recovery,
            'pathCaseMismatch': path_case_mismatch, 'queryCaseMismatch': query_case_mismatch,
            'freshServerHitConfirmed': True,
        }, indent=2))
        # Delete through the scenario's own UI, confirming no orphan rules remain.
        self.switch(self.control)
        self.js('window.confirm=()=>true;')
        self.button('Delete scenario and rules')
        final = self.wait(lambda: self.message('getProxyState'), lambda state: not any(item['id'] == group['id'] for item in state['profiles']))
        self.assertEqual(final['rules'], before['rules'])
        self.assertEqual(final['profiles'], before['profiles'])

    def test_scenario_unsupported_mock_ui_refuses_without_mutation(self):
        before = self.message('getProxyState')
        self.open_package('stale-200.json')
        self.fill('#scenario-b1', self.origin)
        self.fill('#scenario-b2', self.origin + '/scenario-api/data')
        alert = self.wait(lambda: self.js('return [...document.querySelectorAll("[role=alert]")].map(a=>a.textContent).find(text=>text.includes("Firefox would contact upstream"));'))
        self.assertIn('Use an explicitly documented local server fixture', alert)
        self.assertTrue(self.js('return [...document.querySelectorAll("button")].find(b=>b.textContent.trim()==="Preview local changes").disabled;'))
        self.assertFalse(self.js('return [...document.querySelectorAll("button")].some(b=>b.textContent.trim()==="Save paused scenario");'))
        self.assertEqual(self.message('getProxyState'), before)
        self.screenshot('scenario-firefox-unsupported-mock', '[role="alert"]')
        self.js('[...document.querySelectorAll("button")].find(b=>b.textContent.trim()==="Preview local changes").scrollIntoView({block:"center"});')
        self.screenshot('scenario-firefox-unsupported-preview-disabled')
        (ARTIFACTS / 'scenario-unsupported-evidence.json').write_text(json.dumps({
            'alert': alert, 'previewDisabled': True, 'saveAbsent': True, 'workspaceUnchanged': True,
        }, indent=2))


def load_tests(loader, tests, pattern):
    # Inherit only the harness; the existing 17-case suite runs independently.
    return unittest.TestSuite(ScenarioTests(name) for name in [
        'test_scenario_slow_ui_import_pause_enable_timeout_and_recovery',
        'test_scenario_unsupported_mock_ui_refuses_without_mutation',
    ])


if __name__ == '__main__':
    unittest.main(verbosity=2)
