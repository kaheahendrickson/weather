import { createHash, timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:http';
import { Controls, InvalidControls } from './controls.js';
import { forecast, unknownFields } from './forecast.js';
import { search } from './places.js';

const MAX_BODY = 10_000;

class BadRequest extends Error {}

const number = (params, name, min, max, fallback) => {
  const text = params.get(name);
  if (text === null && fallback !== undefined) return fallback;
  const value = Number(text || NaN);
  if (!(value >= min && value <= max)) {
    throw new BadRequest(`${name} must be a number from ${min} to ${max}. Given: ${text}.`);
  }
  return value;
};
const list = (params, name) => params.get(name)?.split(',') ?? [];

// Parameters the fake doesn't know are refused, so a change in the app can't pass unnoticed.
const only = (params, known) => {
  const unknown = [...params.keys()].filter((name) => !known.includes(name));
  if (unknown.length) throw new BadRequest(`The fake doesn't support: ${unknown.join(', ')}.`);
};

const ENDPOINTS = {
  '/v1/search': {
    name: 'search',
    answer(params) {
      only(params, ['name', 'count', 'language', 'format']);
      const results = search(params.get('name') ?? '', number(params, 'count', 1, 100, 10));
      // Open-Meteo leaves `results` out when nothing matches.
      return { ...(results.length && { results }), generationtime_ms: 0.1 };
    },
    wrongShape: { results: 'unexpected' },
  },
  '/v1/forecast': {
    name: 'forecast',
    answer(params) {
      only(params, ['latitude', 'longitude', 'current', 'daily', 'hourly', 'timezone', 'forecast_days']);
      const current = list(params, 'current');
      const daily = list(params, 'daily');
      const hourly = list(params, 'hourly');
      const unknown = unknownFields(current, daily, hourly);
      if (unknown.length) throw new BadRequest(`The fake doesn't support: ${unknown.join(', ')}.`);
      const timezone = params.get('timezone');
      if (timezone && timezone !== 'auto' && timezone !== 'GMT') {
        throw new BadRequest('The fake only supports timezone auto and GMT.');
      }
      return forecast({
        latitude: number(params, 'latitude', -90, 90),
        longitude: number(params, 'longitude', -180, 180),
        days: Math.floor(number(params, 'forecast_days', 1, 16, 7)),
        auto: timezone === 'auto',
        current,
        daily,
        hourly,
      });
    },
    wrongShape: { current: {} },
  },
};

function send(response, status, body) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  response.end(JSON.stringify(body));
}
const refuse = (response, status, reason) => send(response, status, { error: true, reason });

async function readJson(request) {
  let text = '';
  for await (const chunk of request) {
    text += chunk;
    if (text.length > MAX_BODY) throw new InvalidControls('The request is too large.');
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new InvalidControls('Send valid JSON.');
  }
}

const digest = (text) => createHash('sha256').update(text).digest();

/** The fake service. With a token, `/control` needs it as a bearer token. */
export function createFake({ token } = {}) {
  const controls = new Controls();

  function weather(endpoint, url, response) {
    const plan = controls.begin(endpoint.name, `${url.pathname}${url.search}`);
    let outcome = 'client gave up';
    const timer = setTimeout(answer, plan.delay);
    response.on('close', () => {
      clearTimeout(timer);
      plan.end(outcome);
    });

    function answer() {
      if (plan.failure === 'hang') return; // Ends when the client gives up.
      outcome = plan.failure === 'none' ? 'ok' : plan.failure;
      switch (plan.failure) {
        case 'error':
          return refuse(response, plan.status, `Simulated error ${plan.status}.`);
        case 'disconnect':
          return response.destroy();
        case 'bad-json':
          response.writeHead(200, { 'Content-Type': 'text/html' });
          return response.end('<html><body>Simulated maintenance page</body></html>');
        case 'wrong-shape':
          return send(response, 200, endpoint.wrongShape);
      }
      let body;
      try {
        body = endpoint.answer(url.searchParams);
      } catch (error) {
        if (!(error instanceof BadRequest)) throw error;
        outcome = 'bad request';
        return refuse(response, 400, error.message);
      }
      if (plan.failure === 'cut-off') {
        const text = JSON.stringify(body);
        response.writeHead(200, { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(text) });
        return response.write(text.slice(0, text.length / 2), () => response.destroy());
      }
      send(response, 200, body);
    }
  }

  async function control(request, url, response) {
    const given = request.headers.authorization ?? '';
    if (token && !timingSafeEqual(digest(given), digest(`Bearer ${token}`))) {
      return refuse(response, 401, 'Send the control token as "Authorization: Bearer <token>".');
    }
    const route = `${request.method} ${url.pathname}`;
    if (route === 'PATCH /control') controls.change(await readJson(request));
    else if (route === 'POST /control/reset') controls.reset();
    else if (route !== 'GET /control') return refuse(response, 404, 'Not Found');
    send(response, 200, controls.report());
  }

  return createServer(async (request, response) => {
    try {
      const url = new URL(request.url, 'http://fake');
      const endpoint = Object.hasOwn(ENDPOINTS, url.pathname) && ENDPOINTS[url.pathname];
      if (endpoint && request.method === 'GET') weather(endpoint, url, response);
      else if (/^\/control(\/|$)/.test(url.pathname)) await control(request, url, response);
      else refuse(response, 404, 'Not Found');
    } catch (error) {
      if (!(error instanceof InvalidControls)) console.error(error);
      refuse(response, error instanceof InvalidControls ? 400 : 500, error.message);
    }
  });
}
