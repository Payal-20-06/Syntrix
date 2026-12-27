"use client";

import { useState } from "react";
import { motion, AnimatePresence, useReducedMotion } from "motion/react";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Bot,
  ChevronRight,
  Database,
  Play,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { ThemeToggle, type ThemeMode } from "./ThemeToggle";

interface LandingPageProps {
  theme: ThemeMode;
  onThemeToggle: () => void;
  onOpenApp: (initialPrompt?: string) => void;
  onOpenAuth: (mode: "login" | "signup") => void;
}

export function LandingPage({
  theme,
  onThemeToggle,
  onOpenApp,
  onOpenAuth,
}: LandingPageProps) {
  const reduceMotion = useReducedMotion() === true;
  const [activeSlide, setActiveSlide] = useState(0);
  const [activeQuote, setActiveQuote] = useState(0);
  const [quickQuery, setQuickQuery] = useState("");

  const domainSlides = [
    {
      title: "Academic Literature",
      subtitle: "Synthesize arXiv preprints & web papers with verified [S1] citations.",
      image: "/images/research-bot-card.jpg",
      prompt: "Summarize recent advances in agentic RAG architectures.",
    },
    {
      title: "Private PDF Intelligence",
      subtitle: "Upload contracts, papers, or reports and interrogate every page securely.",
      image: "/images/bot-scholar.jpg",
      prompt: "How does session-scoped PDF RAG work in Syntrix?",
    },
    {
      title: "Enterprise Memory",
      subtitle: "Store durable semantic insights in serverless Pinecone vector memory.",
      image: "/images/ai-bubbles-3d.jpg",
      prompt: "Compare Pinecone serverless vector search vs traditional keyword search.",
    },
  ];

  const testimonials = [
    {
      quote:
        "Syntrix completely changed how our lab reviews papers. I upload a 30-page PDF, ask follow-up questions in plain English, and get clean cited summaries in seconds.",
      author: "Aarav S.",
      role: "ML Research Engineer",
    },
    {
      quote:
        "Having multi-turn ChatGPT-style clarity paired with live arXiv search, Pinecone memory, and NeMo guardrails saves me hours of tab-switching every single week.",
      author: "Maya K.",
      role: "AI Product Lead",
    },
    {
      quote:
        "The Deep Think workflow surfaces conflicting claims across sources automatically and exports clean Markdown and PDF briefs ready for team reviews.",
      author: "Daniel R.",
      role: "Systems Architect",
    },
  ];

  const handleQuickLaunch = (e: React.FormEvent) => {
    e.preventDefault();
    onOpenApp(quickQuery.trim() || undefined);
  };

  const nextSlide = () => setActiveSlide((prev) => (prev + 1) % domainSlides.length);
  const prevSlide = () =>
    setActiveSlide((prev) => (prev - 1 + domainSlides.length) % domainSlides.length);

  const visibleQuotes = [
    testimonials[activeQuote % testimonials.length],
    testimonials[(activeQuote + 1) % testimonials.length],
  ];

  const currentDomain = domainSlides[activeSlide];
  const secondaryDomain = domainSlides[(activeSlide + 1) % domainSlides.length];

  return (
    <div className="crimson-landing" data-theme={theme}>
      {/* ===================== TOP FLOATING NAVBAR ===================== */}
      <header className="crimson-nav">
        <button
          type="button"
          className="landing-brand"
          onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
          aria-label="Syntrix home"
        >
          <span className="landing-brand__mark">
            <Bot size={16} />
          </span>
          <span>
            SYNTR<span className="landing-brand__accent">IX</span>
          </span>
        </button>

        <nav className="crimson-nav__pill" aria-label="Main navigation">
          <a href="#home" className="crimson-nav__link crimson-nav__link--active">
            Home
          </a>
          <a href="#why-it-matters" className="crimson-nav__link">
            Why It Matters
          </a>
          <a href="#features" className="crimson-nav__link">
            Features
          </a>
          <a href="#industries" className="crimson-nav__link">
            Research Domains
          </a>
        </nav>

        <div className="flex items-center gap-2.5">
          <ThemeToggle theme={theme} onToggle={onThemeToggle} />
          <button
            type="button"
            className="landing-button landing-button--text hidden sm:inline-flex"
            onClick={() => onOpenAuth("login")}
          >
            Log in
          </button>
          <button
            type="button"
            className="landing-button landing-button--primary"
            onClick={() => onOpenAuth("signup")}
          >
            Launch Studio
          </button>
        </div>
      </header>

      <main>
        {/* ===================== HERO SECTION (AutoRelay Red Glow + 3D Bot) ===================== */}
        <section id="home" className="crimson-hero">
          <motion.h1
            className="crimson-hero__wordmark"
            initial={reduceMotion ? false : { opacity: 0, y: -18, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
          >
            SYNTRIX
          </motion.h1>

          <div className="crimson-hero__grid">
            <motion.div
              className="crimson-hero__left"
              initial={reduceMotion ? false : { opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.65, delay: 0.1 }}
            >
              <h2 className="crimson-hero__headline">
                Research Smarter in Minutes — With Verified AI Memory
              </h2>
              <p className="crimson-hero__sub">
                Automate literature synthesis, interrogate uploaded PDFs, and verify every claim
                24/7 with our multi-turn LangGraph research studio powered by Pinecone &amp; NeMo
                Guardrails.
              </p>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => onOpenApp()}
                  className="landing-button landing-button--primary landing-button--large"
                >
                  Get Started <ArrowRight size={15} />
                </button>
                <button
                  type="button"
                  onClick={() => onOpenAuth("signup")}
                  className="landing-button landing-button--secondary landing-button--large"
                >
                  Create Free Account
                </button>
              </div>

              <div className="crimson-hero__trust">
                <div>
                  <strong className="block text-lg font-semibold text-[var(--text-primary)]">
                    100%
                  </strong>
                  <span className="text-[11px] text-[var(--text-subtle)]">
                    Citation-Verified RAG
                  </span>
                </div>
                <span className="text-xs font-mono text-[var(--text-secondary)]">
                  · Groq LLM
                </span>
                <span className="text-xs font-mono text-[var(--text-secondary)]">
                  · Pinecone Memory
                </span>
                <span className="text-xs font-mono text-[var(--text-secondary)]">
                  · NeMo Guardrails
                </span>
              </div>
            </motion.div>

            <motion.div
              className="crimson-hero__stage"
              initial={reduceMotion ? false : { opacity: 0, y: 28, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ duration: 0.75, delay: 0.16, ease: [0.22, 1, 0.36, 1] }}
            >
              <motion.div
                className="crimson-hero__floating-chat"
                animate={reduceMotion ? undefined : { y: [0, -7, 0] }}
                transition={{ duration: 4.8, repeat: Infinity, ease: "easeInOut" }}
              >
                <img src="/images/research-bot-card.jpg" alt="Syntrix assistant preview" />
                <div>
                  <span className="block text-[10px] font-mono text-[#ff6b57]">
                    SYNTRIX AGENT
                  </span>
                  <span className="text-xs text-[var(--text-primary)] font-medium">
                    Hello! Ask me about any topic or uploaded PDF.
                  </span>
                </div>
              </motion.div>

              <div className="crimson-hero__bot-frame">
                <img
                  src="/images/hero-bot.jpg"
                  alt="Syntrix 3D crimson AI research mascot"
                />
              </div>
            </motion.div>
          </div>
        </section>

        {/* ===================== PROBLEM / WHY IT MATTERS SECTION ===================== */}
        <section id="why-it-matters" className="crimson-section">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <h2 className="crimson-section__title max-w-2xl">
              Are You Still Reading <span>Dozens of Papers and Tabs Over and Over?</span>
            </h2>
            <button
              type="button"
              onClick={() => onOpenApp()}
              className="landing-button landing-button--secondary"
            >
              Get Started <ArrowRight size={14} />
            </button>
          </div>

          <div className="crimson-problem-grid">
            <motion.div
              className="crimson-image-card aspect-square"
              initial={reduceMotion ? false : { opacity: 0, x: -20 }}
              whileInView={{ opacity: 1, x: 0 }}
              viewport={{ once: true, amount: 0.25 }}
              transition={{ duration: 0.55 }}
            >
              <img
                src="/images/research-bot-card.jpg"
                alt="3D crimson AI research droid"
              />
            </motion.div>

            <motion.div
              initial={reduceMotion ? false : { opacity: 0, x: 20 }}
              whileInView={{ opacity: 1, x: 0 }}
              viewport={{ once: true, amount: 0.25 }}
              transition={{ duration: 0.55 }}
            >
              <p className="text-lg md:text-2xl font-medium leading-relaxed text-[var(--text-primary)] max-w-xl">
                Research teams drown in scattered PDFs, unverified AI hallucinations, and lost
                context. Manual literature synthesis isn&apos;t scalable — It&apos;s Time For
                Syntrix AI.
              </p>
              <button
                type="button"
                onClick={() => onOpenApp()}
                className="mt-5 inline-flex items-center gap-2 text-xs font-mono text-[var(--brand-accent-ink)] hover:underline bg-transparent border-0 p-0"
              >
                <span>Launch Live Studio</span>
                <ArrowUpRight size={14} />
              </button>
            </motion.div>
          </div>

          <div className="crimson-stats-row">
            <div className="flex flex-wrap gap-10">
              <div>
                <div className="crimson-stat-value">4-Layer</div>
                <p className="text-xs text-[var(--text-subtle)] mt-2">
                  NeMo Input, Retrieval &amp; Output Guardrails
                </p>
              </div>
              <div>
                <div className="crimson-stat-value">20 MB</div>
                <p className="text-xs text-[var(--text-subtle)] mt-2">
                  Instant PDF Indexing to Pinecone Memory
                </p>
              </div>
              <div>
                <div className="crimson-stat-value">100%</div>
                <p className="text-xs text-[var(--text-subtle)] mt-2">
                  Multi-Turn Context &amp; Citation Checks
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => onOpenApp("Give me an overview of multi-agent RAG systems.")}
                className="group flex flex-col items-center gap-2 bg-transparent border-0 p-0"
              >
                <div className="w-24 h-24 rounded-2xl overflow-hidden border border-[var(--theme-border-strong)]">
                  <img
                    src="/images/bot-scholar.jpg"
                    alt="Scholar bot tour"
                    className="w-full h-full object-cover group-hover:scale-105 transition"
                  />
                </div>
                <span className="text-[11px] px-3 py-1 rounded-full border border-[var(--theme-border)] text-[var(--text-secondary)] group-hover:text-[var(--brand-accent-ink)]">
                  Try Deep Think →
                </span>
              </button>

              <button
                type="button"
                onClick={() => onOpenApp()}
                className="group flex flex-col items-center gap-2 bg-transparent border-0 p-0"
              >
                <div className="w-24 h-24 rounded-2xl overflow-hidden border border-[var(--theme-border-strong)]">
                  <img
                    src="/images/ai-bubbles-3d.jpg"
                    alt="Interactive chat tour"
                    className="w-full h-full object-cover group-hover:scale-105 transition"
                  />
                </div>
                <span className="text-[11px] px-3 py-1 rounded-full border border-[var(--theme-border)] text-[var(--text-secondary)] group-hover:text-[var(--brand-accent-ink)]">
                  Open Chat →
                </span>
              </button>
            </div>
          </div>
        </section>

        {/* ===================== WHAT MAKES US DIFFERENT (3-Card Spotlight) ===================== */}
        <section id="features" className="crimson-section">
          <h2 className="crimson-section__title max-w-md">
            What Makes Syntrix Research Studio Different?
          </h2>

          <div className="crimson-diff-grid">
            <motion.article
              className="crimson-diff-card"
              initial={reduceMotion ? false : { opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.2 }}
              transition={{ duration: 0.45 }}
            >
              <div className="w-10 h-10 rounded-xl bg-[var(--brand-accent-soft)] border border-[var(--theme-border-strong)] grid place-items-center text-[var(--brand-accent-ink)]">
                <Database size={18} />
              </div>
              <div className="mt-8">
                <h3 className="text-lg font-semibold text-[var(--text-primary)] mb-2">
                  Pinecone Cloud Memory
                </h3>
                <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                  Persist PDF embeddings and pinned findings in serverless Pinecone memory with
                  per-user isolation.
                </p>
              </div>
            </motion.article>

            {/* Center Glowing Crimson Feature Card (matching AutoRelay screenshot) */}
            <motion.article
              className="crimson-diff-card crimson-diff-card--featured"
              initial={reduceMotion ? false : { opacity: 0, y: 24, scale: 0.97 }}
              whileInView={{ opacity: 1, y: 0, scale: 1 }}
              viewport={{ once: true, amount: 0.2 }}
              transition={{ duration: 0.5, delay: 0.08 }}
            >
              <div className="w-full h-44 rounded-2xl overflow-hidden border border-white/20 mb-5">
                <img
                  src="/images/ai-bubbles-3d.jpg"
                  alt="AI powered smart replies 3D visual"
                  className="w-full h-full object-cover"
                />
              </div>
              <div>
                <h3 className="text-xl font-semibold mb-2">
                  ChatGPT-Grade Cited Synthesis
                </h3>
                <p className="text-xs text-white/85 leading-relaxed">
                  Natural multi-turn Markdown responses powered by Groq LLM, live arXiv + Tavily
                  search, and verified [S1] citations.
                </p>
              </div>
            </motion.article>

            <motion.article
              className="crimson-diff-card"
              initial={reduceMotion ? false : { opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.2 }}
              transition={{ duration: 0.45, delay: 0.14 }}
            >
              <div className="w-10 h-10 rounded-xl bg-[var(--brand-accent-soft)] border border-[var(--theme-border-strong)] grid place-items-center text-[var(--brand-accent-ink)]">
                <ShieldCheck size={18} />
              </div>
              <div className="mt-8">
                <h3 className="text-lg font-semibold text-[var(--text-primary)] mb-2">
                  NeMo Guardrails Security
                </h3>
                <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                  Built-in prompt-injection blocking, indirect PDF attack sanitization, and
                  automatic secret redaction.
                </p>
              </div>
            </motion.article>
          </div>
        </section>

        {/* ===================== FUTURE OF AI ASSISTANT CAROUSEL ===================== */}
        <section id="industries" className="crimson-section">
          <div className="crimson-carousel-wrap">
            <div>
              <h2 className="crimson-section__title">
                AI Research Agent: The Future of Discovery
              </h2>
              <p className="text-sm text-[var(--text-secondary)] leading-relaxed mt-4 mb-6">
                AI research assistants are no longer optional — they&apos;re essential. From
                reading dense technical PDFs to comparing competing academic studies, Syntrix acts
                as your tireless research partner.
              </p>

              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={prevSlide}
                  aria-label="Previous research domain"
                  className="w-10 h-10 rounded-full border border-[var(--theme-border)] bg-[var(--surface-glass)] grid place-items-center text-[var(--text-primary)] hover:border-[var(--theme-border-strong)] transition"
                >
                  <ArrowLeft size={16} />
                </button>
                <button
                  type="button"
                  onClick={nextSlide}
                  aria-label="Next research domain"
                  className="w-10 h-10 rounded-full border border-[var(--theme-border-strong)] bg-[var(--brand-accent-soft)] grid place-items-center text-[var(--brand-accent-ink)] hover:bg-[var(--brand-accent)] hover:text-white transition"
                >
                  <ArrowRight size={16} />
                </button>
                <span className="text-xs font-mono text-[var(--text-subtle)] ml-2">
                  0{activeSlide + 1} / 0{domainSlides.length}
                </span>
              </div>
            </div>

            <div className="crimson-carousel-cards">
              <AnimatePresence mode="wait">
                <motion.div
                  key={currentDomain.title}
                  onClick={() => onOpenApp(currentDomain.prompt)}
                  className="crimson-carousel-card"
                  initial={reduceMotion ? false : { opacity: 0, x: 18 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -18 }}
                  transition={{ duration: 0.3 }}
                >
                  <img src={currentDomain.image} alt={currentDomain.title} />
                  <div className="crimson-carousel-card__caption">
                    <h3 className="text-lg font-semibold mb-1">{currentDomain.title}</h3>
                    <p className="text-xs text-white/80">{currentDomain.subtitle}</p>
                  </div>
                </motion.div>
              </AnimatePresence>

              <div
                onClick={nextSlide}
                className="crimson-carousel-card opacity-80 hover:opacity-100 transition"
              >
                <img src={secondaryDomain.image} alt={secondaryDomain.title} />
                <div className="crimson-carousel-card__caption">
                  <span className="text-[10px] font-mono text-[#ff6b57] uppercase">Next</span>
                  <h4 className="text-sm font-semibold">{secondaryDomain.title}</h4>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ===================== TESTIMONIALS ===================== */}
        <section className="crimson-section">
          <div className="crimson-testimonial-grid">
            <div className="flex flex-col justify-between">
              <div>
                <h2 className="crimson-section__title">
                  What Researchers Are Saying.
                </h2>
                <p className="text-xs text-[var(--text-secondary)] mt-3 leading-relaxed">
                  Built for students, ML engineers, and analysts who care about verified citations.
                </p>
              </div>
              <div className="flex items-center gap-2.5 mt-6">
                <button
                  type="button"
                  onClick={() =>
                    setActiveQuote((prev) => (prev - 1 + testimonials.length) % testimonials.length)
                  }
                  aria-label="Previous testimonial"
                  className="w-9 h-9 rounded-full border border-[var(--theme-border)] grid place-items-center text-[var(--text-secondary)] hover:border-[var(--theme-border-strong)]"
                >
                  <ArrowLeft size={14} />
                </button>
                <button
                  type="button"
                  onClick={() => setActiveQuote((prev) => (prev + 1) % testimonials.length)}
                  aria-label="Next testimonial"
                  className="w-9 h-9 rounded-full border border-[var(--theme-border-strong)] bg-[var(--brand-accent-soft)] grid place-items-center text-[var(--brand-accent-ink)]"
                >
                  <ArrowRight size={14} />
                </button>
              </div>
            </div>

            {visibleQuotes.map((item) => (
              <article key={item.author} className="crimson-quote-card">
                <div>
                  <span className="block text-4xl font-serif leading-none text-[var(--brand-accent)] mb-3">
                    &ldquo;
                  </span>
                  <p className="text-sm text-[var(--text-primary)] leading-relaxed">
                    {item.quote}
                  </p>
                </div>
                <div>
                  <strong className="block text-sm text-[var(--text-primary)]">
                    {item.author}
                  </strong>
                  <span className="text-[11px] text-[var(--text-subtle)]">{item.role}</span>
                </div>
              </article>
            ))}
          </div>
        </section>

        {/* ===================== CINEMATIC WORKSPACE VIDEO/DEMO BANNER ===================== */}
        <section className="crimson-section pt-4">
          <motion.div
            className="crimson-video-banner"
            initial={reduceMotion ? false : { opacity: 0, y: 24 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.2 }}
            transition={{ duration: 0.6 }}
          >
            <img
              src="/images/robot-workspace.jpg"
              alt="Syntrix AI research robot working at futuristic dual-monitor workstation"
            />
            <button
              type="button"
              onClick={() => onOpenApp()}
              aria-label="Open interactive Syntrix studio"
              className="crimson-video-banner__play"
            >
              <Play size={28} fill="currentColor" className="ml-1" />
            </button>
          </motion.div>
        </section>

        {/* ===================== INSTANT LAUNCH + OUTLINED GIANT CTA ===================== */}
        <section className="crimson-section pb-8">
          <div className="crimson-contact-banner">
            <div>
              <h2 className="crimson-section__title">Have a research question?</h2>
              <p className="text-xs text-[var(--text-secondary)] mt-2">
                Type any question below to launch straight into the Syntrix Research Studio.
              </p>
            </div>

            <form
              onSubmit={handleQuickLaunch}
              className="flex flex-wrap sm:flex-nowrap items-center gap-2.5 p-2 rounded-full border border-[var(--theme-border-strong)] bg-[var(--surface-glass)]"
            >
              <Sparkles size={15} className="text-[var(--brand-accent-ink)] ml-3 shrink-0" />
              <input
                type="text"
                value={quickQuery}
                onChange={(e) => setQuickQuery(e.target.value)}
                placeholder="Ask anything or upload a PDF inside the studio..."
                aria-label="Research question"
                className="flex-1 min-w-0 bg-transparent border-0 outline-none text-sm text-[var(--text-primary)] placeholder:text-[var(--text-subtle)] px-2"
              />
              <button
                type="submit"
                className="landing-button landing-button--amber shrink-0"
              >
                Get Started <ChevronRight size={15} />
              </button>
            </form>
          </div>

          <div className="crimson-outlined-cta" aria-hidden="true">
            START RESEARCHING
          </div>
        </section>
      </main>

      {/* ===================== FOOTER ===================== */}
      <footer className="landing-footer">
        <a className="landing-brand" href="#home" aria-label="Syntrix home">
          <span className="landing-brand__mark">
            <Bot size={15} />
          </span>
          <span>
            SYNTR<span className="landing-brand__accent">IX</span>
          </span>
        </a>
        <p>Next.js · FastAPI · LangGraph · Pinecone Memory · NeMo Guardrails</p>
        <span className="landing-footer__copyright">© 2026 Syntrix. All rights reserved.</span>
      </footer>
    </div>
  );
}
