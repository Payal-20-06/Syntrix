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
  ArrowUp,
  Loader2,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  Trash2,
  Upload,
  Search,
  SquarePen,
  Download,
  Printer,
  Sun,
  Moon,
  Paperclip,
  Home,
  FileText,
  Check,
  MessageSquareText,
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
import { type ThemeMode } from "./components/ThemeToggle";
import { ChatWindow, type ChatWindowMessage } from "./components/ChatWindow";
import { PaperStudio } from "./components/PaperStudio";
import {
  downloadResearchReportMarkdown,
  openResearchReportPdf,
} from "./reportExport";

interface AppProps {
  googleClientIdConfigured?: boolean;
}

export default function App({ googleClientIdConfigured = false }: AppProps) {
  const reduceMotion = useReducedMotion() === true;

  // SSR-safe initial states
  const [theme, setTheme] = useState<ThemeMode>("dark");
  const [currentView, setCurrentView] = useState<"app" | "landing">("landing");
  const [workspaceMode, setWorkspaceMode] = useState<"chat" | "paper">("chat");
  const [sharedPaperToken, setSharedPaperToken] = useState<string | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(true);
  const [searchVisible, setSearchVisible] = useState<boolean>(false);
  const [studioMenuOpen, setStudioMenuOpen] = useState<boolean>(false);
  const studioMenuRef = useRef<HTMLDivElement>(null);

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

    // Open shared research paper directly (?paper=<view_or_edit_token>) without requiring login
    const paperParam = url.searchParams.get("paper");
    if (paperParam && paperParam.trim()) {
      setSharedPaperToken(paperParam.trim());
      setWorkspaceMode("paper");
      setCurrentView("app");
      return;
    }

    // Allow opening directly into studio or paper writer via ?view=studio / ?view=paper
    const viewParam = url.searchParams.get("view");
    if (viewParam === "paper") {
      setWorkspaceMode("paper");
      setCurrentView("app");
      return;
    }
    if (viewParam === "studio") {
      setCurrentView("app");
      return;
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
    if (!studioMenuOpen) return;
    const closeOnOutsideClick = (event: PointerEvent) => {
      if (!studioMenuRef.current?.contains(event.target as Node)) {
        setStudioMenuOpen(false);
      }
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setStudioMenuOpen(false);
    };
    document.addEventListener("pointerdown", closeOnOutsideClick);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsideClick);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [studioMenuOpen]);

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
    setWorkspaceMode("chat");
    setSharedPaperToken(null);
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
    || "Syntrix Research";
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

  const quickSuggestions = [
    {
      label: "Survey autonomous AI research agents",
      icon: BookOpen,
      prompt: "Give me an overview of recent research on autonomous AI research agents.",
    },
    {
      label: "Compare agentic vs vector RAG",
      icon: GitCompareArrows,
      prompt: "Compare the evidence for agentic RAG and traditional vector RAG in a clean table.",
    },
    {
      label: "Open research gaps in LLM evals",
      icon: Lightbulb,
      prompt: "What open research questions remain in reliable AI research agents?",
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
    setWorkspaceMode("chat");
    setSharedPaperToken(null);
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
          content: `Indexed PDF: \`${result.filename}\`\n\n- **Pages:** ${result.page_count}\n- **Characters:** ${result.total_chars}\n\nAsk any question about this document.`,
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
          onOpenPaperStudio={() => {
            setWorkspaceMode("paper");
            setSharedPaperToken(null);
            setCurrentView("app");
          }}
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
    <div data-theme={theme} className="cgpt-shell">
      {/* ===================== EXACT CHATGPT LEFT SIDEBAR ===================== */}
      <aside className={`cgpt-sidebar ${sidebarOpen ? "is-open" : "is-closed"}`}>
        <div className="cgpt-sidebar__inner">
          {/* Top Brand Studio Switcher (ChatGPT / Codex style dropdown) + Search / Collapse */}
          <div className="cgpt-sidebar__top">
            <div className="relative" ref={studioMenuRef}>
              <button
                type="button"
                onClick={() => setStudioMenuOpen((open) => !open)}
                className="cgpt-brand-switch"
                aria-expanded={studioMenuOpen}
                aria-haspopup="menu"
                title="Switch Syntrix Studio"
              >
                <span className="syntrix-app-icon syntrix-app-icon--cgpt">
                  <img src="/syntrix-icon.png" alt="Syntrix" />
                </span>
                <span>{workspaceMode === "paper" ? "Paper Studio" : "Syntrix"}</span>
                <ChevronDown
                  size={14}
                  className={`text-[var(--cgpt-text-muted)] transition-transform ${
                    studioMenuOpen ? "rotate-180" : ""
                  }`}
                />
              </button>

              {studioMenuOpen && (
                <div className="cgpt-studio-dropdown" role="menu" aria-label="Switch studio">
                  <div className="px-2.5 py-1.5 text-[10.5px] font-medium uppercase tracking-wider text-[var(--cgpt-text-muted)]">
                    Studios
                  </div>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setWorkspaceMode("chat");
                      setSharedPaperToken(null);
                      setStudioMenuOpen(false);
                    }}
                    className={`cgpt-studio-option ${workspaceMode === "chat" ? "is-active" : ""}`}
                  >
                    <span className="cgpt-studio-option__icon">
                      <MessageSquareText size={15} />
                    </span>
                    <span className="flex-1 min-w-0 text-left">
                      <strong className="block text-[13px] font-medium text-[var(--cgpt-text)]">
                        Syntrix Chat
                      </strong>
                      <small className="block text-[11px] text-[var(--cgpt-text-muted)] truncate">
                        AI research agent, PDFs &amp; citations
                      </small>
                    </span>
                    {workspaceMode === "chat" && (
                      <Check size={14} className="text-[var(--cgpt-text)] shrink-0" />
                    )}
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setWorkspaceMode("paper");
                      setSharedPaperToken(null);
                      setStudioMenuOpen(false);
                    }}
                    className={`cgpt-studio-option ${workspaceMode === "paper" ? "is-active" : ""}`}
                  >
                    <span className="cgpt-studio-option__icon">
                      <FileText size={15} />
                    </span>
                    <span className="flex-1 min-w-0 text-left">
                      <strong className="block text-[13px] font-medium text-[var(--cgpt-text)]">
                        Paper Studio
                      </strong>
                      <small className="block text-[11px] text-[var(--cgpt-text-muted)] truncate">
                        Templates, LaTeX, plagiarism &amp; share
                      </small>
                    </span>
                    {workspaceMode === "paper" && (
                      <Check size={14} className="text-[var(--cgpt-text)] shrink-0" />
                    )}
                  </button>

                  <div className="my-1 border-t border-[var(--cgpt-border)]" />

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setStudioMenuOpen(false);
                      setCurrentView("landing");
                    }}
                    className="cgpt-studio-option"
                  >
                    <span className="cgpt-studio-option__icon">
                      <Home size={15} />
                    </span>
                    <span className="flex-1 min-w-0 text-left">
                      <strong className="block text-[12.5px] font-medium text-[var(--cgpt-text)]">
                        Home Overview
                      </strong>
                      <small className="block text-[11px] text-[var(--cgpt-text-muted)] truncate">
                        Return to Syntrix landing page
                      </small>
                    </span>
                  </button>
                </div>
              )}
            </div>

            <div className="flex items-center gap-0.5">
              <button
                type="button"
                onClick={() => setSearchVisible((v) => !v)}
                className="cgpt-icon-btn"
                title="Search chats"
                aria-label="Search chats"
              >
                <Search size={16} />
              </button>
              <button
                type="button"
                onClick={() => setSidebarOpen(false)}
                className="cgpt-icon-btn"
                title="Close sidebar"
                aria-label="Close sidebar"
              >
                <PanelLeftClose size={16} />
              </button>
            </div>
          </div>

          {/* Primary Flat Navigation Actions */}
          <div className="space-y-0.5">
            <button
              type="button"
              onClick={startNewChat}
              className={`cgpt-nav-item ${workspaceMode === "chat" ? "bg-[var(--cgpt-active)]" : ""}`}
            >
              <SquarePen size={16} />
              <span>New chat</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setWorkspaceMode("paper");
                setSharedPaperToken(null);
              }}
              className={`cgpt-nav-item ${workspaceMode === "paper" ? "bg-[var(--cgpt-active)]" : ""}`}
            >
              <FileText size={16} />
              <span>Paper Writer</span>
            </button>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploadingFile}
              className="cgpt-nav-item"
            >
              {uploadingFile ? (
                <Loader2 size={16} className="animate-spin" />
              ) : (
                <Paperclip size={16} />
              )}
              <span>{uploadingFile ? "Uploading PDF…" : "Upload PDF"}</span>
            </button>

            <button
              type="button"
              onClick={() =>
                setReasoningMode(reasoningMode === "deep_think" ? "standard" : "deep_think")
              }
              className="cgpt-nav-item"
            >
              <Sparkles size={16} />
              <span>Mode: {reasoningMode === "deep_think" ? "Deep Think" : "Auto"}</span>
            </button>

            <button
              type="button"
              onClick={() => setCurrentView("landing")}
              className="cgpt-nav-item"
            >
              <Home size={16} />
              <span>Studio Overview</span>
            </button>
          </div>

          {searchVisible && (
            <label className="cgpt-search-box">
              <Search size={13} aria-hidden="true" />
              <input
                type="search"
                value={historySearch}
                onChange={(event) => setHistorySearch(event.target.value)}
                placeholder="Filter recents..."
                aria-label="Filter recent chats"
                autoFocus
              />
            </label>
          )}

          {/* Recents List */}
          <div className="cgpt-chat-list mt-2">
            <span className="cgpt-section-label">Recents</span>

            {chatError && (
              <div
                role="alert"
                className="mx-2 my-1.5 rounded-lg border border-rose-500/30 bg-rose-950/30 px-2.5 py-2 text-[11px] text-rose-300 flex items-start justify-between gap-2"
              >
                <span>{chatError}</span>
                <button
                  type="button"
                  onClick={() => setChatError(null)}
                  className="text-rose-200 hover:text-white shrink-0"
                  aria-label="Dismiss error"
                >
                  ×
                </button>
              </div>
            )}

            <div className="space-y-0.5">
              {filteredChats.length > 0 ? (
                filteredChats.map((chat) => {
                  const isActive = currentSessionId === chat.id;
                  return (
                    <div
                      key={chat.id}
                      onClick={() => handleSelectChat(chat.id, chat.title)}
                      className={`cgpt-chat-item ${isActive ? "is-active" : ""}`}
                    >
                      <span className="truncate">{chat.title}</span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {isActive && loading && <span className="cgpt-chat-item__dot" />}
                        <button
                          type="button"
                          onClick={(e) => handleDeleteChat(e, chat.id)}
                          disabled={deletingChatId === chat.id}
                          title="Delete chat"
                          aria-label={`Delete ${chat.title}`}
                          className="cgpt-chat-item__del"
                        >
                          {deletingChatId === chat.id ? (
                            <Loader2 size={12} className="animate-spin" />
                          ) : (
                            <Trash2 size={12} />
                          )}
                        </button>
                      </div>
                    </div>
                  );
                })
              ) : (
                <p className="px-2.5 py-2 text-xs text-[var(--cgpt-text-muted)]">
                  {historySearch.trim() ? "No matching chats." : "No recent chats yet."}
                </p>
              )}
            </div>
          </div>

          {/* Bottom User Footer (exact ChatGPT bottom-left row) */}
          <div className="cgpt-sidebar__footer" ref={accountMenuRef}>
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
                className="cgpt-user-btn"
                aria-expanded={accountOpen}
                onClick={() => setAccountOpen((open) => !open)}
              >
                <span className="cgpt-user-avatar" aria-hidden="true">
                  {profilePhoto ? (
                    <img src={profilePhoto} alt="" />
                  ) : (
                    <span>{(user.name || user.email).slice(0, 2).toUpperCase()}</span>
                  )}
                </span>
                <span className="text-[12.5px] font-medium truncate flex-1">
                  {user.name || user.email}
                </span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => handleOpenAuth("login")}
                className="cgpt-user-btn"
              >
                <span className="cgpt-user-avatar" aria-hidden="true">
                  SY
                </span>
                <span className="text-[12.5px] font-medium truncate flex-1">Sign in</span>
              </button>
            )}

            {user && accountOpen && (
              <div className="cgpt-account-menu" aria-label="Account settings">
                <div className="px-2 pb-2 mb-2 border-b border-[var(--cgpt-border)]">
                  <div className="text-xs font-medium text-[var(--cgpt-text)] truncate">
                    {user.name || "Researcher"}
                  </div>
                  <div className="text-[11px] text-[var(--cgpt-text-muted)] truncate">
                    {user.email}
                  </div>
                </div>

                <button
                  type="button"
                  className="cgpt-account-action"
                  onClick={() => profilePhotoInputRef.current?.click()}
                  disabled={avatarUploading}
                >
                  {avatarUploading ? (
                    <Loader2 size={14} className="animate-spin" />
                  ) : (
                    <Upload size={14} />
                  )}
                  <span>{avatarUploading ? "Uploading…" : "Change photo"}</span>
                </button>

                {avatarError && (
                  <p className="px-2 py-1 text-[11px] text-rose-400" role="alert">
                    {avatarError}
                  </p>
                )}

                <button
                  type="button"
                  className="cgpt-account-action text-rose-400"
                  onClick={handleLogout}
                >
                  <LogOut size={14} />
                  <span>Sign out</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </aside>

      {sidebarOpen && (
        <button
          type="button"
          className="cgpt-mobile-backdrop"
          aria-label="Close sidebar"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* ===================== PURE BLACK CHATGPT MAIN CANVAS ===================== */}
      <main className="cgpt-main">
        {/* Minimal Top Header Bar */}
        <header className="cgpt-header">
          <div className="flex items-center gap-1 min-w-0">
            {!sidebarOpen && (
              <button
                type="button"
                onClick={() => setSidebarOpen(true)}
                title="Open sidebar"
                aria-label="Open sidebar"
                className="cgpt-icon-btn"
              >
                <PanelLeftOpen size={17} />
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                if (!sidebarOpen) setSidebarOpen(true);
                setStudioMenuOpen((open) => !open);
              }}
              className="cgpt-header__title-btn"
              title="Switch between Syntrix Chat and Paper Studio"
            >
              <span className="truncate">
                {workspaceMode === "paper" ? "Paper Studio" : activeReportTitle}
              </span>
              <ChevronDown size={14} className="text-[var(--cgpt-text-muted)] shrink-0" />
            </button>
          </div>

          <div className="flex items-center gap-1">
            {workspaceMode === "chat" && (
              <>
                <button
                  type="button"
                  onClick={handleMarkdownExport}
                  disabled={!canExportReport}
                  title="Export Markdown"
                  aria-label="Export Markdown"
                  className="cgpt-icon-btn"
                >
                  <Download size={16} />
                </button>
                <button
                  type="button"
                  onClick={handlePdfExport}
                  disabled={!canExportReport}
                  title="Print / Save PDF"
                  aria-label="Export PDF"
                  className="cgpt-icon-btn"
                >
                  <Printer size={16} />
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}
              title={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
              aria-label="Toggle theme"
              className="cgpt-icon-btn"
            >
              {theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
            </button>
          </div>
        </header>

        <input
          ref={fileInputRef}
          type="file"
          accept=".pdf,application/pdf"
          onChange={handleFileUpload}
          disabled={uploadingFile}
          className="sr-only"
        />

        {workspaceMode === "paper" ? (
          <PaperStudio
            user={user}
            sharedToken={sharedPaperToken}
            onExitShared={() => {
              setSharedPaperToken(null);
              window.history.replaceState({}, document.title, "/");
            }}
            onRequireAuth={handleOpenAuth}
          />
        ) : messages.length === 0 ? (
          <motion.div
            className="cgpt-welcome"
            initial={reduceMotion ? false : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35 }}
          >
            <div className="syntrix-app-icon syntrix-app-icon--cgpt-hero mb-5">
              <img src="/syntrix-icon.png" alt="Syntrix" />
            </div>

            <h1 className="cgpt-welcome__title">
              {user?.first_name ? `What can I help with, ${user.first_name}?` : "What can I help with?"}
            </h1>

            {/* Exact Sleek Single-Pill Composer */}
            <div className="w-full">
              {uploadError && (
                <p className="text-xs text-rose-400 mb-2 px-3 text-center" role="alert">
                  {uploadError}
                </p>
              )}

              <div className="cgpt-composer-pill">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploadingFile}
                  className="cgpt-composer-plus"
                  title="Attach PDF paper"
                  aria-label="Attach PDF paper"
                >
                  {uploadingFile ? (
                    <Loader2 size={17} className="animate-spin" />
                  ) : (
                    <Plus size={19} />
                  )}
                </button>

                <input
                  type="text"
                  maxLength={2000}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && handleSubmit()}
                  placeholder="Ask Syntrix"
                  aria-label="Ask Syntrix"
                  className="cgpt-composer-input"
                />

                <button
                  type="button"
                  onClick={() =>
                    setReasoningMode(reasoningMode === "deep_think" ? "standard" : "deep_think")
                  }
                  className={`cgpt-mode-btn ${reasoningMode === "deep_think" ? "is-deep" : ""}`}
                >
                  <span>{reasoningMode === "deep_think" ? "Deep" : "Auto"}</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleSubmit()}
                  disabled={loading || !query.trim()}
                  className="cgpt-send-btn"
                  aria-label="Send message"
                >
                  {loading ? (
                    <Loader2 size={16} className="animate-spin" />
                  ) : (
                    <ArrowUp size={17} strokeWidth={2.4} />
                  )}
                </button>
              </div>
            </div>

            {/* Subtle Suggestion Chips */}
            <div className="cgpt-suggestion-row">
              {quickSuggestions.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.label}
                    type="button"
                    onClick={() => handleSubmit(item.prompt)}
                    className="cgpt-suggestion-chip"
                  >
                    <Icon size={14} />
                    <span>{item.label}</span>
                  </button>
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
            exportError={exportError}
            isAuthenticated={Boolean(user)}
            onSaveToMemory={handleSaveToMemory}
          />
        )}
      </main>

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
