import { createFake } from './server.js';

const host = process.env.HOST ?? '127.0.0.1';
const port = Number(process.env.PORT ?? 8100);
const token = process.env.CONTROL_TOKEN;

if (!['127.0.0.1', '::1', 'localhost'].includes(host) && !token) {
  console.error('Set CONTROL_TOKEN to listen beyond this machine, so others can’t use the controls.');
  process.exit(1);
}

const server = createFake({ token });
server.listen(port, host, () => {
  console.log(`Fake Open-Meteo on http://${host}:${port}, controls at /control`);
});
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    server.close();
    server.closeAllConnections();
  });
}
