import assert from 'node:assert/strict';
import test from 'node:test';
import { buildResearchStreamUrl, SseStreamParser } from '../src/sse.ts';

function setupBrowserGlobals() {
  const storage = new Map<string, string>();
  storage.set('access_token', 'jwt-test-token');
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (k: string) => storage.get(k) ?? null,
      setItem: (k: string, v: string) => { storage.set(k, v); },
      removeItem: (k: string) => { storage.delete(k); },
      clear: () => storage.clear(),
      key: () => null,
      get length() { return storage.size; },
    },
  });
}

test('buildResearchStreamUrl always includes reasoning_mode and session_id', () => {
  const deepUrl = buildResearchStreamUrl('http://127.0.0.1:8001', {
    query: 'Compare RAG approaches',
    session_id: 'sess_123',
    reasoning_mode: 'deep_think',
  });
  const parsedDeep = new URL(deepUrl);
  assert.equal(parsedDeep.pathname, '/api/research/stream');
  assert.equal(parsedDeep.searchParams.get('query'), 'Compare RAG approaches');
  assert.equal(parsedDeep.searchParams.get('session_id'), 'sess_123');
  assert.equal(parsedDeep.searchParams.get('reasoning_mode'), 'deep_think');

  const standardUrl = buildResearchStreamUrl('http://127.0.0.1:8001/', {
    query: 'What is attention?',
    reasoning_mode: 'standard',
  });
  const parsedStd = new URL(standardUrl);
  assert.equal(parsedStd.searchParams.get('reasoning_mode'), 'standard');
  assert.equal(parsedStd.searchParams.get('session_id'), null);
});

test('SseStreamParser preserves multiline data, CRLF framing, and whitespace across chunks', () => {
  const parser = new SseStreamParser();

  const part1 = parser.feed('event: token\r\ndata: Line one\r\ndata: ');
  assert.deepEqual(part1, []);

  const part2 = parser.feed(' Line two\r\n\r\nevent: token\ndata: trailing');
  assert.deepEqual(part2, [
    { event: 'token', data: 'Line one\n Line two' },
  ]);

  const part3 = parser.feed(' text\n\n');
  assert.deepEqual(part3, [
    { event: 'token', data: 'trailing text' },
  ]);

  const part4 = parser.feed('event: done\ndata: {"session_id":"sess_1","key_findings":[]}');
  assert.deepEqual(part4, []);
  const flushed = parser.flush();
  assert.deepEqual(flushed, [
    { event: 'done', data: '{"session_id":"sess_1","key_findings":[]}' },
  ]);
});

test('streamResearchQuery propagates reasoning_mode, multiline tokens, and calls onError on unexpected EOF', async () => {
  setupBrowserGlobals();
  const { streamResearchQuery } = await import('../src/api.ts');

  const capturedRequests: Array<{ url: string; headers: HeadersInit | undefined }> = [];
  const encoder = new TextEncoder();
  const originalFetch = globalThis.fetch;

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    capturedRequests.push({ url: String(input), headers: init?.headers });
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(encoder.encode('event: token\ndata: Line A\ndata: Line B\n\n'));
        controller.close(); // Deliberately close without done/error event
      },
    });
    return new Response(stream, {
      status: 200,
      headers: { 'Content-Type': 'text/event-stream' },
    });
  }) as typeof fetch;

  try {
    const tokens: string[] = [];
    const errors: string[] = [];

    await new Promise<void>((resolve) => {
      streamResearchQuery(
        { query: 'Test query', reasoning_mode: 'standard', session_id: 'sess_abc' },
        {
          onThought: () => {},
          onSource: () => {},
          onToken: (tok) => tokens.push(tok),
          onDone: () => resolve(),
          onError: (msg) => {
            errors.push(msg);
            resolve();
          },
        },
      );
    });

    assert.equal(capturedRequests.length, 1);
    assert.ok(capturedRequests[0].url.includes('reasoning_mode=standard'));
    assert.deepEqual(tokens, ['Line A\nLine B']);
    assert.equal(errors.length, 1);
    assert.match(errors[0], /closed unexpectedly/i);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('streamResearchQuery supports abort cancellation without emitting error', async () => {
  setupBrowserGlobals();
  const { streamResearchQuery } = await import('../src/api.ts');
  const originalFetch = globalThis.fetch;

  let abortedInFetch = false;
  globalThis.fetch = ((_input: RequestInfo | URL, init?: RequestInit) => {
    return new Promise((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => {
        abortedInFetch = true;
        const err = new Error('Aborted');
        err.name = 'AbortError';
        reject(err);
      });
    });
  }) as typeof fetch;

  try {
    let errorCalled = false;
    const cancel = streamResearchQuery(
      { query: 'Long query', reasoning_mode: 'deep_think' },
      {
        onThought: () => {},
        onSource: () => {},
        onToken: () => {},
        onDone: () => {},
        onError: () => { errorCalled = true; },
      },
    );
    cancel();
    await new Promise((r) => setTimeout(r, 20));
    assert.equal(abortedInFetch, true);
    assert.equal(errorCalled, false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('fetchChatDetail and deleteChatSession throw errors on failed responses', async () => {
  setupBrowserGlobals();
  const { fetchChatDetail, deleteChatSession } = await import('../src/api.ts');
  const originalFetch = globalThis.fetch;

  globalThis.fetch = (async () =>
    new Response(JSON.stringify({ detail: 'Chat session not found' }), {
      status: 404,
      headers: { 'Content-Type': 'application/json' },
    })) as typeof fetch;

  try {
    await assert.rejects(() => fetchChatDetail('missing_id'), /Chat session not found/);
    await assert.rejects(() => deleteChatSession('missing_id'), /Chat session not found/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
