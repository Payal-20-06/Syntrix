import {
  buildResearchStreamUrl,
  SseStreamParser,
  type ParsedSseEvent,
  type SSEEventType,
} from './sse.ts';

export type { SSEEventType };

// API Configuration & client for FastAPI backend
const resolvedApiBase =
  typeof process !== 'undefined' && process.env?.NEXT_PUBLIC_API_BASE_URL !== undefined
    ? process.env.NEXT_PUBLIC_API_BASE_URL
    : typeof process !== 'undefined' && process.env?.VITE_API_BASE_URL !== undefined
      ? process.env.VITE_API_BASE_URL
      : 'http://127.0.0.1:8001';

export const API_BASE_URL = resolvedApiBase;

export interface UserProfile {
  id: string | number;
  email: string;
  name?: string;
  first_name?: string;
  last_name?: string;
  workspace_name?: string;
  research_domain?: string;
  avatar_url?: string | null;
}

export interface ResearchRequest {
  query: string;
  reasoning_mode?: 'deep_think' | 'standard';
  session_id?: string;
}

export interface AuthProvidersStatus {
  google_enabled: boolean;
  password_reset_enabled: boolean;
}

export interface ResearchResponse {
  answer: string;
  sources?: Array<{
    source_id: string;
    title: string;
    url?: string;
    snippet?: string;
    provider?: string;
    doi?: string;
    authors?: string;
    year?: number;
    pdf_page?: number;
  }>;
  key_findings?: string[];
  session_id?: string;
}

export interface AuthRequest {
  email: string;
  password?: string;
  first_name?: string;
  last_name?: string;
  workspace_name?: string;
  research_domain?: string;
}


export interface GoogleAuthPayload {
  credential: string;
}

export interface AuthResponse {
  access_token: string;
  token_type: string;
  user: UserProfile;
}

export interface ChatSessionSummary {
  id: string;
  title: string;
  created_at: string;
  updated_at: string;
  message_count: number;
}

export interface ChatSessionDetail {
  id: string;
  title: string;
  created_at: string;
  updated_at: string;
  messages: Array<{
    id?: number;
    role: 'user' | 'assistant';
    content: string;
    sources?: ResearchResponse['sources'];
    key_findings?: string[];
    created_at?: string;
  }>;
}

export interface StreamCallbacks {
  onThought: (text: string) => void;
  onSource: (source: NonNullable<ResearchResponse['sources']>[number]) => void;
  onToken: (token: string) => void;
  onReplace?: (answer: string) => void;
  onDone: (payload: { session_id: string; key_findings: string[] }) => void;
  onError: (message: string) => void;
}

async function extractErrorDetail(response: Response, fallback: string): Promise<string> {
  const body = await response.json().catch(() => null);
  if (body && typeof body.detail === 'string' && body.detail.trim()) {
    return body.detail;
  }
  return fallback;
}

// ----------------- RESEARCH API -----------------

export async function sendResearchQuery(payload: ResearchRequest): Promise<ResearchResponse> {
  const token = localStorage.getItem('access_token');
  const response = await fetch(`${API_BASE_URL}/api/research`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    throw new Error(await extractErrorDetail(response, `API error: ${response.status} ${response.statusText}`));
  }

  return response.json();
}

/**
 * Stream a research query via GET /api/research/stream (SSE).
 * Uses fetch + ReadableStream so we can attach an Authorization header
 * (native EventSource does not support custom headers).
 * Returns an abort function — call it to cancel mid-stream.
 */
export function streamResearchQuery(
  payload: ResearchRequest,
  callbacks: StreamCallbacks,
): () => void {
  const controller = new AbortController();
  const streamUrl = buildResearchStreamUrl(API_BASE_URL, payload);
  const token = localStorage.getItem('access_token');

  let receivedTerminalEvent = false;

  const dispatchEvent = (evt: ParsedSseEvent) => {
    if (evt.event === 'thought') {
      callbacks.onThought(evt.data);
    } else if (evt.event === 'token') {
      callbacks.onToken(evt.data);
    } else if (evt.event === 'replace') {
      callbacks.onReplace?.(evt.data);
    } else if (evt.event === 'source') {
      try {
        callbacks.onSource(JSON.parse(evt.data));
      } catch {
        /* skip malformed */
      }
    } else if (evt.event === 'done') {
      receivedTerminalEvent = true;
      try {
        callbacks.onDone(JSON.parse(evt.data));
      } catch {
        callbacks.onError('Received malformed completion payload from research stream.');
      }
    } else if (evt.event === 'error') {
      receivedTerminalEvent = true;
      callbacks.onError(evt.data || 'Research stream failed.');
    }
  };

  fetch(streamUrl, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    signal: controller.signal,
  })
    .then(async (response) => {
      if (!response.ok || !response.body) {
        const message = await extractErrorDetail(
          response,
          `Stream error: ${response.status} ${response.statusText}`,
        );
        receivedTerminalEvent = true;
        callbacks.onError(message);
        return;
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      const parser = new SseStreamParser();

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        const textChunk = decoder.decode(value, { stream: true });
        for (const evt of parser.feed(textChunk)) {
          dispatchEvent(evt);
        }
      }

      const remaining = decoder.decode();
      if (remaining) {
        for (const evt of parser.feed(remaining)) {
          dispatchEvent(evt);
        }
      }
      for (const evt of parser.flush()) {
        dispatchEvent(evt);
      }

      if (!receivedTerminalEvent && !controller.signal.aborted) {
        callbacks.onError('Research stream closed unexpectedly before completing. Please try again.');
      }
    })
    .catch((err) => {
      if (err?.name !== 'AbortError') {
        callbacks.onError(err?.message ?? 'Stream failed');
      }
    });

  return () => controller.abort();
}

// ----------------- AUTH APIS -----------------

export async function fetchAuthProviders(): Promise<AuthProvidersStatus> {
  const response = await fetch(`${API_BASE_URL}/api/auth/providers`);
  if (!response.ok) {
    throw new Error(`Could not load auth providers: ${response.status}`);
  }
  return response.json();
}

export async function loginUser(payload: AuthRequest): Promise<AuthResponse> {
  const response = await fetch(`${API_BASE_URL}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    throw new Error(await extractErrorDetail(response, 'Invalid email or password'));
  }

  const data = await response.json();
  if (data.access_token) {
    localStorage.setItem('access_token', data.access_token);
  }
  return data;
}

export async function registerUser(payload: AuthRequest): Promise<AuthResponse> {
  const response = await fetch(`${API_BASE_URL}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    throw new Error(await extractErrorDetail(response, 'Registration failed'));
  }

  const data = await response.json();
  if (data.access_token) {
    localStorage.setItem('access_token', data.access_token);
  }
  return data;
}

export async function requestPasswordReset(email: string): Promise<{ message: string }> {
  const response = await fetch(`${API_BASE_URL}/api/auth/forgot-password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email }),
  });

  if (!response.ok) {
    throw new Error(
      await extractErrorDetail(response, `Could not request password reset: ${response.status}`),
    );
  }

  return response.json();
}

export async function confirmPasswordReset(
  token: string,
  newPassword: string,
): Promise<{ message: string }> {
  const response = await fetch(`${API_BASE_URL}/api/auth/reset-password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token, new_password: newPassword }),
  });

  if (!response.ok) {
    throw new Error(
      await extractErrorDetail(response, `Could not reset password: ${response.status}`),
    );
  }

  return response.json();
}

export async function loginWithGoogle(
  payload: GoogleAuthPayload
): Promise<AuthResponse> {
  const response = await fetch(`${API_BASE_URL}/api/auth/google`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    const error = await response.json().catch(() => null);
    throw new Error(error?.detail || "Google authentication failed");
  }

  const data: AuthResponse = await response.json();

  if (data.access_token) {
    localStorage.setItem("access_token", data.access_token);
  }

  return data;
}

export async function fetchCurrentUser(): Promise<UserProfile> {
  const token = localStorage.getItem('access_token');
  const response = await fetch(`${API_BASE_URL}/api/auth/me`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (response.status === 401) {
    localStorage.removeItem('access_token');
  }
  if (!response.ok) {
    throw new Error(`Could not load account: ${response.status}`);
  }
  return response.json();
}

export async function fetchProfileAvatar(): Promise<string | null> {
  const token = localStorage.getItem('access_token');
  const response = await fetch(`${API_BASE_URL}/api/auth/me/avatar`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    cache: 'no-store',
  });
  if (response.status === 404) return null;
  if (!response.ok) {
    throw new Error(`Could not load profile photo: ${response.status}`);
  }
  return URL.createObjectURL(await response.blob());
}

export async function uploadProfileAvatar(file: File): Promise<UserProfile> {
  const token = localStorage.getItem('access_token');
  const formData = new FormData();
  formData.append('file', file);
  const response = await fetch(`${API_BASE_URL}/api/auth/me/avatar`, {
    method: 'PUT',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    body: formData,
  });
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Error(body?.detail || `Profile photo upload failed: ${response.status}`);
  }
  return response.json();
}

// ----------------- CHATS API -----------------

export async function fetchChatSessions(): Promise<ChatSessionSummary[]> {
  const token = localStorage.getItem('access_token');
  const response = await fetch(`${API_BASE_URL}/api/chats`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!response.ok) {
    throw new Error(`Could not load chats: ${response.status}`);
  }
  return response.json();
}

export async function fetchChatDetail(sessionId: string): Promise<ChatSessionDetail> {
  const token = localStorage.getItem('access_token');
  const response = await fetch(`${API_BASE_URL}/api/chats/${sessionId}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!response.ok) {
    throw new Error(await extractErrorDetail(response, `Could not load chat session (${response.status}).`));
  }
  return response.json();
}

export async function deleteChatSession(sessionId: string): Promise<void> {
  const token = localStorage.getItem('access_token');
  const response = await fetch(`${API_BASE_URL}/api/chats/${sessionId}`, {
    method: 'DELETE',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!response.ok) {
    throw new Error(await extractErrorDetail(response, `Could not delete chat session (${response.status}).`));
  }
}

// ----------------- DOCUMENT UPLOAD API -----------------

export interface PdfUploadResponse {
  session_id: string;
  filename: string;
  page_count: number;
  total_chars: number;
  preview: string;
  message: string;
}

export async function uploadPdfDocument(
  file: File,
  sessionId: string,
): Promise<PdfUploadResponse> {
  const token = localStorage.getItem('access_token');
  const formData = new FormData();
  formData.append('file', file);
  formData.append('session_id', sessionId);

  const response = await fetch(`${API_BASE_URL}/api/research/upload`, {
    method: 'POST',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    body: formData,
  });

  if (!response.ok) {
    throw new Error(await extractErrorDetail(response, `Upload failed: ${response.status}`));
  }

  return response.json();
}

// ----------------- PINECONE MEMORY API -----------------

export interface MemoryItem {
  memory_id: string;
  title: string;
  content: string;
  session_id?: string | null;
  source_url?: string | null;
  tags: string[];
  score?: number | null;
  backend: string;
  created_at?: string | null;
}

export async function saveResearchMemory(payload: {
  title?: string;
  content: string;
  session_id?: string;
  tags?: string[];
}): Promise<MemoryItem> {
  const token = localStorage.getItem('access_token');
  const response = await fetch(`${API_BASE_URL}/api/memory`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw new Error(await extractErrorDetail(response, `Could not save memory: ${response.status}`));
  }
  return response.json();
}

export async function searchResearchMemories(
  query: string,
  topK = 5,
): Promise<{ backend: string; pinecone_configured: boolean; results: MemoryItem[] }> {
  const token = localStorage.getItem('access_token');
  const response = await fetch(`${API_BASE_URL}/api/memory/search`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ query, top_k: topK }),
  });
  if (!response.ok) {
    throw new Error(await extractErrorDetail(response, `Memory search failed: ${response.status}`));
  }
  return response.json();
}

// ----------------- RESEARCH PAPER STUDIO, PLAGIARISM & SHARING API -----------------

import type {
  CitationStyleId,
  PaperCitationItem,
  PaperSectionItem,
  PaperTemplateId,
} from './paperTemplates.ts';

export type PaperAssistAction =
  | 'outline'
  | 'draft'
  | 'expand'
  | 'refine'
  | 'summarize'
  | 'abstract'
  | 'paraphrase';

export interface PaperSummary {
  id: string;
  title: string;
  template: PaperTemplateId;
  citation_style: CitationStyleId;
  word_count: number;
  share_view_enabled: boolean;
  share_edit_enabled: boolean;
  created_at: string;
  updated_at: string;
}

export interface PaperRecord {
  id: string;
  title: string;
  authors: string;
  affiliation: string;
  template: PaperTemplateId;
  citation_style: CitationStyleId;
  sections: PaperSectionItem[];
  citations: PaperCitationItem[];
  view_token: string;
  edit_token: string;
  share_view_enabled: boolean;
  share_edit_enabled: boolean;
  created_at: string;
  updated_at: string;
}

export interface SharedPaperRecord {
  id: string;
  title: string;
  authors: string;
  affiliation: string;
  template: PaperTemplateId;
  citation_style: CitationStyleId;
  sections: PaperSectionItem[];
  citations: PaperCitationItem[];
  access_mode: 'view' | 'edit';
  can_edit: boolean;
  updated_at: string;
}

export interface ShareSettingsRecord {
  paper_id: string;
  view_token: string;
  edit_token: string;
  share_view_enabled: boolean;
  share_edit_enabled: boolean;
}

export interface CitationLookupItem extends PaperCitationItem {
  source: string;
  formatted_apa: string;
  formatted_ieee: string;
  formatted_mla: string;
  formatted_bibtex: string;
}

export interface PlagiarismMatchItem {
  section_id: string;
  section_title: string;
  sentence: string;
  similarity_percent: number;
  risk_level: 'high' | 'medium' | 'low';
  source_title: string;
  source_url?: string | null;
  source_doi?: string | null;
  source_provider: string;
  matched_excerpt: string;
  already_cited: boolean;
}

export interface PlagiarismReport {
  originality_score: number;
  similarity_score: number;
  total_words: number;
  total_sentences_checked: number;
  flagged_count: number;
  matches: PlagiarismMatchItem[];
  summary: string;
}

function authJsonHeaders(): Record<string, string> {
  const token = typeof localStorage !== 'undefined' ? localStorage.getItem('access_token') : null;
  return {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

export async function listResearchPapers(): Promise<PaperSummary[]> {
  const response = await fetch(`${API_BASE_URL}/api/papers`, {
    headers: authJsonHeaders(),
  });
  if (!response.ok) {
    throw new Error(await extractErrorDetail(response, `Could not load papers: ${response.status}`));
  }
  return response.json();
}

export async function createResearchPaper(payload: {
  title: string;
  authors?: string;
  affiliation?: string;
  template: PaperTemplateId;
  citation_style: CitationStyleId;
  sections: PaperSectionItem[];
  citations?: PaperCitationItem[];
}): Promise<PaperRecord> {
  const response = await fetch(`${API_BASE_URL}/api/papers`, {
    method: 'POST',
    headers: authJsonHeaders(),
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw new Error(await extractErrorDetail(response, `Could not create paper: ${response.status}`));
  }
  return response.json();
}

export async function fetchResearchPaper(paperId: string): Promise<PaperRecord> {
  const response = await fetch(`${API_BASE_URL}/api/papers/${encodeURIComponent(paperId)}`, {
    headers: authJsonHeaders(),
  });
  if (!response.ok) {
    throw new Error(await extractErrorDetail(response, `Could not load paper: ${response.status}`));
  }
  return response.json();
}

export async function updateResearchPaper(
  paperId: string,
  payload: Partial<{
    title: string;
    authors: string;
    affiliation: string;
    template: PaperTemplateId;
    citation_style: CitationStyleId;
    sections: PaperSectionItem[];
    citations: PaperCitationItem[];
  }>,
): Promise<PaperRecord> {
  const response = await fetch(`${API_BASE_URL}/api/papers/${encodeURIComponent(paperId)}`, {
    method: 'PUT',
    headers: authJsonHeaders(),
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw new Error(await extractErrorDetail(response, `Could not save paper: ${response.status}`));
  }
  return response.json();
}

export async function deleteResearchPaper(paperId: string): Promise<void> {
  const response = await fetch(`${API_BASE_URL}/api/papers/${encodeURIComponent(paperId)}`, {
    method: 'DELETE',
    headers: authJsonHeaders(),
  });
  if (!response.ok) {
    throw new Error(await extractErrorDetail(response, `Could not delete paper: ${response.status}`));
  }
}

export async function updatePaperShareSettings(
  paperId: string,
  payload: {
    share_view_enabled?: boolean;
    share_edit_enabled?: boolean;
    rotate_view_token?: boolean;
    rotate_edit_token?: boolean;
  },
): Promise<ShareSettingsRecord> {
  const response = await fetch(`${API_BASE_URL}/api/papers/${encodeURIComponent(paperId)}/share`, {
    method: 'PUT',
    headers: authJsonHeaders(),
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw new Error(await extractErrorDetail(response, `Could not update share settings: ${response.status}`));
  }
  return response.json();
}

export async function fetchSharedPaper(token: string): Promise<SharedPaperRecord> {
  const response = await fetch(`${API_BASE_URL}/api/papers/shared/${encodeURIComponent(token)}`);
  if (!response.ok) {
    throw new Error(await extractErrorDetail(response, `Shared link unavailable: ${response.status}`));
  }
  return response.json();
}

export async function updateSharedPaper(
  token: string,
  payload: Partial<{
    title: string;
    authors: string;
    affiliation: string;
    template: PaperTemplateId;
    citation_style: CitationStyleId;
    sections: PaperSectionItem[];
    citations: PaperCitationItem[];
  }>,
): Promise<SharedPaperRecord> {
  const response = await fetch(`${API_BASE_URL}/api/papers/shared/${encodeURIComponent(token)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw new Error(await extractErrorDetail(response, `Could not save shared edits: ${response.status}`));
  }
  return response.json();
}

export async function runPaperAiAssist(payload: {
  action: PaperAssistAction;
  template: PaperTemplateId;
  citation_style: CitationStyleId;
  title: string;
  topic?: string;
  section_title?: string;
  current_text?: string;
  instructions?: string;
  all_sections?: PaperSectionItem[];
  citations?: PaperCitationItem[];
}): Promise<{
  action: PaperAssistAction;
  result: string;
  suggested_sections?: PaperSectionItem[] | null;
}> {
  const response = await fetch(`${API_BASE_URL}/api/papers/assist`, {
    method: 'POST',
    headers: authJsonHeaders(),
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw new Error(await extractErrorDetail(response, `AI assistant error: ${response.status}`));
  }
  return response.json();
}

export async function searchPaperCitations(
  query: string,
  limit = 10,
): Promise<{ query: string; results: CitationLookupItem[] }> {
  const response = await fetch(
    `${API_BASE_URL}/api/papers/citations/search?q=${encodeURIComponent(query)}&limit=${limit}`,
  );
  if (!response.ok) {
    throw new Error(await extractErrorDetail(response, `Citation search failed: ${response.status}`));
  }
  return response.json();
}

export async function runPaperPlagiarismCheck(payload: {
  title: string;
  sections: PaperSectionItem[];
  citations: PaperCitationItem[];
}): Promise<PlagiarismReport> {
  const response = await fetch(`${API_BASE_URL}/api/papers/plagiarism-check`, {
    method: 'POST',
    headers: authJsonHeaders(),
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw new Error(await extractErrorDetail(response, `Plagiarism check failed: ${response.status}`));
  }
  return response.json();
}

export async function downloadPaperDocx(payload: {
  title: string;
  authors: string;
  affiliation: string;
  template: PaperTemplateId;
  citation_style: CitationStyleId;
  sections: PaperSectionItem[];
  citations: PaperCitationItem[];
}): Promise<void> {
  const response = await fetch(`${API_BASE_URL}/api/papers/export/docx`, {
    method: 'POST',
    headers: authJsonHeaders(),
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw new Error(await extractErrorDetail(response, `DOCX export failed: ${response.status}`));
  }
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const slug = (payload.title || 'research_paper').replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 60) || 'research_paper';
  const link = document.createElement('a');
  link.href = url;
  link.download = `${slug}.docx`;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
