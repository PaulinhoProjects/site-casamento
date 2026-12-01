import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

if (Number(process.versions.node.split('.')[0]) < 24) {
  console.error('Esta demonstração precisa do Node.js 24 ou mais recente.');
  process.exit(1);
}

const workdir = fileURLToPath(new URL('.', import.meta.url));
const entrypoint = fileURLToPath(new URL('server.mjs', import.meta.url));
const ports = [8788, 8789, 8790, 8791];

function openBrowser(url) {
  const browser = spawn(process.env.ComSpec || 'cmd.exe', ['/d', '/c', 'start', '""', url], {
    stdio: 'ignore', windowsHide: true, windowsVerbatimArguments: true
  });
  browser.on('error', () => console.log('Abra manualmente no navegador: ' + url));
}

function launch(portIndex) {
  const port = ports[portIndex];
  const child = spawn(process.execPath, [entrypoint, '--demo'], {
    cwd: workdir, env: { ...process.env, PORT: String(port) }, stdio: ['ignore', 'pipe', 'pipe']
  });
  let started = false;
  let errors = '';
  child.stdout.setEncoding('utf8');
  child.stderr.setEncoding('utf8');
  child.stdout.on('data', message => {
    process.stdout.write(message);
    const url = 'http://127.0.0.1:' + port;
    if (!started && message.includes(url)) {
      started = true;
      console.log('Código do convite de teste: MARINA27');
      console.log('Mantenha esta janela aberta enquanto testa.');
      if (!process.argv.includes('--no-open')) openBrowser(url);
    }
  });
  child.stderr.on('data', message => { errors += message; });
  child.on('error', error => {
    console.error(error.message);
    process.exitCode = 1;
  });
  child.on('close', status => {
    if (!started && errors.includes('EADDRINUSE') && portIndex + 1 < ports.length) {
      launch(portIndex + 1);
      return;
    }
    if (errors) process.stderr.write(errors);
    process.exitCode ||= status ?? 0;
  });
}
launch(0);
