import { useState, useEffect, useRef } from "react";
import {
  Plus,
  BookOpen,
  GitCompareArrows,
  Lightbulb,
  Sparkles,
  ChevronDown,
  ArrowUp,
  ArrowUpRight,
  Loader2,
  CheckCircle2,
  ExternalLink,
  Bot,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  Trash2,
  Upload,
  Download,
  Printer,
  Search,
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
} from "./api";
import { LandingPage } from "./components/LandingPage";
import { AuthModal, type AuthModalMode } from "./components/AuthModal";
import { ThemeToggle, type ThemeMode } from "./components/ThemeToggle";
import {
  downloadResearchReportMarkdown,
  openResearchReportPdf,
} from "./reportExport";

interface Message {
  role: "user" | "assistant";
  content: string;
  sources?: ResearchResponse["sources"];
  key_findings?: string[];
  isError?: boolean;
  isStreaming?: boolean;
}

interface AppProps {
  googleClientIdConfigured?: boolean;
}

function getInitialResetRouteState(): {
  isResetRoute: boolean;
  token: string;
} {
  const url = new URL(window.location.href);
  const tokenParam = url.searchParams.get("token") || "";
  const isResetRoute = url.pathname === "/reset-password" || Boolean(tokenParam);
  return { isResetRoute, token: tokenParam };
}

export default function App({ googleClientIdConfigured = false }: AppProps) {
  const [initialResetRoute] = useState(() => getInitialResetRouteState());
  const [theme, setTheme] = useState<ThemeMode>(() =>
    localStorage.getItem("syntrix-theme") === "light" ? "light" : "dark"
  );

  // Signed-out visitors start on the public landing page; signed-in users return to the studio.
  const [currentView, setCurrentView] = useState<"app" | "landing">(() =>
    localStorage.getItem("access_token") ? "app" : "landing"
  );
  
  // Sidebar Toggle State
  const [sidebarOpen, setSidebarOpen] = useState(() => window.innerWidth > 760);

  // Auth state
  const [authModalOpen, setAuthModalOpen] = useState(() => initialResetRoute.isResetRoute);
  const [authMode, setAuthMode] = useState<AuthModalMode>(() =>
    initialResetRoute.isResetRoute ? "reset" : "signup"
  );
  const [initialResetToken, setInitialResetToken] = useState(() => initialResetRoute.token);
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
  const [messages, setMessages] = useState<Message[]>([]);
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
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.colorScheme = theme;
    localStorage.setItem("syntrix-theme", theme);
  }, [theme]);

  useEffect(() => {
    if (initialResetRoute.isResetRoute) {
      window.history.replaceState({}, document.title, "/");
    }
  }, [initialResetRoute.isResetRoute]);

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

        const imageUrl = profile.avatar_url === "/api/auth/me/avatar"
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

  const quickActionCards = [
    {
      title: "Explore a topic",
      desc: "Build a concise overview from current web and academic sources.",
      icon: BookOpen,
      prompt: "Give me an overview of recent research on autonomous AI agents."
    },
    {
      title: "Compare evidence",
      desc: "Surface shared findings and differences across retrieved sources.",
      icon: GitCompareArrows,
      prompt: "Compare the evidence for agentic RAG and traditional vector RAG."
    },
    {
      title: "Find research gaps",
      desc: "Review what sources cover and where unanswered questions remain.",
      icon: Lightbulb,
      prompt: "What open research questions remain in reliable AI research agents?"
    }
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
      setProfilePhoto(userData.avatar_url === "/api/auth/me/avatar"
        ? await fetchProfileAvatar()
        : userData.avatar_url);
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

    // Cancel any in-flight stream
    abortStream.current?.();
    abortStream.current = null;

    const userMessage: Message = { role: "user", content: textToSend };
    setMessages((prev) => [...prev, userMessage]);
    setQuery("");
    setLoading(true);
    setThoughts([]);
    setStreamingSources([]);
    streamingSourcesRef.current = [];

    // Placeholder assistant bubble that fills in as tokens arrive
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
    if (!file.name.toLowerCase().endsWith('.pdf')) {
      setUploadError('Only PDF files are supported.');
      return;
    }
    if (file.size > 20 * 1024 * 1024) {
      setUploadError('File size exceeds 20 MB limit.');
      return;
    }
    setUploadingFile(true);
    setUploadError(null);
    try {
      const sessionId = currentSessionId || `sess_${crypto.randomUUID().replaceAll("-", "").slice(0, 12)}`;
      const result = await uploadPdfDocument(file, sessionId);
      if (!currentSessionId) {
        setCurrentSessionId(result.session_id);
      }
      setMessages((prev) => [...prev, { role: "assistant", content: `📄 ${result.filename}\n\nPages: ${result.page_count} | Chars: ${result.total_chars}` }]);
    } catch (err: any) {
      console.warn('Upload error:', err);
      setUploadError(err.message || 'Upload failed.');
    } finally {
      setUploadingFile(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  if (currentView === "landing") {
    return (
      <>
        <LandingPage
          theme={theme}
          onThemeToggle={() => setTheme((current) => current === "dark" ? "light" : "dark")}
          onOpenApp={() => setCurrentView("app")}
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
    <div data-theme={theme} className={`studio-shell h-screen w-screen bg-[#070a0e] text-white flex overflow-hidden ${sidebarOpen ? "sidebar-open" : ""}`}>
      
      {/* ===================== SIDEBAR ===================== */}
      <aside
        className={`${
          sidebarOpen ? "is-open border-r" : "is-closed border-r-0"
        } studio-sidebar transition-all duration-300 ease-in-out h-full bg-[#090c10] border-white/[0.07] flex flex-col shrink-0 justify-between overflow-hidden z-20`}
      >
        <div className="studio-sidebar__inner p-5 flex-1 flex flex-col min-w-0">
          <div className="studio-brand flex items-center justify-between mb-7">
            <div className="flex items-center gap-2.5">
              <div className="w-6 h-6 rounded-full glow-orb-blue flex items-center justify-center shadow-md">
                <Bot size={14} className="text-[#102328]" />
              </div>
              <span className="font-semibold text-base tracking-wide text-white">
                Syntrix
              </span>
            </div>
            <div className="flex items-center gap-1">
              <button
                onClick={() => setSidebarOpen(false)}
                title="Close Sidebar"
                className="text-gray-400 hover:text-white transition-colors p-1.5 rounded-lg hover:bg-white/5"
              >
                <PanelLeftClose size={16} />
              </button>
            </div>
          </div>

          <button
            onClick={startNewChat}
            className="studio-new-chat w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] text-gray-200 text-xs font-medium border border-white/[0.06] transition-all duration-200 mb-7 shadow-inner active:scale-[0.98]"
          >
            <Plus size={15} />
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
            <span className="studio-section-label text-[11px] font-bold tracking-wider text-gray-500 uppercase px-1">
              Recent
            </span>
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
                    className={`studio-history__item group w-full flex items-center justify-between px-3 py-2 rounded-lg text-[12px] cursor-pointer transition-colors ${
                      currentSessionId === chat.id
                        ? "bg-white/[0.08] text-cyan-200 font-medium"
                        : "text-gray-400 hover:text-gray-200 hover:bg-white/[0.03]"
                    }`}
                  >
                    <span className="truncate pr-2">{chat.title}</span>
                    <button
                      onClick={(e) => handleDeleteChat(e, chat.id)}
                      disabled={deletingChatId === chat.id}
                      title="Delete chat"
                      aria-label={`Delete ${chat.title}`}
                      className="opacity-0 group-hover:opacity-100 text-gray-500 hover:text-red-400 p-0.5 transition disabled:opacity-40"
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
                <p className="studio-history__empty px-2 py-3 text-xs leading-relaxed text-gray-500">
                  {historySearch.trim()
                    ? "No saved research matches your search."
                    : "Your saved research will appear here."}
                </p>
              )}
            </div>
          </div>

          <div className="studio-sidebar__footer">
            <div className="studio-sidebar__appearance">
              <span className="studio-sidebar__footer-label">Appearance</span>
              <div className="studio-sidebar__appearance-control">
                <span>{theme === "dark" ? "Dark mode" : "Light mode"}</span>
                <ThemeToggle
                  theme={theme}
                  onToggle={() => setTheme((current) => current === "dark" ? "light" : "dark")}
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
                    {profilePhoto
                      ? <img src={profilePhoto} alt="" />
                      : <span>{(user.name || user.email).slice(0, 1).toUpperCase()}</span>}
                  </span>
                  <span className="studio-account__name">{user.name || user.email}</span>
                  <ChevronDown size={14} className="studio-account__chevron" />
                </button>
              ) : (
                <div className="studio-sidebar__guest">
                  <span className="studio-sidebar__guest-icon"><Bot size={15} /></span>
                  <span className="studio-sidebar__guest-copy">
                    <strong>Research workspace</strong>
                    <small>Sign in to save your sessions</small>
                  </span>
                  <button type="button" onClick={() => handleOpenAuth("login")}>Sign in</button>
                </div>
              )}
              {user && accountOpen && (
                <div id="account-settings-panel" className="studio-account__menu" aria-label="Account settings">
                  <div className="studio-account__menu-heading">Account settings</div>
                  <div className="studio-account__identity">
                    <span className="studio-account__avatar studio-account__avatar--large" aria-hidden="true">
                      {profilePhoto
                        ? <img src={profilePhoto} alt="" />
                        : <span>{(user.name || user.email).slice(0, 1).toUpperCase()}</span>}
                    </span>
                    <div className="studio-account__identity-copy">
                      <strong>{user.name || "Researcher"}</strong>
                      <span>{user.email}</span>
                    </div>
                  </div>
                  <div className="studio-account__details">
                    {user.workspace_name && (
                      <div><span>Workspace</span><strong>{user.workspace_name}</strong></div>
                    )}
                    {user.research_domain && (
                      <div><span>Research area</span><strong>{user.research_domain}</strong></div>
                    )}
                  </div>
                  <button
                    type="button"
                    className="studio-account__menu-action"
                    onClick={() => profilePhotoInputRef.current?.click()}
                    disabled={avatarUploading}
                  >
                    {avatarUploading ? <Loader2 size={15} className="animate-spin" /> : <Upload size={15} />}
                    {avatarUploading ? "Uploading photo…" : "Change profile photo"}
                  </button>
                  {avatarError && <p className="studio-account__error" role="alert">{avatarError}</p>}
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

      {/* ===================== MAIN CONTENT AREA ===================== */}
      <main className="studio-main flex-1 h-full workspace-bg flex flex-col justify-between overflow-y-auto relative">
        
        {/* Top Header Bar */}
        <header className="studio-header w-full px-6 py-4 flex items-center justify-between shrink-0 z-10 border-b border-white/[0.04]">
          <div className="flex items-center gap-3">
            {/* Toggle Sidebar Button if closed */}
            {!sidebarOpen && (
              <button
                onClick={() => setSidebarOpen(true)}
                title="Open Sidebar"
                aria-label="Open sidebar"
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.09] text-xs text-gray-300 border border-white/[0.08] transition"
              >
                <PanelLeftOpen size={15} />
              </button>
            )}

            <div className="studio-breadcrumb">
              <span>Workspace</span>
              <span className="studio-breadcrumb__divider">/</span>
              <strong>Research studio</strong>
            </div>
          </div>

        </header>

        {/* Central Content */}
        <div className="studio-content flex-1 flex flex-col items-center justify-center px-6 lg:px-16 w-full max-w-4xl mx-auto z-10 py-6">
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,application/pdf"
            onChange={handleFileUpload}
            disabled={uploadingFile}
            className="sr-only"
          />
          
          {messages.length === 0 ? (
            <div className="studio-home w-full flex flex-col items-center text-center">
              
              <div className="studio-home__mark mb-5">
                <div className="studio-home__mark-icon">
                  <Sparkles size={24} strokeWidth={1.6} />
                </div>
              </div>

              <h3 className="studio-home__eyebrow text-xs md:text-sm font-semibold tracking-[0.25em] text-gray-400 uppercase mb-2">
                RESEARCH, MADE CLEAR
              </h3>
              <h1 className="studio-home__title text-2xl md:text-3xl lg:text-4xl font-normal text-white tracking-tight mb-3">
                What are you curious about?
              </h1>
              <p className="studio-home__description mb-8">
                Explore a question, compare findings, or bring your own paper into the conversation.
              </p>

              <div className="studio-composer w-full input-pure-dark rounded-2xl p-4 text-left transition-all duration-200 mb-7">
                <div className="flex items-start gap-3 mb-4">
                  <Sparkles size={17} className="text-cyan-300 shrink-0 mt-1" />
                  <input
                    type="text"
                    maxLength={2000}
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && handleSubmit()}
                    placeholder="Ask a research question..."
                    aria-label="Research question"
                    className="studio-composer__input w-full bg-transparent text-gray-100 placeholder-gray-500 text-sm md:text-base outline-none font-normal"
                  />
                </div>

                <div className="studio-composer__footer flex items-center justify-between pt-3 border-t border-white/[0.04]">
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => fileInputRef.current?.click()}
                      disabled={uploadingFile}
                      className="studio-composer__action flex items-center gap-2 px-3 py-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] text-xs text-gray-300 transition disabled:opacity-50"
                      aria-label="Upload a research PDF"
                    >
                      {uploadingFile ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}
                      <span>{uploadingFile ? "Uploading PDF" : "Add a paper"}</span>
                    </button>

                    <button
                      onClick={() => setReasoningMode(reasoningMode === "deep_think" ? "standard" : "deep_think")}
                      className={`studio-composer__action flex items-center gap-2 px-3 py-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] text-xs text-gray-300 transition ${reasoningMode === "deep_think" ? "is-selected" : ""}`}
                    >
                      <Sparkles size={14} />
                      <span>{reasoningMode === "deep_think" ? "Deep Think" : "Standard"}</span>
                    </button>
                  </div>

                  <button
                    onClick={() => handleSubmit()}
                    disabled={loading || !query.trim()}
                    className="studio-submit flex items-center justify-center gap-2"
                  >
                    {loading ? <Loader2 size={15} className="animate-spin" /> : <span>Research</span>}
                    {!loading && <ArrowUpRight size={15} />}
                  </button>
                </div>
              </div>
              {uploadError && (
                <p className="studio-inline-error mb-5" role="alert">{uploadError}</p>
              )}

              <div className="studio-prompt-grid w-full grid grid-cols-1 md:grid-cols-3 gap-3.5">
                {quickActionCards.map((card, idx) => {
                  const Icon = card.icon;
                  return (
                    <div
                      key={idx}
                      onClick={() => handleSubmit(card.prompt)}
                      className="studio-prompt-card card-dark-pure rounded-2xl p-4 text-left cursor-pointer group transition-all duration-200"
                    >
                      <div className="flex items-center justify-between mb-3">
                        <div className="studio-prompt-card__icon w-8 h-8 rounded-xl bg-white/[0.04] border border-white/[0.05] flex items-center justify-center text-gray-400 group-hover:text-sky-400 transition">
                          <Icon size={15} />
                        </div>
                        <ArrowUpRight
                          size={15}
                          className="text-gray-500 group-hover:text-white transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                        />
                      </div>
                      <h4 className="text-xs md:text-sm font-semibold text-white mb-1 group-hover:text-cyan-200 transition">
                        {card.title}
                      </h4>
                      <p className="text-[11px] text-gray-400 line-clamp-2 leading-relaxed">
                        {card.desc}
                      </p>
                    </div>
                  );
                })}
              </div>

            </div>
          ) : (
            // Active Conversation Stream
            <>
            <div className="w-full flex items-center justify-between gap-3 border-b border-white/[0.06] pb-3 mb-2 shrink-0">
              <span className="text-xs font-medium text-gray-400">Research report</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleMarkdownExport}
                  disabled={!canExportReport}
                  aria-label="Download report as Markdown"
                  title="Download report as Markdown"
                  className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1.5 text-[11px] text-gray-300 transition hover:bg-white/[0.08] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Download size={13} />
                  <span>Markdown</span>
                </button>
                <button
                  type="button"
                  onClick={handlePdfExport}
                  disabled={!canExportReport}
                  aria-label="Print or save report as PDF"
                  title="Print or save report as PDF"
                  className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1.5 text-[11px] text-gray-300 transition hover:bg-white/[0.08] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Printer size={13} />
                  <span>Save PDF</span>
                </button>
              </div>
            </div>
            {exportError && (
              <p className="studio-inline-error mb-2 text-xs" role="alert">{exportError}</p>
            )}
            <div className="w-full flex-1 min-h-0 overflow-y-auto space-y-4 py-2 pr-2">
              {messages.map((msg, index) => (
                <div
                  key={index}
                  className={`studio-message flex flex-col ${
                    msg.role === "user" ? "items-end" : "items-start"
                  }`}
                >
                  {msg.role === "user" ? (
                    <div className="studio-message__user max-w-[80%] bg-[#121620] border border-white/[0.08] rounded-2xl px-4 py-2.5 text-xs md:text-sm text-gray-200">
                      {msg.content}
                    </div>
                  ) : msg.isError ? (
                    <div className="studio-message__error max-w-[95%] w-full bg-red-950/30 border border-red-500/30 rounded-2xl p-5 text-xs md:text-sm text-red-300 shadow-lg">
                      <div className="flex items-center gap-2 mb-2 text-red-400 font-medium text-xs">
                        <Bot size={15} />
                        <span>Request Failed</span>
                      </div>
                      <p className="text-red-300 mb-3">{msg.content}</p>
                      <button
                        onClick={() => handleSubmit()}
                        disabled={loading || !query.trim()}
                        className="px-3 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.1] border border-white/[0.08] text-xs text-gray-300 transition disabled:opacity-40"
                      >
                        Retry
                      </button>
                    </div>
                  ) : (
                    <div className="studio-message__assistant max-w-[95%] w-full bg-[#0d1118] border border-white/[0.07] rounded-2xl p-5 text-xs md:text-sm text-gray-200 shadow-lg">
                      <div className="flex items-center gap-2 mb-3 text-sky-400 font-medium text-xs">
                        <Bot size={15} />
                        <span>Syntrix Research Agent</span>
                      </div>
                      
                      <div className="studio-message__body whitespace-pre-line leading-relaxed text-gray-300 mb-4">
                        {msg.content}
                      </div>

                      {msg.key_findings && msg.key_findings.length > 0 && (
                        <div className="mt-4 pt-3 border-t border-white/[0.06]">
                          <span className="text-[11px] font-semibold text-sky-400 uppercase tracking-wider block mb-2">
                            Key Synthesis Findings
                          </span>
                          <div className="space-y-1.5">
                            {msg.key_findings.map((finding, fIdx) => (
                              <div key={fIdx} className="flex items-start gap-2 text-xs text-gray-300">
                                <CheckCircle2 size={13} className="text-sky-400 shrink-0 mt-0.5" />
                                <span>{finding}</span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {msg.sources && msg.sources.length > 0 && (
                        <div className="mt-4 pt-3 border-t border-white/[0.06]">
                          <span className="text-[11px] font-semibold text-gray-400 uppercase tracking-wider block mb-2">
                            Verified Citations & Sources
                          </span>
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                            {msg.sources.map((src, sIdx) => (
                              <div
                                key={sIdx}
                                id={`source-${src.source_id}`}
                                className="studio-source bg-white/[0.03] border border-white/[0.05] rounded-xl p-2.5 text-xs hover:border-sky-400/30 transition"
                              >
                                <div className="flex items-center gap-2 mb-1">
                                  <span className="shrink-0 px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-400 font-mono text-[10px] font-semibold">
                                    {src.source_id}
                                  </span>
                                  {src.provider && (
                                    <span className="text-[10px] text-gray-500 uppercase tracking-wide">
                                      {src.provider}
                                    </span>
                                  )}
                                </div>
                                <div className="flex items-center justify-between text-gray-300 font-medium">
                                  <span className="truncate">{src.title}</span>
                                  {src.url && !src.url.startsWith("pdf://") && (
                                    <a href={src.url} target="_blank" rel="noopener noreferrer">
                                      <ExternalLink size={12} className="text-gray-500 shrink-0 ml-1 hover:text-sky-400 transition" />
                                    </a>
                                  )}
                                </div>
                                {src.snippet && (
                                  <p className="text-[11px] text-gray-400 mt-1 line-clamp-2">
                                    {src.snippet}
                                  </p>
                                )}
                                {(src.authors || src.year || src.doi) && (
                                  <p className="text-[10px] text-gray-500 mt-1">
                                    {[src.authors, src.year, src.doi].filter(Boolean).join(" · ")}
                                  </p>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ))}

              {loading && (
                <div className="studio-progress flex items-center gap-3 text-xs text-sky-400 bg-white/[0.04] border border-white/[0.06] rounded-xl px-4 py-2.5 w-fit">
                  <Loader2 size={14} className="animate-spin shrink-0" />
                  <div>
                    <span>{thoughts.at(-1) || "Searching sources and preparing a synthesis…"}</span>
                    {streamingSources.length > 0 && (
                      <span className="studio-progress__sources">{streamingSources.length} sources found</span>
                    )}
                  </div>
                </div>
              )}
            </div>
            </>
          )}

          {/* Bottom input during active conversation */}
          {messages.length > 0 && (
            <div className="studio-composer studio-composer--compact w-full mt-4 input-pure-dark rounded-2xl p-3 text-left shrink-0">
              {uploadError && <p className="studio-inline-error mb-3" role="alert">{uploadError}</p>}
              <div className="flex items-center gap-3">
                <input
                  type="text"
                  maxLength={2000}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && handleSubmit()}
                  placeholder="Ask a follow-up..."
                  aria-label="Ask a follow-up question"
                  className="studio-composer__input w-full bg-transparent text-gray-200 placeholder-gray-500 text-sm outline-none font-normal"
                />
                {loading ? (
                  <button
                    type="button"
                    onClick={handleCancelStream}
                    className="px-3 py-1.5 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/40 text-xs text-rose-200 font-medium transition shrink-0"
                    aria-label="Stop research stream"
                  >
                    Stop
                  </button>
                ) : (
                  <button
                    onClick={() => handleSubmit()}
                    disabled={!query.trim()}
                    className="studio-submit studio-submit--icon flex items-center justify-center"
                    aria-label="Send research question"
                  >
                    <ArrowUp size={16} />
                  </button>
                )}
              </div>
              <div className="studio-composer__compact-footer">
                <button
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploadingFile}
                  className="studio-composer__action flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs text-gray-300 transition disabled:opacity-50"
                >
                  {uploadingFile ? <Loader2 size={13} className="animate-spin" /> : <Upload size={13} />}
                  {uploadingFile ? "Uploading PDF" : "Add a paper"}
                </button>
                <button
                  onClick={() => setReasoningMode(reasoningMode === "deep_think" ? "standard" : "deep_think")}
                  className={`studio-composer__action flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs text-gray-300 transition ${reasoningMode === "deep_think" ? "is-selected" : ""}`}
                >
                  <Sparkles size={13} />
                  {reasoningMode === "deep_think" ? "Deep Think" : "Standard"}
                </button>
              </div>
            </div>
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
