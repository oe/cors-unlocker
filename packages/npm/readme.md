# wireflip

> SDK 2.2.0 supports Wireflip 2.1 website authorization and rule control. Capability-check newer APIs during rollout. Basic CORS and draft APIs remain compatible with extension 2.0; installed extensions update separately from this package.

An origin-scoped browser SDK for connecting a web app to the locally installed Wireflip extension.

Requires Wireflip 2.0 or later. Install from the [Chrome Web Store](https://chromewebstore.google.com/detail/knhlkjdfmgkmelcjfnbbhpphkmjjacng) and [Firefox Add-ons](https://addons.mozilla.org/en-US/firefox/addon/cors-unlocker/). Update the extension and check its capabilities, then install and import `wireflip` directly. Existing `cors-unlocker` integrations remain supported; migration is optional.

```bash
pnpm add wireflip
```

Run this JavaScript in your app’s browser entry point. It adds a button and displays the result on the page.

```js
import { intercept } from 'wireflip';

const button = document.createElement('button');
const status = document.createElement('output');
document.body.append(button, status);

async function connect() {
  button.disabled = true;
  button.textContent = 'Connecting…';
  try {
    const session = await intercept.connect();
    status.textContent = '';
    button.textContent = 'Enable CORS';
    button.onclick = async () => {
      button.disabled = true;
      try {
        await session.requestCors({ reason: 'Preview staging data' });
        status.textContent = 'CORS enabled for this site.';
      } catch (error) {
        status.textContent = error.type === 'user-cancel'
          ? 'Request cancelled.' : error.message;
      } finally {
        button.disabled = false;
      }
    };
  } catch (error) {
    status.textContent = error.type === 'not-installed'
      ? 'Install or enable Wireflip, reload this page, then retry.' : error.message;
    button.textContent = 'Retry connection';
    button.onclick = connect;
  } finally {
    button.disabled = false;
  }
}

void connect();
```

## One confirmation to enable an example (Wireflip 2.1)

```ts
// Connect before the click, so the click's user activation is retained
const session = await intercept.connect();

button.addEventListener('click', async () => {
  if (!session.capabilities.ruleActivation) {
    // Keep your existing draft flow or explain that this feature needs Wireflip 2.1
    return;
  }
  const rule = await session.requestRule({
    name: 'Empty projects',
    urlPattern: 'https://api.example.com/projects',
    actions: [{ type: 'mockResponse', status: 200,
      headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
      body: '[]' }],
  });
  if (rule.ready) {
    // Test the response; no additional tab session is required
  }
});
```

Use `disableRule(rule.id)` from a separate button to restore original requests (unless another rule applies). Disable, enable and delete operations require the same authorization as rule creation. Only SDK-owned rules from this exact origin can be managed. Saved changes persist after refresh and can affect other tabs from the same origin. The popup shows the last completed website operation.

Use `getStatus({ ruleId: rule.id })` to distinguish an enabled, ready rule from a disabled rule, paused group or browser execution error. A recorded response still needs comparison with the expected result.

## Safety model

- Communication uses a packaged content-script bridge, not a hosted traffic relay.
- The browser supplies the actual sender tab; page code cannot claim a different origin.
- Website mutations require extension-owned confirmation by default, including enabling CORS, creating drafts, and changing or deleting general rules. A site can turn off its site-specific CORS setting without a second confirmation. Start each untrusted request from a real click or key action.
- Only the extension popup can grant persistent trust to an exact origin. Trusted sites can manage their SDK-owned rules without repeated confirmation; credential access still requires explicit approval.
- Revoking trust restores confirmations without changing saved rules. Manual and older unowned rules remain controlled in the extension. For an existing CORS rule, read its status and use it as configured; request a one-time confirmation to enable it in place.
- `createRuleDraft` still creates a disabled, origin-scoped draft for review.
- `requestRule` cannot widen the requesting origin. Without site trust it requires a real click or keyboard action and explicit approval in an extension-owned window.
- Approved rules execute automatically on matching pages; request recording is optional.
- Authorized enabled rules may automatically start the browser transport; request recording remains controlled in the extension.
- Requests are size- and rate-limited.

## API

- `intercept.connect()`
- `intercept.isAvailable()`
- `intercept.openStorePage()`
- `session.getStatus({ ruleId? })`
- `session.requestCors()`
- `session.disableCors()`
- `session.createRuleDraft()`
- `session.requestRule(rule, { id? })` — 2.1 extension, checked through `capabilities.ruleActivation`
- `session.enableRule(id)` / `session.disableRule(id)` / `session.deleteRule(id)` — check `capabilities.ruleManagement`
- `session.openWorkspace()`

Legacy aliases: `isExtInstalled`, `isEnabled`, `enable`, `disable`, `openExtOptions`, and `openStorePage`.

Full documentation: [wireflip.forth.ink/docs](https://wireflip.forth.ink/docs/)

## Upgrading from cors-unlocker

Existing `cors-unlocker@0.1.0` applications can keep using the retained `cors.forth.ink/message/` bridge. The old domain is not being retired. This package uses a local bridge and requires user confirmation for CORS requests; migration is optional.

Migration is optional. Confirm that Wireflip 2.0 is installed in your browser before changing dependencies. See the [migration guide](https://wireflip.forth.ink/migration/) for current browser availability, upgrade steps and the old-to-new API mapping.


## Upgrading website control to Wireflip 2.1

Wireflip 2.1 asks for approval in an extension window unless the user has manually trusted this exact site in **Popup → Website control**. Trust does not authorize sensitive credential access or transfer ownership of existing rules. Revoking trust restores prompts; saved rules remain in their current state.

With the updated extension, sites using `wireflip@0.2.0` can keep calling `requestCors()` from a user click. Its confirmation expires after 50 seconds, within the SDK’s 60-second timeout. Draft creation that requires confirmation still needs SDK 2.1.0 because the old client waits only five seconds.

Users can approve enabling their site's existing CORS setting in place, including settings saved manually or with an older extension. A click can turn it off directly. The rule keeps its identity, group and ownership. General rule editing and deletion still require website ownership.
