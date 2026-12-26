"use client";

import { useState, useEffect, useRef } from "react";
import { motion, useReducedMotion } from "motion/react";
import {
  Plus,
  BookOpen,
  GitCompareArrows,
  Lightbulb,
  Sparkles,
  ChevronDown,
  ArrowUpRight,
  Loader2,
  Bot,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  Trash2,
  Upload,
  Search,
  ShieldCheck,
  Database,
} from "lucide-react";
import {
  streamResearchQuery,
  type ResearchResponse,
  fetchChatSessions,
  fetchChatDetail,
  deleteChatSession,
  type ChatSessionSummary,
  type UserProfile,
  uploadPdfDocument,
  fetchCurrentUser,
  fetchProfileAvatar,
  uploadProfileAvatar,
  saveResearchMemory,
} from "./api";
import { LandingPage } from "./components/LandingPage";
import { AuthModal, type AuthModalMode } from "./components/AuthModal";
import { ThemeToggle, type ThemeMode } from "./components/ThemeToggle";
import { ChatWindow, type ChatWindowMessage } from "./components/ChatWindow";
import { ObsidianBackdrop } from "./components/ui/obsidian-backdrop";
import {
  downloadResearchReportMarkdown,
  openResearchReportPdf,
} from "./reportExport";

interface AppProps {
  googleClientIdConfigured?: boolean;
}

export default function App({ googleClientIdConfigured = false }: AppProps) {
  const reduceMotion = useReducedMotion() === true;

  // SSR-safe initial states (hydrated from browser storage/window in useEffect)
  const [theme, setTheme] = useState<ThemeMode>("dark");
  const [currentView, setCurrentView] = useState<"app" | "landing">("landing");
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(true);

  // Auth state
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authMode, setAuthMode] = useState<AuthModalMode>("signup");
  const [initialResetToken, setInitialResetToken] = useState("");
  const [user, setUser] = useState<UserProfile | null>(null);
  const [profilePhoto, setProfilePhoto] = useState<string | null>(null);
  const [accountOpen, setAccountOpen] = useState(false);
  const [avatarUploading, setAvatarUploading] = useState(false);
  const [avatarError, setAvatarError] = useState<string | null>(null);
  const accountMenuRef = useRef<HTMLDivElement>(null);
  const profilePhotoInputRef = useRef<HTMLInputElement>(null);

  // Workspace controls
  const [reasoningMode, setReasoningMode] = useState<"standard" | "deep_think">("deep_think");
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState<ChatWindowMessage[]>([]);
  const [currentSessionId, setCurrentSessionId] = useState<string>("");
  const [savedChats, setSavedChats] = useState<ChatSessionSummary[]>([]);
  const [historySearch, setHistorySearch] = useState("");
  const [chatError, setChatError] = useState<string | null>(null);
  const [deletingChatId, setDeletingChatId] = useState<string | null>(null);
  const [thoughts, setThoughts] = useState<string[]>([]);
  const [streamingSources, setStreamingSources] = useState<NonNullable<ResearchResponse["sources"]>>([]);
  const abortStream = useRef<(() => void) | null>(null);
  const streamingSourcesRef = useRef<NonNullable<ResearchResponse["sources"]>>([]);
  const [uploadingFile, setUploadingFile] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Client-side initialization (theme, viewport sidebar, reset route, saved session)
  useEffect(() => {
    const savedTheme = localStorage.getItem("syntrix-theme");
    if (savedTheme === "light" || savedTheme === "dark") {
      setTheme(savedTheme);
    }
    setSidebarOpen(window.innerWidth > 760);

    const url = new URL(window.location.href);
    const tokenParam = url.searchParams.get("token") || "";
    const isResetRoute = url.pathname === "/reset-password" || Boolean(tokenParam);
    if (isResetRoute) {
      setInitialResetToken(tokenParam);
      setAuthMode("reset");
      setAuthModalOpen(true);
      window.history.replaceState({}, document.title, "/");
    }

    const token = localStorage.getItem("access_token");
    if (token) {
      setCurrentView("app");
    }
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.colorScheme = theme;
    try {
      localStorage.setItem("syntrix-theme", theme);
    } catch {
      /* ignore storage errors */
    }
  }, [theme]);

  useEffect(() => {
    const token = localStorage.getItem("access_token");
    if (!token) return;

    let active = true;
    fetchCurrentUser()
      .then(async (profile) => {
        if (!active) return;
        setUser(profile);
        fetchChatSessions()
          .then((sessions) => {
            if (active) setSavedChats(sessions);
          })
          .catch((err) => {
            if (active) console.warn("Could not load chats:", err);
          });
        if (!profile.avatar_url) return;

        const imageUrl =
          profile.avatar_url === "/api/auth/me/avatar"
            ? await fetchProfileAvatar()
            : profile.avatar_url;
        if (active) {
          setProfilePhoto(imageUrl);
        } else if (imageUrl?.startsWith("blob:")) {
          URL.revokeObjectURL(imageUrl);
        }
      })
      .catch((err) => {
        if (active) console.warn("Could not load account:", err);
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!profilePhoto?.startsWith("blob:")) return;
    return () => URL.revokeObjectURL(profilePhoto);
  }, [profilePhoto]);

  useEffect(() => {
    if (!accountOpen) return;
    const closeOnOutsideClick = (event: PointerEvent) => {
      if (!accountMenuRef.current?.contains(event.target as Node)) {
        setAccountOpen(false);
      }
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setAccountOpen(false);
    };
    document.addEventListener("pointerdown", closeOnOutsideClick);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsideClick);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [accountOpen]);

  const loadChatHistory = async () => {
    try {
      const sessions = await fetchChatSessions();
      setSavedChats(sessions);
      setChatError(null);
    } catch (err) {
      console.warn("Could not load chats:", err);
      setChatError(err instanceof Error ? err.message : "Could not load saved research sessions.");
    }
  };

  const handleSelectChat = async (sessionId: string, fallbackTitle?: string) => {
    abortStream.current?.();
    abortStream.current = null;
    setLoading(false);
    setThoughts([]);
    setStreamingSources([]);
    streamingSourcesRef.current = [];
    setChatError(null);
    setExportError(null);

    try {
      const detail = await fetchChatDetail(sessionId);
      setMessages(
        detail.messages.map((m) => ({
          role: m.role,
          content: m.content,
          sources: m.sources,
          key_findings: m.key_findings,
        }))
      );
      setCurrentSessionId(sessionId);
    } catch (err) {
      setChatError(
        err instanceof Error
          ? err.message
          : `Could not load research session "${fallbackTitle || sessionId}".`
      );
    }
  };

  const handleDeleteChat = async (e: React.MouseEvent, sessionId: string) => {
    e.stopPropagation();
    if (deletingChatId === sessionId) return;
    setChatError(null);
    setDeletingChatId(sessionId);
    try {
      await deleteChatSession(sessionId);
      setSavedChats((prev) => prev.filter((c) => c.id !== sessionId));
      if (currentSessionId === sessionId) {
        startNewChat();
      }
    } catch (err) {
      setChatError(
        err instanceof Error ? err.message : "Could not delete research session."
      );
    } finally {
      setDeletingChatId(null);
    }
  };

  const exportableMessages = messages.filter(
    (message) => !message.isError && !message.isStreaming && message.content.trim(),
  );
  const activeReportTitle =
    savedChats.find((chat) => chat.id === currentSessionId)?.title
    || exportableMessages.find((message) => message.role === "user")?.content
    || "Research report";
  const canExportReport = exportableMessages.some(
    (message) => message.role === "assistant",
  );

  const handleMarkdownExport = () => {
    setExportError(null);
    try {
      downloadResearchReportMarkdown(activeReportTitle, exportableMessages);
    } catch (error) {
      setExportError(
        error instanceof Error ? error.message : "Could not download the Markdown report.",
      );
    }
  };

  const handlePdfExport = () => {
    setExportError(null);
    try {
      if (!openResearchReportPdf(activeReportTitle, exportableMessages)) {
        setExportError("Allow pop-ups for this site to print or save the PDF report.");
      }
    } catch (error) {
      setExportError(
        error instanceof Error ? error.message : "Could not open the PDF export.",
      );
    }
  };

  const handleSaveToMemory = async (msg: ChatWindowMessage) => {
    await saveResearchMemory({
      title: activeReportTitle.slice(0, 120),
      content: msg.content,
      session_id: currentSessionId || undefined,
      tags: ["syntrix", reasoningMode],
    });
  };

  const quickActionCards = [
    {
      title: "Explore a topic",
      desc: "Build a concise overview from current arXiv and web sources with citations.",
      icon: BookOpen,
      prompt: "Give me an overview of recent research on autonomous AI research agents.",
      index: "01",
    },
    {
      title: "Compare evidence",
      desc: "Surface shared findings and contradictions across retrieved studies.",
      icon: GitCompareArrows,
      prompt: "Compare the evidence for agentic RAG and traditional vector RAG.",
      index: "02",
    },
    {
      title: "Find research gaps",
      desc: "Identify open methodological questions and evaluation benchmarks.",
      icon: Lightbulb,
      prompt: "What open research questions remain in reliable AI research agents?",
      index: "03",
    },
  ];

  const searchTerm = historySearch.trim().toLowerCase();
  const filteredChats = savedChats.filter((chat) =>
    chat.title.toLowerCase().includes(searchTerm)
  );

  const handleOpenAuth = (mode: "login" | "signup") => {
    setInitialResetToken("");
    setAuthMode(mode);
    setAuthModalOpen(true);
  };

  const handleOpenApp = (initialPrompt?: string) => {
    setCurrentView("app");
    if (initialPrompt) {
      setQuery(initialPrompt);
      window.setTimeout(() => {
        void handleSubmit(initialPrompt);
      }, 60);
    }
  };

  const handleAuthSuccess = async (userData: UserProfile) => {
    setUser(userData);
    setAuthModalOpen(false);
    setCurrentView("app");
    setAccountOpen(false);
    await loadChatHistory();
    if (!userData.avatar_url) {
      setProfilePhoto(null);
      return;
    }
    try {
      setProfilePhoto(
        userData.avatar_url === "/api/auth/me/avatar"
          ? await fetchProfileAvatar()
          : userData.avatar_url
      );
    } catch (err) {
      console.warn("Could not load profile photo:", err);
    }
  };

  const handleLogout = () => {
    abortStream.current?.();
    abortStream.current = null;
    setLoading(false);
    setThoughts([]);
    setStreamingSources([]);
    streamingSourcesRef.current = [];
    localStorage.removeItem("access_token");
    setUser(null);
    setProfilePhoto(null);
    setAvatarError(null);
    setChatError(null);
    setSavedChats([]);
    setMessages([]);
    setCurrentSessionId("");
    setAccountOpen(false);
    setCurrentView("landing");
  };

  const handleProfilePhotoChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
      setAvatarError("Choose a PNG, JPEG, or WebP image.");
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setAvatarError("Profile photos must be 2 MB or smaller.");
      return;
    }

    setAvatarUploading(true);
    setAvatarError(null);
    try {
      const profile = await uploadProfileAvatar(file);
      setUser(profile);
      setProfilePhoto(await fetchProfileAvatar());
    } catch (err) {
      setAvatarError(err instanceof Error ? err.message : "Could not upload profile photo.");
    } finally {
      setAvatarUploading(false);
    }
  };

  const handleSubmit = async (userPrompt?: string) => {
    const textToSend = userPrompt || query;
    if (!textToSend.trim() || loading) return;

    abortStream.current?.();
    abortStream.current = null;

    const userMessage: ChatWindowMessage = { role: "user", content: textToSend };
    setMessages((prev) => [...prev, userMessage]);
    setQuery("");
    setLoading(true);
    setThoughts([]);
    setStreamingSources([]);
    streamingSourcesRef.current = [];

    setMessages((prev) => [
      ...prev,
      { role: "assistant", content: "", isStreaming: true },
    ]);

    abortStream.current = streamResearchQuery(
      {
        query: textToSend,
        reasoning_mode: reasoningMode,
        session_id: currentSessionId || undefined,
      },
      {
        onThought: (text) => setThoughts((prev) => [...prev, text]),

        onSource: (src) => {
          if (streamingSourcesRef.current.some((source) => source.source_id === src.source_id)) {
            return;
          }
          const next = [...streamingSourcesRef.current, src];
          streamingSourcesRef.current = next;
          setStreamingSources(next);
        },

        onToken: (token) =>
          setMessages((prev) => {
            const updated = [...prev];
            const last = updated[updated.length - 1];
            if (last?.isStreaming) {
              updated[updated.length - 1] = { ...last, content: last.content + token };
            }
            return updated;
          }),

        onReplace: (answer) =>
          setMessages((prev) => {
            const updated = [...prev];
            const last = updated[updated.length - 1];
            if (last?.isStreaming) {
              updated[updated.length - 1] = { ...last, content: answer };
            }
            return updated;
          }),

        onDone: (payload) => {
          if (payload.session_id && !currentSessionId) {
            setCurrentSessionId(payload.session_id);
          }
          const completedSources = streamingSourcesRef.current;
          setMessages((prev) => {
            const updated = [...prev];
            const last = updated[updated.length - 1];
            if (last?.isStreaming) {
              updated[updated.length - 1] = {
                ...last,
                isStreaming: false,
                key_findings: payload.key_findings,
                sources: completedSources,
              };
            }
            return updated;
          });
          setThoughts([]);
          setStreamingSources([]);
          streamingSourcesRef.current = [];
          setLoading(false);
          if (user) {
            loadChatHistory();
          }
          abortStream.current = null;
        },

        onError: (message) => {
          setQuery(textToSend);
          setMessages((prev) => {
            const updated = [...prev];
            const last = updated[updated.length - 1];
            if (last?.isStreaming) {
              updated[updated.length - 1] = {
                role: "assistant",
                content: message || "The research request failed. Please try again.",
                isError: true,
              };
            } else {
              updated.push({
                role: "assistant",
                content: message || "The research request failed. Please try again.",
                isError: true,
              });
            }
            return updated;
          });
          setThoughts([]);
          setStreamingSources([]);
          streamingSourcesRef.current = [];
          setLoading(false);
          abortStream.current = null;
        },
      },
    );
  };

  const handleCancelStream = () => {
    abortStream.current?.();
    abortStream.current = null;
    setLoading(false);
    setThoughts([]);
    setMessages((prev) => {
      const updated = [...prev];
      const last = updated[updated.length - 1];
      if (last?.isStreaming) {
        if (last.content.trim()) {
          updated[updated.length - 1] = {
            ...last,
            isStreaming: false,
            sources: streamingSourcesRef.current,
            content: `${last.content}\n\n*(Generation stopped)*`,
          };
        } else {
          updated[updated.length - 1] = {
            role: "assistant",
            content: "Research request was cancelled.",
            isError: true,
          };
        }
      }
      return updated;
    });
    setStreamingSources([]);
    streamingSourcesRef.current = [];
  };

  const startNewChat = () => {
    abortStream.current?.();
    abortStream.current = null;
    setLoading(false);
    setExportError(null);
    setMessages([]);
    setQuery("");
    setCurrentSessionId("");
    setChatError(null);
    setUploadError(null);
    setThoughts([]);
    setStreamingSources([]);
    streamingSourcesRef.current = [];
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!user) {
      setUploadError("Sign in to upload PDFs to a research session.");
      handleOpenAuth("login");
      return;
    }
    if (!file.name.toLowerCase().endsWith(".pdf")) {
      setUploadError("Only PDF files are supported.");
      return;
    }
    if (file.size > 20 * 1024 * 1024) {
      setUploadError("File size exceeds 20 MB limit.");
      return;
    }
    setUploadingFile(true);
    setUploadError(null);
    try {
      const sessionId =
        currentSessionId || `sess_${crypto.randomUUID().replaceAll("-", "").slice(0, 12)}`;
      const result = await uploadPdfDocument(file, sessionId);
      if (!currentSessionId) {
        setCurrentSessionId(result.session_id);
      }
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: `Indexed PDF: ${result.filename}\n\nPages: ${result.page_count} · Characters: ${result.total_chars}\nReady for session-scoped retrieval.`,
        },
      ]);
    } catch (err: unknown) {
      console.warn("Upload error:", err);
      setUploadError(err instanceof Error ? err.message : "Upload failed.");
    } finally {
      setUploadingFile(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  if (currentView === "landing") {
    return (
      <>
        <LandingPage
          theme={theme}
          onThemeToggle={() => setTheme((current) => (current === "dark" ? "light" : "dark"))}
          onOpenApp={handleOpenApp}
          onOpenAuth={handleOpenAuth}
        />
        {authModalOpen && (
          <AuthModal
            initialMode={authMode}
            initialResetToken={initialResetToken}
            googleClientIdConfigured={googleClientIdConfigured}
            onClose={() => setAuthModalOpen(false)}
            onSuccess={handleAuthSuccess}
          />
        )}
      </>
    );
  }

  return (
    <div
      data-theme={theme}
      className={`studio-shell h-screen w-screen flex overflow-hidden ${sidebarOpen ? "sidebar-open" : ""}`}
    >
      {/* ===================== SIDEBAR ===================== */}
      <aside
        className={`${
          sidebarOpen ? "is-open border-r" : "is-closed border-r-0"
        } studio-sidebar h-full flex flex-col shrink-0 justify-between overflow-hidden z-20`}
      >
        <div className="studio-sidebar__inner flex-1 flex flex-col min-w-0">
          <div className="studio-brand flex items-center justify-between">
            <button
              type="button"
              onClick={() => setCurrentView("landing")}
              className="flex items-center gap-2.5 bg-transparent border-0 text-left"
              title="Back to landing page"
            >
              <div className="w-7 h-7 rounded-full glow-orb-amber flex items-center justify-center">
                <Bot size={14} className="text-[#140a05]" />
              </div>
              <span className="font-semibold text-base tracking-wider uppercase text-[var(--text-primary)]">
                SYNTR<span className="text-[var(--brand-accent)]">IX</span>
              </span>
            </button>

            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              title="Close Sidebar"
              aria-label="Close Sidebar"
              className="text-[var(--text-subtle)] hover:text-[var(--text-primary)] transition-colors p-1.5 rounded-lg"
            >
              <PanelLeftClose size={16} />
            </button>
          </div>

          <button
            type="button"
            onClick={startNewChat}
            className="studio-new-chat w-full flex items-center gap-2.5 px-3.5 py-2.5 text-xs font-medium mb-5 active:scale-[0.98]"
          >
            <Plus size={15} className="text-[var(--brand-accent-ink)]" />
            <span>New research</span>
          </button>

          <label className="studio-sidebar-search">
            <Search size={14} aria-hidden="true" />
            <input
              type="search"
              value={historySearch}
              onChange={(event) => setHistorySearch(event.target.value)}
              placeholder="Search sessions"
              aria-label="Search saved research sessions"
            />
          </label>

          <div className="studio-history flex-1 overflow-y-auto">
            <span className="studio-section-label uppercase">Recent Sessions</span>
            {chatError && (
              <div
                role="alert"
                className="mt-2 mx-1 rounded-lg border border-rose-500/30 bg-rose-950/30 px-2.5 py-2 text-[11px] text-rose-300 flex items-start justify-between gap-2"
              >
                <span>{chatError}</span>
                <button
                  type="button"
                  onClick={() => setChatError(null)}
                  className="text-rose-200 hover:text-white shrink-0"
                  aria-label="Dismiss chat error"
                >
                  ×
                </button>
              </div>
            )}

            <div className="mt-2.5 space-y-1">
              {filteredChats.length > 0 ? (
                filteredChats.map((chat) => (
                  <div
                    key={chat.id}
                    onClick={() => handleSelectChat(chat.id, chat.title)}
                    className={`studio-history__item group w-full flex items-center justify-between px-3 py-2 rounded-xl text-[12px] cursor-pointer transition-colors ${
                      currentSessionId === chat.id ? "is-active" : ""
                    }`}
                  >
                    <span className="truncate pr-2">{chat.title}</span>
                    <button
                      type="button"
                      onClick={(e) => handleDeleteChat(e, chat.id)}
                      disabled={deletingChatId === chat.id}
                      title="Delete chat"
                      aria-label={`Delete ${chat.title}`}
                      className="text-[var(--text-subtle)] hover:text-rose-400 p-0.5 transition disabled:opacity-40"
                    >
                      {deletingChatId === chat.id ? (
                        <Loader2 size={12} className="animate-spin" />
                      ) : (
                        <Trash2 size={12} />
                      )}
                    </button>
                  </div>
                ))
              ) : (
                <p className="studio-history__empty px-2 py-3 text-xs leading-relaxed">
                  {historySearch.trim()
                    ? "No saved research matches your search."
                    : "Your saved research threads will appear here."}
                </p>
              )}
            </div>
          </div>

          <div className="studio-sidebar__footer">
            <div className="studio-sidebar__appearance">
              <span className="studio-sidebar__footer-label">Theme</span>
              <div className="studio-sidebar__appearance-control">
                <span>{theme === "dark" ? "Obsidian Amber" : "Warm Paper"}</span>
                <ThemeToggle
                  theme={theme}
                  onToggle={() => setTheme((current) => (current === "dark" ? "light" : "dark"))}
                />
              </div>
            </div>

            <div className="studio-sidebar__account" ref={accountMenuRef}>
              <input
                ref={profilePhotoInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleProfilePhotoChange}
                className="sr-only"
                tabIndex={-1}
              />
              {user ? (
                <button
                  type="button"
                  className="studio-account__trigger"
                  aria-expanded={accountOpen}
                  aria-controls="account-settings-panel"
                  aria-label="Toggle account settings"
                  onClick={() => setAccountOpen((open) => !open)}
                >
                  <span className="studio-account__avatar" aria-hidden="true">
                    {profilePhoto ? (
                      <img src={profilePhoto} alt="" />
                    ) : (
                      <span>{(user.name || user.email).slice(0, 1).toUpperCase()}</span>
                    )}
                  </span>
                  <span className="studio-account__name">{user.name || user.email}</span>
                  <ChevronDown size={14} className="studio-account__chevron" />
                </button>
              ) : (
                <div className="studio-sidebar__guest">
                  <span className="studio-sidebar__guest-icon">
                    <Bot size={15} />
                  </span>
                  <span className="studio-sidebar__guest-copy">
                    <strong>Research studio</strong>
                    <small>Sign in for PDFs & memory</small>
                  </span>
                  <button type="button" onClick={() => handleOpenAuth("login")}>
                    Sign in
                  </button>
                </div>
              )}

              {user && accountOpen && (
                <div
                  id="account-settings-panel"
                  className="studio-account__menu"
                  aria-label="Account settings"
                >
                  <div className="studio-account__menu-heading">Account settings</div>
                  <div className="studio-account__identity">
                    <span
                      className="studio-account__avatar studio-account__avatar--large"
                      aria-hidden="true"
                    >
                      {profilePhoto ? (
                        <img src={profilePhoto} alt="" />
                      ) : (
                        <span>{(user.name || user.email).slice(0, 1).toUpperCase()}</span>
                      )}
                    </span>
                    <div className="studio-account__identity-copy">
                      <strong>{user.name || "Researcher"}</strong>
                      <span>{user.email}</span>
                    </div>
                  </div>
                  <div className="studio-account__details">
                    {user.workspace_name && (
                      <div>
                        <span>Workspace</span>
                        <strong>{user.workspace_name}</strong>
                      </div>
                    )}
                    {user.research_domain && (
                      <div>
                        <span>Research area</span>
                        <strong>{user.research_domain}</strong>
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    className="studio-account__menu-action"
                    onClick={() => profilePhotoInputRef.current?.click()}
                    disabled={avatarUploading}
                  >
                    {avatarUploading ? (
                      <Loader2 size={15} className="animate-spin" />
                    ) : (
                      <Upload size={15} />
                    )}
                    {avatarUploading ? "Uploading photo…" : "Change profile photo"}
                  </button>
                  {avatarError && (
                    <p className="studio-account__error" role="alert">
                      {avatarError}
                    </p>
                  )}
                  <button
                    type="button"
                    className="studio-account__menu-action studio-account__menu-action--logout"
                    onClick={handleLogout}
                  >
                    <LogOut size={15} />
                    Sign out
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </aside>

      {sidebarOpen && (
        <button
          type="button"
          className="studio-mobile-backdrop"
          aria-label="Close navigation"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* ===================== MAIN STUDIO CANVAS ===================== */}
      <main className="studio-main flex-1 h-full flex flex-col justify-between overflow-hidden relative">
        <ObsidianBackdrop variant="studio" />

        {/* Top Header Bar */}
        <header className="studio-header w-full flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            {!sidebarOpen && (
              <button
                type="button"
                onClick={() => setSidebarOpen(true)}
                title="Open Sidebar"
                aria-label="Open sidebar"
                className="chat-window-toolbar__btn"
              >
                <PanelLeftOpen size={15} />
              </button>
            )}

            <div className="studio-breadcrumb">
              <span className="bracket-tag">workspace</span>
              <span className="studio-breadcrumb__divider">/</span>
              <strong>Research Studio</strong>
            </div>
          </div>

          <div className="studio-status-pills">
            <span className="studio-status-pill studio-status-pill--guarded">
              <ShieldCheck size={12} />
              <span>NeMo Rails</span>
            </span>
            <span className="studio-status-pill">
              <Database size={12} />
              <span>Pinecone Ready</span>
            </span>
            <span className="studio-status-pill studio-status-pill--mode">
              <Sparkles size={12} />
              <span>{reasoningMode === "deep_think" ? "Deep Think" : "Standard"}</span>
            </span>
          </div>
        </header>

        {/* Central Content */}
        <div className="studio-content flex-1 flex flex-col items-center justify-center w-full mx-auto">
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,application/pdf"
            onChange={handleFileUpload}
            disabled={uploadingFile}
            className="sr-only"
          />

          {messages.length === 0 ? (
            <motion.div
              className="studio-home w-full flex flex-col items-center text-center"
              initial={reduceMotion ? false : { opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
            >
              <div className="studio-home__mark mb-5">
                <Sparkles size={24} strokeWidth={1.7} />
              </div>

              <span className="bracket-tag mb-3">research without guesswork</span>

              <h1 className="studio-home__title">
                What are you <span>investigating?</span>
              </h1>
              <p className="studio-home__description mb-8">
                Ask a research question, upload a PDF paper, or compare conflicting academic
                evidence with live verified citations.
              </p>

              {/* Main Frosted Glass Composer */}
              <div className="studio-composer w-full p-4 text-left mb-7">
                <div className="flex items-start gap-3 mb-4">
                  <Sparkles size={17} className="text-[var(--brand-accent-ink)] shrink-0 mt-1.5" />
                  <input
                    type="text"
                    maxLength={2000}
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && handleSubmit()}
                    placeholder="Ask a research question..."
                    aria-label="Research question"
                    className="studio-composer__input w-full bg-transparent outline-none font-normal"
                  />
                </div>

                <div className="studio-composer__footer flex items-center justify-between pt-3">
                  <div className="flex items-center gap-2 flex-wrap">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={uploadingFile}
                      className="studio-composer__action flex items-center gap-2 px-3.5 py-2 text-xs disabled:opacity-50"
                      aria-label="Upload a research PDF"
                    >
                      {uploadingFile ? (
                        <Loader2 size={14} className="animate-spin" />
                      ) : (
                        <Upload size={14} />
                      )}
                      <span>{uploadingFile ? "Uploading PDF…" : "Add a paper"}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        setReasoningMode(reasoningMode === "deep_think" ? "standard" : "deep_think")
                      }
                      className={`studio-composer__action flex items-center gap-2 px-3.5 py-2 text-xs ${
                        reasoningMode === "deep_think" ? "is-selected" : ""
                      }`}
                    >
                      <Sparkles size={14} />
                      <span>{reasoningMode === "deep_think" ? "Deep Think" : "Standard"}</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleSubmit()}
                    disabled={loading || !query.trim()}
                    className="studio-submit flex items-center justify-center gap-1.5"
                  >
                    {loading ? <Loader2 size={15} className="animate-spin" /> : <span>Research</span>}
                    {!loading && <ArrowUpRight size={15} />}
                  </button>
                </div>
              </div>

              {uploadError && (
                <p className="studio-inline-error mb-5" role="alert">
                  {uploadError}
                </p>
              )}

              <div className="studio-prompt-grid w-full grid grid-cols-1 md:grid-cols-3">
                {quickActionCards.map((card, idx) => {
                  const Icon = card.icon;
                  return (
                    <motion.button
                      key={card.title}
                      type="button"
                      onClick={() => handleSubmit(card.prompt)}
                      initial={reduceMotion ? false : { opacity: 0, y: 14 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.35, delay: 0.08 * idx }}
                      className="studio-prompt-card p-5 text-left cursor-pointer group"
                    >
                      <div className="flex items-center justify-between mb-3.5">
                        <div className="studio-prompt-card__icon w-9 h-9 rounded-xl flex items-center justify-center">
                          <Icon size={16} />
                        </div>
                        <span className="font-mono text-[11px] text-[var(--text-subtle)]">
                          {card.index}
                        </span>
                      </div>
                      <h4 className="text-sm font-semibold text-[var(--text-primary)] mb-1.5 group-hover:text-[var(--brand-accent-ink)] transition">
                        {card.title}
                      </h4>
                      <p className="text-[11.5px] text-[var(--text-secondary)] line-clamp-2 leading-relaxed">
                        {card.desc}
                      </p>
                    </motion.button>
                  );
                })}
              </div>
            </motion.div>
          ) : (
            <ChatWindow
              messages={messages}
              query={query}
              onQueryChange={setQuery}
              onSubmit={handleSubmit}
              onCancelStream={handleCancelStream}
              loading={loading}
              thoughts={thoughts}
              streamingSources={streamingSources}
              reasoningMode={reasoningMode}
              onToggleReasoningMode={() =>
                setReasoningMode(reasoningMode === "deep_think" ? "standard" : "deep_think")
              }
              uploadingFile={uploadingFile}
              uploadError={uploadError}
              onTriggerUpload={() => fileInputRef.current?.click()}
              canExportReport={canExportReport}
              exportError={exportError}
              onExportMarkdown={handleMarkdownExport}
              onExportPdf={handlePdfExport}
              isAuthenticated={Boolean(user)}
              onSaveToMemory={handleSaveToMemory}
            />
          )}
        </div>
      </main>

      {/* Auth Modal */}
      {authModalOpen && (
        <AuthModal
          initialMode={authMode}
          initialResetToken={initialResetToken}
          googleClientIdConfigured={googleClientIdConfigured}
          onClose={() => setAuthModalOpen(false)}
          onSuccess={handleAuthSuccess}
        />
      )}
    </div>
  );
}
