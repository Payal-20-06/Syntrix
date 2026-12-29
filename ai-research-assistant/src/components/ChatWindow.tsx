"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import {
  ArrowUp,
  BookmarkCheck,
  BookmarkPlus,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  FileText,
  Loader2,
  Plus,
  RotateCcw,
  Square,
} from "lucide-react";
import type { ResearchResponse } from "../api";

export interface ChatWindowMessage {
  role: "user" | "assistant";
  content: string;
  sources?: ResearchResponse["sources"];
  key_findings?: string[];
  isError?: boolean;
  isStreaming?: boolean;
}

interface ChatWindowProps {
  messages: ChatWindowMessage[];
  query: string;
  onQueryChange: (value: string) => void;
  onSubmit: (prompt?: string) => void;
  onCancelStream: () => void;
  loading: boolean;
  thoughts: string[];
  streamingSources: NonNullable<ResearchResponse["sources"]>;
  reasoningMode: "standard" | "deep_think";
  onToggleReasoningMode: () => void;
  uploadingFile: boolean;
  uploadError: string | null;
  onTriggerUpload: () => void;
  exportError: string | null;
  isAuthenticated: boolean;
  onSaveToMemory?: (msg: ChatWindowMessage) => Promise<void>;
}

function cleanSnippetPreview(text?: string): string {
  if (!text) return "";
  return text
    .replace(/<[^>]+>/g, " ")
    .replace(/[#*`_]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Pure ChatGPT-style monochrome dark/light conversational chat window:
 * - Centered 760px reading column on #000000 canvas
 * - Borderless ChatGPT Markdown tables with hairline dividers & #242424 inline code pills
 * - Minimal monochrome icon action strip below each response (Copy, Regenerate, Pin, Sources)
 * - Sleek single-row / auto-growing bottom pill composer (+, Ask Syntrix, Auto/Deep Think, Send)
 */
export function ChatWindow({
  messages,
  query,
  onQueryChange,
  onSubmit,
  onCancelStream,
  loading,
  thoughts,
  streamingSources,
  reasoningMode,
  onToggleReasoningMode,
  uploadingFile,
  uploadError,
  onTriggerUpload,
  exportError,
  isAuthenticated,
  onSaveToMemory,
}: ChatWindowProps) {
  const bottomRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const reduceMotion = useReducedMotion() === true;

  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);
  const [savingIndex, setSavingIndex] = useState<number | null>(null);
  const [savedIndices, setSavedIndices] = useState<Set<number>>(() => new Set());
  const [openSourcesIndices, setOpenSourcesIndices] = useState<Set<number>>(() => new Set());
  const [showThinking, setShowThinking] = useState(false);
  const [memoryNotice, setMemoryNotice] = useState<string | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({
      behavior: reduceMotion ? "auto" : "smooth",
      block: "end",
    });
  }, [messages, thoughts, loading, reduceMotion]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [query]);

  const handleCopy = async (index: number, content: string) => {
    try {
      await navigator.clipboard.writeText(content);
      setCopiedIndex(index);
      window.setTimeout(() => setCopiedIndex((curr) => (curr === index ? null : curr)), 1800);
    } catch {
      /* ignore clipboard errors */
    }
  };

  const toggleSources = (index: number) => {
    setOpenSourcesIndices((prev) => {
      const next = new Set(prev);
      if (next.has(index)) {
        next.delete(index);
      } else {
        next.add(index);
      }
      return next;
    });
  };

  const handleRegenerate = (assistantIndex: number) => {
    if (loading) return;
    for (let i = assistantIndex - 1; i >= 0; i -= 1) {
      if (messages[i]?.role === "user" && messages[i].content.trim()) {
        onSubmit(messages[i].content);
        return;
      }
    }
  };

  const handlePinMemory = async (index: number, msg: ChatWindowMessage) => {
    if (!onSaveToMemory || savingIndex === index) return;
    setSavingIndex(index);
    setMemoryNotice(null);
    try {
      await onSaveToMemory(msg);
      setSavedIndices((prev) => new Set(prev).add(index));
      setMemoryNotice("Saved to Pinecone memory.");
      window.setTimeout(() => setMemoryNotice(null), 3000);
    } catch (err) {
      setMemoryNotice(
        err instanceof Error ? err.message : "Could not save to memory right now.",
      );
    } finally {
      setSavingIndex(null);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      if (!loading && query.trim()) {
        onSubmit();
      }
    }
  };

  return (
    <div className="cgpt-chat-shell">
      {exportError && (
        <p className="text-center text-xs text-rose-400 px-4 py-1" role="alert">
          {exportError}
        </p>
      )}
      {memoryNotice && (
        <p className="text-center text-xs text-[var(--cgpt-text-secondary)] px-4 py-1" role="status">
          {memoryNotice}
        </p>
      )}

      {/* Centered Scrollable Conversation */}
      <div className="cgpt-chat-scroll">
        <div className="cgpt-chat-column">
          <AnimatePresence initial={false}>
            {messages.map((msg, index) => {
              const sourcesOpen = openSourcesIndices.has(index);
              return (
                <motion.div
                  key={`${msg.role}-${index}`}
                  initial={reduceMotion ? false : { opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.2 }}
                >
                  {msg.role === "user" ? (
                    <div className="cgpt-user-turn">
                      <div className="cgpt-user-bubble">{msg.content}</div>
                    </div>
                  ) : msg.isError ? (
                    <div className="rounded-xl border border-rose-500/30 bg-rose-950/20 px-4 py-3 text-sm text-rose-300">
                      <p className="mb-2.5">{msg.content}</p>
                      <button
                        type="button"
                        onClick={() => handleRegenerate(index)}
                        disabled={loading}
                        className="cgpt-action-icon !text-rose-200 border border-rose-500/30"
                      >
                        <RotateCcw size={13} />
                        <span>Try again</span>
                      </button>
                    </div>
                  ) : (
                    <div className="cgpt-assistant-turn">
                      {/* Live Thinking Status while streaming */}
                      {msg.isStreaming && (thoughts.length > 0 || streamingSources.length > 0) && (
                        <div>
                          <button
                            type="button"
                            onClick={() => setShowThinking((prev) => !prev)}
                            className="cgpt-thinking-pill"
                          >
                            <Loader2 size={12} className="animate-spin" />
                            <span>{thoughts.at(-1) || "Thinking…"}</span>
                            {streamingSources.length > 0 && (
                              <span className="text-[var(--cgpt-text-muted)]">
                                · {streamingSources.length} source{streamingSources.length === 1 ? "" : "s"}
                              </span>
                            )}
                            {thoughts.length > 1 &&
                              (showThinking ? <ChevronUp size={12} /> : <ChevronDown size={12} />)}
                          </button>
                          {showThinking && thoughts.length > 1 && (
                            <div className="mb-3 pl-3 border-l border-[var(--cgpt-border)] space-y-1 text-xs text-[var(--cgpt-text-muted)]">
                              {thoughts.map((t, i) => (
                                <div key={i}>{t}</div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}

                      {/* Crisp Borderless ChatGPT Markdown Prose & Tables */}
                      <div className="cgpt-markdown">
                        {msg.content ? (
                          <ReactMarkdown
                            remarkPlugins={[remarkGfm, remarkMath]}
                            rehypePlugins={[rehypeKatex]}
                            components={{
                              a: ({ href, children }) => (
                                <a href={href} target="_blank" rel="noopener noreferrer">
                                  {children}
                                </a>
                              ),
                              table: ({ children }) => (
                                <div className="cgpt-table-wrap">
                                  <table>{children}</table>
                                </div>
                              ),
                            }}
                          >
                            {msg.content}
                          </ReactMarkdown>
                        ) : msg.isStreaming ? (
                          <span className="inline-flex items-center gap-2 text-sm text-[var(--cgpt-text-muted)]">
                            <Loader2 size={14} className="animate-spin" />
                            <span>Thinking…</span>
                          </span>
                        ) : null}
                        {msg.isStreaming && msg.content && <span className="cgpt-cursor" />}
                      </div>

                      {/* Minimal Monochrome ChatGPT Action Row */}
                      {!msg.isStreaming && msg.content.trim() && (
                        <div className="cgpt-action-strip">
                          <button
                            type="button"
                            onClick={() => handleCopy(index, msg.content)}
                            className="cgpt-action-icon"
                            title="Copy"
                            aria-label="Copy response"
                          >
                            {copiedIndex === index ? <Check size={14} /> : <Copy size={14} />}
                          </button>

                          <button
                            type="button"
                            onClick={() => handleRegenerate(index)}
                            disabled={loading}
                            className="cgpt-action-icon"
                            title="Regenerate"
                            aria-label="Regenerate response"
                          >
                            <RotateCcw size={14} />
                          </button>

                          {isAuthenticated && onSaveToMemory && (
                            <button
                              type="button"
                              onClick={() => handlePinMemory(index, msg)}
                              disabled={savingIndex === index || savedIndices.has(index)}
                              className="cgpt-action-icon"
                              title={savedIndices.has(index) ? "Pinned to memory" : "Pin to Pinecone memory"}
                              aria-label="Pin to memory"
                            >
                              {savingIndex === index ? (
                                <Loader2 size={14} className="animate-spin" />
                              ) : savedIndices.has(index) ? (
                                <BookmarkCheck size={14} />
                              ) : (
                                <BookmarkPlus size={14} />
                              )}
                            </button>
                          )}

                          {msg.sources && msg.sources.length > 0 && (
                            <button
                              type="button"
                              onClick={() => toggleSources(index)}
                              className={`cgpt-action-icon ${sourcesOpen ? "is-active" : ""}`}
                              title="Toggle citations"
                            >
                              <FileText size={13} />
                              <span>
                                {msg.sources.length}{" "}
                                {msg.sources.length === 1 ? "source" : "sources"}
                              </span>
                            </button>
                          )}
                        </div>
                      )}

                      {/* Collapsible Sources Panel */}
                      <AnimatePresence initial={false}>
                        {sourcesOpen && msg.sources && msg.sources.length > 0 && (
                          <motion.div
                            initial={reduceMotion ? false : { opacity: 0, height: 0 }}
                            animate={{ opacity: 1, height: "auto" }}
                            exit={{ opacity: 0, height: 0 }}
                            transition={{ duration: 0.18 }}
                            className="overflow-hidden"
                          >
                            <div className="cgpt-sources-grid">
                              {msg.sources.map((src, sIdx) => (
                                <div
                                  key={sIdx}
                                  id={`source-${src.source_id}`}
                                  className="cgpt-source-card"
                                >
                                  <div className="flex items-center justify-between gap-2 mb-1">
                                    <div className="flex items-center gap-2">
                                      <span className="cgpt-source-badge">{src.source_id}</span>
                                      {src.provider && (
                                        <span className="text-[10px] font-mono uppercase text-[var(--cgpt-text-muted)]">
                                          {src.provider}
                                        </span>
                                      )}
                                    </div>
                                    {src.url && !src.url.startsWith("pdf://") && (
                                      <a
                                        href={src.url}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        aria-label={`Open ${src.title}`}
                                        className="text-[var(--cgpt-text-muted)] hover:text-[var(--cgpt-text)]"
                                      >
                                        <ExternalLink size={12} />
                                      </a>
                                    )}
                                  </div>
                                  <div className="text-xs font-medium text-[var(--cgpt-text)] truncate">
                                    {src.title}
                                  </div>
                                  {src.snippet && (
                                    <p className="text-[11px] text-[var(--cgpt-text-secondary)] mt-1 line-clamp-2">
                                      {cleanSnippetPreview(src.snippet)}
                                    </p>
                                  )}
                                </div>
                              ))}
                            </div>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>
                  )}
                </motion.div>
              );
            })}
          </AnimatePresence>
          <div ref={bottomRef} className="h-4" />
        </div>
      </div>

      {/* Exact Single-Pill ChatGPT Bottom Composer */}
      <div className="cgpt-composer-dock">
        {uploadError && (
          <p className="text-xs text-rose-400 mb-2 px-3" role="alert">
            {uploadError}
          </p>
        )}

        <div className="cgpt-composer-pill">
          <button
            type="button"
            onClick={onTriggerUpload}
            disabled={uploadingFile}
            className="cgpt-composer-plus"
            title={uploadingFile ? "Uploading PDF…" : "Attach PDF paper"}
            aria-label="Attach PDF paper"
          >
            {uploadingFile ? (
              <Loader2 size={17} className="animate-spin" />
            ) : (
              <Plus size={19} />
            )}
          </button>

          <textarea
            ref={textareaRef}
            rows={1}
            maxLength={2000}
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Ask Syntrix"
            aria-label="Ask Syntrix"
            className="cgpt-composer-input"
          />

          <button
            type="button"
            onClick={onToggleReasoningMode}
            className={`cgpt-mode-btn ${reasoningMode === "deep_think" ? "is-deep" : ""}`}
            title="Toggle Auto / Deep Think reasoning"
          >
            <span>{reasoningMode === "deep_think" ? "Deep" : "Auto"}</span>
          </button>

          {loading ? (
            <button
              type="button"
              onClick={onCancelStream}
              className="cgpt-send-btn"
              aria-label="Stop generating"
              title="Stop generating"
            >
              <Square size={12} fill="currentColor" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onSubmit()}
              disabled={!query.trim()}
              className="cgpt-send-btn"
              aria-label="Send message"
              title="Send message"
            >
              <ArrowUp size={17} strokeWidth={2.4} />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
