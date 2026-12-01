export type SSEEventType = 'thought' | 'source' | 'token' | 'replace' | 'done' | 'error';

export interface StreamUrlParams {
  query: string;
  session_id?: string;
  reasoning_mode?: 'deep_think' | 'standard';
}

export interface ParsedSseEvent {
  event: SSEEventType;
  data: string;
}

const VALID_EVENTS = new Set<string>(['thought', 'source', 'token', 'replace', 'done', 'error']);

export function buildResearchStreamUrl(baseUrl: string, payload: StreamUrlParams): string {
  const params = new URLSearchParams({
    query: payload.query,
    reasoning_mode: payload.reasoning_mode || 'deep_think',
    ...(payload.session_id ? { session_id: payload.session_id } : {}),
  });
  return `${baseUrl.replace(/\/+$/, '')}/api/research/stream?${params.toString()}`;
}

function parseSseBlock(block: string): ParsedSseEvent | null {
  if (!block.trim()) return null;

  let eventName = 'message';
  const dataLines: string[] = [];

  for (const line of block.split('\n')) {
    if (!line || line.startsWith(':')) continue;
    const colonIdx = line.indexOf(':');
    const field = colonIdx === -1 ? line : line.slice(0, colonIdx);
    let value = colonIdx === -1 ? '' : line.slice(colonIdx + 1);
    if (value.startsWith(' ')) {
      value = value.slice(1);
    }

    if (field === 'event') {
      eventName = value.trim();
    } else if (field === 'data') {
      dataLines.push(value);
    }
  }

  if (dataLines.length === 0 || !VALID_EVENTS.has(eventName)) {
    return null;
  }

  return {
    event: eventName as SSEEventType,
    data: dataLines.join('\n'),
  };
}

export class SseStreamParser {
  private buffer = '';

  feed(chunk: string): ParsedSseEvent[] {
    if (!chunk) return [];
    const normalized = chunk.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    this.buffer += normalized;

    const blocks = this.buffer.split('\n\n');
    this.buffer = blocks.pop() ?? '';

    const events: ParsedSseEvent[] = [];
    for (const block of blocks) {
      const parsed = parseSseBlock(block);
      if (parsed) events.push(parsed);
    }
    return events;
  }

  flush(): ParsedSseEvent[] {
    if (!this.buffer.trim()) {
      this.buffer = '';
      return [];
    }
    const parsed = parseSseBlock(this.buffer);
    this.buffer = '';
    return parsed ? [parsed] : [];
  }
}
