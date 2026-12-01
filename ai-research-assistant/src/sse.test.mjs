import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { streamResearchQuery } from './api.ts';
import { buildResearchStreamUrl, SseStreamParser } from './sse.ts';

const originalFetch = globalThis.fetch;
const originalLocalStorage = globalThis.localStorage;

afterEach(() => {
  globalThis.fetch = originalFetch;
  if (originalLocalStorage === undefined) {
    delete globalThis.localStorage;
  } else {
    globalThis.localStorage = originalLocalStorage;
  }
});

test('buildResearchStreamUrl includes query, session, and reasoning mode', () => {
  const url = new URL(buildResearchStreamUrl('http://localhost:8001/', {
    query: 'RAG & retrieval?',
    session_id: 'session-123',
    reasoning_mode: 'standard',
  }));

  assert.equal(url.pathname, '/api/research/stream');
  assert.equal(url.searchParams.get('query'), 'RAG & retrieval?');
  assert.equal(url.searchParams.get('session_id'), 'session-123');
  assert.equal(url.searchParams.get('reasoning_mode'), 'standard');
});

test('SSE parser combines multiline data across chunk boundaries', () => {
  const parser = new SseStreamParser();

  assert.deepEqual(parser.feed('event: token\ndata: first\n'), []);
  assert.deepEqual(parser.feed('data: second\n\n'), [
    { event: 'token', data: 'first\nsecond' },
  ]);
});

test('streamResearchQuery propagates auth and reasoning mode and dispatches terminal events', async () => {
  globalThis.localStorage = {
    getItem: (key) => (key === 'access_token' ? 'test-access-token' : null),
  };
  const callbacks = [];
  const sources = [];
  let resolveDone;
  const done = new Promise((resolve) => {
    resolveDone = resolve;
  });
  globalThis.fetch = async (input, init) => {
    const url = new URL(input);
    assert.equal(url.searchParams.get('reasoning_mode'), 'standard');
    assert.equal(init.headers.Authorization, 'Bearer test-access-token');

    const body = [
      'event: token\ndata: first\ndata: second\n\n',
      'event: source\ndata: {"source_id":"S1","title":"Test source","url":"https://example.com"}\n\n',
      'event: done\ndata: {"session_id":"session-123","key_findings":[]}\n\n',
    ].join('');
    return new Response(body, { status: 200 });
  };

  streamResearchQuery(
    { query: 'Research query', session_id: 'session-123', reasoning_mode: 'standard' },
    {
      onThought: () => {},
      onSource: (source) => sources.push(source),
      onToken: (token) => callbacks.push(token),
      onDone: (payload) => resolveDone(payload),
      onError: (message) => assert.fail(message),
    },
  );

  const result = await done;
  assert.deepEqual(callbacks, ['first\nsecond']);
  assert.deepEqual(sources, [
    { source_id: 'S1', title: 'Test source', url: 'https://example.com' },
  ]);
  assert.equal(result.session_id, 'session-123');
});

test('streamResearchQuery reports an unexpected close', async () => {
  globalThis.localStorage = { getItem: () => null };
  let resolveError;
  const errored = new Promise((resolve) => {
    resolveError = resolve;
  });
  globalThis.fetch = async () => new Response('event: thought\ndata: working\n\n', {
    status: 200,
  });

  streamResearchQuery(
    { query: 'Research query' },
    {
      onThought: () => {},
      onSource: () => {},
      onToken: () => {},
      onDone: () => assert.fail('Unexpected completion'),
      onError: (message) => resolveError(message),
    },
  );

  assert.match(await errored, /closed unexpectedly/i);
});

test('streamResearchQuery cancellation does not report an error', async () => {
  globalThis.localStorage = { getItem: () => null };
  let errors = 0;
  globalThis.fetch = (_input, { signal }) => new Promise((_resolve, reject) => {
    signal.addEventListener('abort', () => {
      reject(new DOMException('Aborted', 'AbortError'));
    }, { once: true });
  });

  const abort = streamResearchQuery(
    { query: 'Research query' },
    {
      onThought: () => {},
      onSource: () => {},
      onToken: () => {},
      onDone: () => {},
      onError: () => errors++,
    },
  );
  abort();
  await new Promise((resolve) => setImmediate(resolve));

  assert.equal(errors, 0);
});
