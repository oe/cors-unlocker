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
