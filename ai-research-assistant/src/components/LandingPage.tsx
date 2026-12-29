"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  ArrowLeft,
  ArrowRight,
  Compass,
  Cpu,
  Database,
  FileSearch,
  Layers,
  Minus,
  Plus,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { ThemeToggle, type ThemeMode } from "./ThemeToggle";

const COPYRIGHT_YEAR = 2026;

interface LandingPageProps {
  theme: ThemeMode;
  onThemeToggle: () => void;
  onOpenApp: (initialPrompt?: string) => void;
  onOpenPaperStudio: () => void;
  onOpenAuth: (mode: "login" | "signup") => void;
}

const HERO_SLIDES = [
  {
    eyebrow: "Autonomous AI Research Agent",
    accentLine: "Verifies Truth",
    desc: "Syntrix searches live web sources, academic papers, and your uploaded PDFs in parallel—verifying every claim and streaming clear, cited answers in seconds.",
  },
  {
    eyebrow: "Academic Paper Writing Studio",
    accentLine: "Writes & Cites Papers",
    desc: "Draft publication-ready IEEE, APA, MLA, ACM, and Springer manuscripts with live LaTeX math, AI section drafting, instant DOI citations, and PDF, DOCX, or LaTeX export.",
  },
  {
    eyebrow: "Originality & Collaborative Sharing",
    accentLine: "Checks & Shares Safely",
    desc: "Run built-in plagiarism checks with one-click AI paraphrasing, then share your manuscript via view-only or editable collaboration links anytime.",
  },
];

const TICKER_ITEMS = [
  "MULTI-STEP RESEARCH",
  "ACADEMIC PAPER WRITER",
  "PLAGIARISM CHECKER",
  "IEEE · APA · MLA · ACM · SPRINGER",
  "VIEW-ONLY & EDITABLE SHARING",
  "PDF · DOCX · LATEX EXPORTS",
  "PRIVATE PDF ANALYSIS",
  "VERIFIED CITATIONS",
];

const CAPABILITIES = [
  {
    icon: Sparkles,
    title: "MULTI-STEP RESEARCH",
    desc: "Breaks complex questions into targeted sub-queries, runs parallel academic & web search, and synthesizes clear, cited answers.",
    prompt: "Compare autonomous AI research agents with standard search assistants using recent studies.",
    action: "chat" as const,
  },
  {
    icon: FileSearch,
    title: "PAPER WRITING STUDIO",
    desc: "Pre-built IEEE, APA, MLA, ACM, and Springer templates with LaTeX math preview, AI drafting, DOI citations, and PDF, DOCX, or .tex exports.",
    prompt: "",
    action: "paper" as const,
  },
  {
    icon: ShieldCheck,
    title: "PLAGIARISM CHECKER",
    desc: "Scans drafts against academic papers, web sources, and saved references for originality scores with one-click AI paraphrasing.",
    prompt: "",
    action: "paper" as const,
  },
  {
    icon: Database,
    title: "SHAREABLE RESEARCH",
    desc: "Share finished or in-progress manuscripts with separate view-only (non-editable) links for reviewers and editable links for co-authors.",
    prompt: "",
    action: "paper" as const,
  },
];

const RESEARCH_MODULES = [
  {
    title: "AGENTIC REASONING",
    tag: "MULTI-STEP PLANNER",
    image: "/images/forma/forma-chip.jpg",
    alt: "Warm bronze obsidian AI processor floating above human hand",
    prompt: "Give me a structured overview of autonomous AI research agents in 2026.",
    action: "chat" as const,
  },
  {
    title: "PAPER STUDIO & LATEX",
    tag: "IEEE · APA · MLA · ACM · SPRINGER",
    image: "/images/forma/forma-brain.jpg",
    alt: "Translucent smoked-glass neural brain with bronze pathways",
    prompt: "",
    action: "paper" as const,
  },
  {
    title: "VIEW & EDIT SHARING",
    tag: "CO-AUTHOR COLLABORATION",
    image: "/images/forma/forma-handshake.jpg",
    alt: "Human hand meeting matte carbon and bronze robotic hand",
    prompt: "",
    action: "paper" as const,
  },
  {
    title: "PLAGIARISM & CITATIONS",
    tag: "DOI LOOKUP & ORIGINALITY",
    image: "/images/forma/forma-sphere.jpg",
    alt: "Sculptural obsidian knowledge sphere with glowing copper filaments",
    prompt: "",
    action: "paper" as const,
  },
];

const AGENT_PILLARS = [
  {
    icon: Compass,
    title: "ADAPTIVE ROUTING",
    desc: "Dynamically switches between direct conversational replies and deep multi-source research loops.",
  },
  {
    icon: Layers,
    title: "GROUNDED CITATIONS",
    desc: "Every factual claim links back to live academic papers, web articles, or exact passages in your uploaded PDFs.",
  },
  {
    icon: Cpu,
    title: "PRIVATE & RELIABLE",
    desc: "Designed for fast streaming, isolated session documents, and dependable verification on every turn.",
  },
];

const WORKFLOW_STEPS = [
  {
    num: "01",
    title: "QUERY & PDF",
    desc: "Ask a research question or attach PDF manuscripts inside your private chat session.",
  },
  {
    num: "02",
    title: "DECOMPOSE",
    desc: "The agent classifies intent and generates focused academic and web sub-queries.",
  },
  {
    num: "03",
    title: "RETRIEVE",
    desc: "Parallel research tools gather live papers, web evidence, and saved semantic memory.",
  },
  {
    num: "04",
    title: "VERIFY & AUDIT",
    desc: "Built-in safeguards filter untrusted snippets and cross-check evidence for conflicts.",
  },
  {
    num: "05",
    title: "STREAM ANSWER",
    desc: "Streams clean prose, structured tables, clickable citations, and exportable briefs.",
  },
];

const TESTIMONIAL_SETS = [
  [
    {
      quote:
        "Syntrix transformed how our lab reviews literature. Instead of digging through twenty tabs, we get grounded synthesis with every citation verified.",
      author: "DR. AARAV MEHTA",
      role: "ML RESEARCH LEAD",
    },
    {
      quote:
        "Going from dense academic PDFs to crisp conversational answers and clean comparison tables saves our team hours every week.",
      author: "ELENA ROSTOVA",
      role: "SENIOR RESEARCHER",
    },
    {
      quote:
        "Having persistent memory and built-in verification inside a fast, distraction-free chat interface makes it our daily research companion.",
      author: "MARCUS VANCE",
      role: "APPLIED AI FELLOW",
    },
  ],
  [
    {
      quote:
        "Uploading a 40-page paper and immediately asking targeted follow-up questions feels effortless—and every claim stays grounded in the PDF.",
      author: "PRIYA NAIR",
      role: "BIOMEDICAL RESEARCHER",
    },
    {
      quote:
        "Deep Think mode surfaces contradictions across benchmark papers that standard chatbots completely gloss over.",
      author: "DANIEL CHEN",
      role: "RESEARCH DIRECTOR",
    },
    {
      quote:
        "Exporting clean briefs straight to Markdown or PDF after an interactive session makes sharing findings with stakeholders seamless.",
      author: "SOFIA ALVAREZ",
      role: "POLICY ANALYST",
    },
  ],
];

const FAQ_ITEMS = [
  {
    num: "01",
    question: "How is Syntrix different from a standard AI chatbot?",
    answer:
      "Syntrix pairs a distraction-free conversational interface with an autonomous multi-step research agent. Instead of guessing from static knowledge, it searches live web sources, academic papers, and your uploaded PDFs in parallel—verifying every citation before streaming a response.",
  },
  {
    num: "02",
    question: "Can I upload my own PDF papers and ask follow-up questions?",
    answer:
      "Yes. Click the + button in the chat composer to attach PDF manuscripts up to 20 MB. Syntrix indexes your document strictly inside your private session, remembers multi-turn context, and answers follow-up questions like one-line summaries or methodology comparisons directly from the PDF.",
  },
  {
    num: "03",
    question: "How does persistent semantic memory work?",
    answer:
      "Whenever Syntrix produces an insight you want to keep, click the Pin icon beneath the message. Verified findings are saved to your private memory so future research sessions can recall prior context instead of starting from scratch.",
  },
  {
    num: "04",
    question: "How are my queries and retrieved sources protected?",
    answer:
      "Every turn passes through multi-layer safety checks—covering input validation, untrusted source isolation, and output verification—to neutralize prompt manipulation hidden in web pages or PDFs before synthesis.",
  },
  {
    num: "05",
    question: "When should I use Auto vs Deep Think mode?",
    answer:
      "Auto mode delivers fast, natural conversational answers for straightforward questions and follow-ups. Switch to Deep Think when you want multi-query decomposition, cross-paper evidence comparison, and conflict detection across academic literature.",
  },
  {
    num: "06",
    question: "Can I write, check plagiarism, export, and share full research papers?",
    answer:
      "Yes. Open the Paper Writer studio to draft in IEEE, APA, MLA, ACM, or Springer templates with live LaTeX math, AI section drafting, DOI citation lookup, and a built-in plagiarism & originality checker. Export to PDF, DOCX, LaTeX (.tex), or Markdown, and share separate View-Only (non-editable) or Editable collaboration links anytime.",
  },
];

export function LandingPage({
  theme,
  onThemeToggle,
  onOpenApp,
  onOpenPaperStudio,
  onOpenAuth,
}: LandingPageProps) {
  const reduceMotion = useReducedMotion() === true;
  const [heroSlide, setHeroSlide] = useState(0);
  const [activeStep, setActiveStep] = useState(0);
  const [stepHovered, setStepHovered] = useState(false);
  const [testimonialPage, setTestimonialPage] = useState(0);
  const [quoteDir, setQuoteDir] = useState<1 | -1>(1);
  const [openFaq, setOpenFaq] = useState<number>(0);

  // Auto-cycle Hero headline slideshow text
  useEffect(() => {
    if (reduceMotion) return;
    const timer = window.setInterval(() => {
      setHeroSlide((prev) => (prev + 1) % HERO_SLIDES.length);
    }, 4500);
    return () => window.clearInterval(timer);
  }, [reduceMotion]);

  // Auto-cycle 5-step Agent Workflow highlight unless hovered
  useEffect(() => {
    if (reduceMotion || stepHovered) return;
    const timer = window.setInterval(() => {
      setActiveStep((prev) => (prev + 1) % WORKFLOW_STEPS.length);
    }, 2800);
    return () => window.clearInterval(timer);
  }, [reduceMotion, stepHovered]);

  // Auto-cycle Testimonials slideshow smoothly
  useEffect(() => {
    if (reduceMotion) return;
    const timer = window.setInterval(() => {
      setQuoteDir(1);
      setTestimonialPage((prev) => (prev + 1) % TESTIMONIAL_SETS.length);
    }, 6500);
    return () => window.clearInterval(timer);
  }, [reduceMotion]);

  const currentHero = HERO_SLIDES[heroSlide];
  const activeQuotes = TESTIMONIAL_SETS[testimonialPage];

  const handlePrevQuotes = () => {
    setQuoteDir(-1);
    setTestimonialPage((prev) => (prev === 0 ? TESTIMONIAL_SETS.length - 1 : prev - 1));
  };

  const handleNextQuotes = () => {
    setQuoteDir(1);
    setTestimonialPage((prev) => (prev + 1) % TESTIMONIAL_SETS.length);
  };

  return (
    <div className="forma-page" data-theme={theme}>
      {/* ==================== TOP NAVIGATION ==================== */}
      <header className="forma-nav">
        <button
          type="button"
          onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
          className="forma-brand"
        >
          <span className="syntrix-app-icon syntrix-app-icon--nav">
            <img src="/syntrix-icon.png" alt="Syntrix mark" />
          </span>
          <span className="forma-brand__wordmark">
            <span className="forma-brand__title">SYNTRIX</span>
            <span className="forma-brand__sub">AI RESEARCH AGENT</span>
          </span>
        </button>

        <nav className="forma-nav__links" aria-label="Primary">
          <a href="#home">Home</a>
          <a href="#capabilities">Capabilities</a>
          <a href="#modules">Modules</a>
          <a href="#about">About</a>
          <a href="#workflow">Workflow</a>
          <a href="#faq">Q&amp;A</a>
        </nav>

        <div className="forma-nav__actions">
          <ThemeToggle theme={theme} onToggle={onThemeToggle} />
          <button
            type="button"
            onClick={() => onOpenAuth("login")}
            className="forma-btn forma-btn--ghost hidden sm:inline-flex"
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => onOpenApp()}
            className="forma-btn forma-btn--copper"
          >
            Launch Agent
          </button>
        </div>
      </header>

      <main>
        {/* ==================== 1. FULL-BLEED AI HERO WITH SLIDESHOW TEXT ==================== */}
        <section id="home" className="forma-hero">
          <motion.div
            className="forma-hero__media"
            aria-hidden="true"
            animate={reduceMotion ? undefined : { scale: [1, 1.045, 1] }}
            transition={{ duration: 18, repeat: Infinity, ease: "easeInOut" }}
          >
            <img src="/images/forma/hero-ai.jpg" alt="" />
            <div className="forma-hero__scrim" />
          </motion.div>

          <div className="forma-hero__content">
            <motion.div
              className="forma-hero__rail"
              initial={reduceMotion ? false : { opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
            >
              <div className="min-h-[26px]">
                <AnimatePresence mode="wait">
                  <motion.span
                    key={`eyebrow-${heroSlide}`}
                    initial={reduceMotion ? false : { opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -8 }}
                    transition={{ duration: 0.35 }}
                    className="forma-eyebrow"
                  >
                    {currentHero.eyebrow}
                  </motion.span>
                </AnimatePresence>
              </div>

              <h1 className="forma-hero__title">
                Intelligence That
                <span className="forma-hero__slide-window">
                  <AnimatePresence mode="wait">
                    <motion.span
                      key={`title-${heroSlide}`}
                      initial={reduceMotion ? false : { opacity: 0, y: 26, filter: "blur(6px)" }}
                      animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                      exit={{ opacity: 0, y: -24, filter: "blur(6px)" }}
                      transition={{ duration: 0.48, ease: [0.22, 1, 0.36, 1] }}
                      className="block"
                    >
                      {currentHero.accentLine}
                    </motion.span>
                  </AnimatePresence>
                </span>
              </h1>

              <div className="forma-rule" />

              <div className="min-h-[82px]">
                <AnimatePresence mode="wait">
                  <motion.p
                    key={`desc-${heroSlide}`}
                    initial={reduceMotion ? false : { opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    transition={{ duration: 0.38 }}
                    className="forma-hero__desc !mb-0"
                  >
                    {currentHero.desc}
                  </motion.p>
                </AnimatePresence>
              </div>

              <div className="flex flex-wrap items-center gap-4 mt-7">
                <motion.button
                  type="button"
                  whileHover={reduceMotion ? undefined : { y: -2 }}
                  whileTap={reduceMotion ? undefined : { scale: 0.98 }}
                  onClick={() => onOpenApp()}
                  className="forma-btn forma-btn--copper forma-btn--lg"
                >
                  <span>Start Researching</span>
                  <ArrowRight size={14} />
                </motion.button>
                <motion.button
                  type="button"
                  whileHover={reduceMotion ? undefined : { y: -2 }}
                  whileTap={reduceMotion ? undefined : { scale: 0.98 }}
                  onClick={onOpenPaperStudio}
                  className="forma-btn forma-btn--ghost forma-btn--lg text-[#ece7e1]"
                >
                  Open Paper Writer
                </motion.button>
              </div>

              {/* Animated Slideshow Progress Bars */}
              <div className="forma-hero__indicators" role="tablist" aria-label="Hero highlights">
                {HERO_SLIDES.map((slide, idx) => (
                  <button
                    key={slide.accentLine}
                    type="button"
                    role="tab"
                    aria-selected={heroSlide === idx}
                    aria-label={`Show slide: ${slide.accentLine}`}
                    onClick={() => setHeroSlide(idx)}
                    className="forma-hero__indicator"
                  >
                    {heroSlide === idx && (
                      <motion.span
                        key={`fill-${heroSlide}`}
                        className="forma-hero__indicator-fill"
                        initial={{ scaleX: 0 }}
                        animate={{ scaleX: 1 }}
                        transition={{ duration: reduceMotion ? 0 : 4.5, ease: "linear" }}
                      />
                    )}
                  </button>
                ))}
              </div>
            </motion.div>
          </div>
        </section>

        {/* ==================== 1.5. CONTINUOUS SLIDESHOW TICKER STRIP ==================== */}
        <div className="forma-ticker-band" aria-hidden="true">
          <div className="forma-ticker-track">
            {[...TICKER_ITEMS, ...TICKER_ITEMS].map((item, idx) => (
              <span key={`${item}-${idx}`} className="forma-ticker-item">
                <span>{item}</span>
                <span className="forma-ticker-dot" />
              </span>
            ))}
          </div>
        </div>

        {/* ==================== 2. CORE CAPABILITIES (ANIMATED 4-COLUMN CARDS) ==================== */}
        <section id="capabilities" className="forma-services-band">
          <div className="forma-container">
            <div className="forma-services-layout">
              <div className="forma-vertical-label">
                <span>Core Capabilities</span>
              </div>

              <div className="forma-services-grid">
                {CAPABILITIES.map((cap, idx) => {
                  const Icon = cap.icon;
                  return (
                    <motion.div
                      key={cap.title}
                      initial={reduceMotion ? false : { opacity: 0, y: 24 }}
                      whileInView={{ opacity: 1, y: 0 }}
                      whileHover={reduceMotion ? undefined : { y: -6 }}
                      viewport={{ once: true, amount: 0.2 }}
                      transition={{ duration: 0.48, delay: idx * 0.07, ease: [0.22, 1, 0.36, 1] }}
                      className="forma-service-card group"
                    >
                      <div>
                        <motion.div
                          className="forma-service-card__icon inline-block"
                          whileHover={reduceMotion ? undefined : { rotate: 6, scale: 1.08 }}
                          transition={{ type: "spring", stiffness: 320, damping: 18 }}
                        >
                          <Icon size={22} strokeWidth={1.4} />
                        </motion.div>
                        <h3 className="forma-service-card__title">{cap.title}</h3>
                        <p className="forma-service-card__desc">{cap.desc}</p>
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          cap.action === "paper" ? onOpenPaperStudio() : onOpenApp(cap.prompt)
                        }
                        className="forma-editorial-link"
                      >
                        <span>{cap.action === "paper" ? "Open Studio" : "Run Prompt"}</span>
                        <span className="forma-editorial-link__line" />
                        <ArrowRight size={13} />
                      </button>
                    </motion.div>
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        {/* ==================== 3. RESEARCH MODULES (INTERACTIVE 4-CARD GALLERY) ==================== */}
        <section id="modules" className="forma-projects-band">
          <div className="forma-container">
            <div className="forma-projects-layout">
              <motion.div
                initial={reduceMotion ? false : { opacity: 0, y: 18 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.25 }}
                transition={{ duration: 0.5 }}
              >
                <h2 className="forma-section-title">
                  Research
                  <br />
                  Modules
                </h2>
                <div className="forma-rule" />
                <p className="text-[13px] leading-[1.7] text-[var(--forma-text-muted)] mb-7">
                  Four core intelligence modules working together to turn raw literature and live
                  web data into verified answers.
                </p>
                <button
                  type="button"
                  onClick={() => onOpenApp()}
                  className="forma-editorial-link"
                >
                  <span>Open Chat</span>
                  <ArrowRight size={13} />
                </button>
              </motion.div>

              <div className="forma-projects-grid">
                {RESEARCH_MODULES.map((item, idx) => (
                  <motion.button
                    key={item.title}
                    type="button"
                    onClick={() =>
                      item.action === "paper" ? onOpenPaperStudio() : onOpenApp(item.prompt)
                    }
                    initial={reduceMotion ? false : { opacity: 0, y: 26, scale: 0.97 }}
                    whileInView={{ opacity: 1, y: 0, scale: 1 }}
                    whileHover={reduceMotion ? undefined : { y: -8 }}
                    viewport={{ once: true, amount: 0.15 }}
                    transition={{ duration: 0.52, delay: idx * 0.09, ease: [0.22, 1, 0.36, 1] }}
                    className="forma-project-card group"
                  >
                    <div className="forma-project-card__frame">
                      <img src={item.image} alt={item.alt} />
                      <div className="forma-project-card__badge">
                        <span>Explore Module</span>
                        <ArrowRight size={12} />
                      </div>
                    </div>
                    <span className="forma-project-card__title group-hover:text-[var(--forma-accent-ink)] transition-colors">
                      {item.title}
                    </span>
                    <span className="forma-project-card__sub">{item.tag}</span>
                  </motion.button>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* ==================== 4. SPLIT ABOUT THE AGENT BAND ==================== */}
        <section id="about" className="forma-about-band">
          <div className="forma-about-media">
            <motion.img
              src="/images/forma/about-ai.jpg"
              alt="Syntrix obsidian and bronze AI neural engine core"
              animate={reduceMotion ? undefined : { scale: [1, 1.04, 1] }}
              transition={{ duration: 16, repeat: Infinity, ease: "easeInOut" }}
            />
            <div className="forma-about-media__frame" />
            <span className="forma-about-media__caption">SYNTRIX · AGENT CORE</span>
          </div>

          <div className="forma-about-stone">
            <motion.div
              initial={reduceMotion ? false : { opacity: 0, y: 18 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.2 }}
              transition={{ duration: 0.52 }}
            >
              <span className="forma-eyebrow !text-[var(--forma-accent)]">About The Agent</span>
              <h2 className="forma-about-stone__title">
                Built For Rigor.
                <br />
                Engineered For Speed.
              </h2>
              <p className="forma-about-stone__copy">
                Built for researchers, students, engineers, and analysts who need trustworthy
                answers instead of hallucinations. Syntrix combines a fast conversational
                interface with autonomous multi-source retrieval, private PDF understanding, and
                long-term memory.
              </p>
              <button
                type="button"
                onClick={() => onOpenApp()}
                className="forma-editorial-link !text-[var(--forma-stone-text)] hover:!text-[var(--forma-accent)]"
              >
                <span>Launch Agent</span>
                <span className="forma-editorial-link__line" />
                <ArrowRight size={13} />
              </button>
            </motion.div>

            <div className="forma-about-pillars">
              {AGENT_PILLARS.map((pillar, idx) => {
                const Icon = pillar.icon;
                return (
                  <motion.div
                    key={pillar.title}
                    initial={reduceMotion ? false : { opacity: 0, x: 16 }}
                    whileInView={{ opacity: 1, x: 0 }}
                    viewport={{ once: true, amount: 0.2 }}
                    transition={{ duration: 0.45, delay: idx * 0.1 }}
                    className="forma-pillar"
                  >
                    <div className="forma-pillar__icon">
                      <Icon size={18} strokeWidth={1.5} />
                    </div>
                    <div>
                      <h4>{pillar.title}</h4>
                      <p>{pillar.desc}</p>
                    </div>
                  </motion.div>
                );
              })}
            </div>
          </div>
        </section>

        {/* ==================== 5. ANIMATED 5-STEP AGENT WORKFLOW ==================== */}
        <section id="workflow" className="forma-process-band">
          <div className="forma-container">
            <div className="forma-process-layout">
              <div>
                <h2 className="forma-section-title">Agent Workflow</h2>
                <span className="block mt-3 text-[10px] font-semibold tracking-[0.2em] uppercase text-[var(--forma-accent-ink)]">
                  How Syntrix Thinks, Step By Step.
                </span>
                <p className="mt-4 text-[12.5px] leading-[1.7] text-[var(--forma-text-muted)]">
                  From raw prompt or PDF upload to verified citations—every reasoning step is
                  transparent, guarded, and fast.
                </p>
              </div>

              <div
                className="forma-process-steps"
                onMouseEnter={() => setStepHovered(true)}
                onMouseLeave={() => setStepHovered(false)}
              >
                {WORKFLOW_STEPS.map((step, idx) => {
                  const isActive = activeStep === idx;
                  return (
                    <motion.div
                      key={step.num}
                      onMouseEnter={() => setActiveStep(idx)}
                      onClick={() => setActiveStep(idx)}
                      initial={reduceMotion ? false : { opacity: 0, y: 18 }}
                      whileInView={{ opacity: 1, y: 0 }}
                      viewport={{ once: true, amount: 0.2 }}
                      transition={{ duration: 0.44, delay: idx * 0.07 }}
                      className={`forma-step ${isActive ? "is-active" : ""}`}
                    >
                      <div className="forma-step__head">
                        <span className="forma-step__num">{step.num}</span>
                        <span className="forma-step__line">
                          {isActive && (
                            <motion.span
                              key={`step-line-${activeStep}`}
                              className="forma-step__line-fill"
                              initial={{ scaleX: 0 }}
                              animate={{ scaleX: 1 }}
                              transition={{ duration: reduceMotion ? 0 : 2.6, ease: "linear" }}
                            />
                          )}
                        </span>
                      </div>
                      <h3 className="forma-step__title">{step.title}</h3>
                      <p className="forma-step__desc">{step.desc}</p>
                    </motion.div>
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        {/* ==================== 6. ANIMATED TESTIMONIALS SLIDESHOW ==================== */}
        <section id="reviews" className="forma-testimonials-band">
          <div className="forma-container">
            <div className="forma-testimonials-layout">
              <div>
                <h2 className="forma-about-stone__title !mb-2">
                  Researchers
                  <br />
                  Say
                </h2>
                <div className="forma-square-controls">
                  <button
                    type="button"
                    onClick={handlePrevQuotes}
                    aria-label="Previous testimonials"
                    className="forma-square-btn"
                  >
                    <ArrowLeft size={15} />
                  </button>
                  <button
                    type="button"
                    onClick={handleNextQuotes}
                    aria-label="Next testimonials"
                    className="forma-square-btn"
                  >
                    <ArrowRight size={15} />
                  </button>
                </div>
              </div>

              <div className="overflow-hidden">
                <AnimatePresence mode="wait">
                  <motion.div
                    key={testimonialPage}
                    initial={reduceMotion ? false : { opacity: 0, x: quoteDir * 28 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: quoteDir * -28 }}
                    transition={{ duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
                    className="forma-quotes-grid"
                  >
                    {activeQuotes.map((item) => (
                      <article key={item.author}>
                        <div className="forma-quote__mark">“</div>
                        <p className="forma-quote__body">{item.quote}</p>
                        <div className="forma-quote__author">{item.author}</div>
                        <div className="forma-quote__role">{item.role}</div>
                      </article>
                    ))}
                  </motion.div>
                </AnimatePresence>
              </div>
            </div>
          </div>
        </section>

        {/* ==================== 6.5. Q&A ACCORDION BAND ==================== */}
        <section id="faq" className="forma-faq-band">
          <div className="forma-container">
            <div className="forma-faq-layout">
              <div>
                <span className="forma-eyebrow">Q&amp;A</span>
                <h2 className="forma-section-title">
                  Questions &amp;
                  <br />
                  Answers
                </h2>
                <div className="forma-rule" />
                <p className="text-[13px] leading-[1.7] text-[var(--forma-text-muted)]">
                  Everything you need to know about how Syntrix retrieves literature, reads PDFs,
                  stores memory, and verifies every response.
                </p>
              </div>

              <div className="forma-faq-list">
                {FAQ_ITEMS.map((item, idx) => {
                  const isOpen = openFaq === idx;
                  return (
                    <motion.div
                      key={item.num}
                      initial={reduceMotion ? false : { opacity: 0, y: 12 }}
                      whileInView={{ opacity: 1, y: 0 }}
                      viewport={{ once: true, amount: 0.15 }}
                      transition={{ duration: 0.36, delay: idx * 0.04 }}
                      className={`forma-faq-item ${isOpen ? "is-open" : ""}`}
                    >
                      <button
                        type="button"
                        onClick={() => setOpenFaq(isOpen ? -1 : idx)}
                        aria-expanded={isOpen}
                        className="forma-faq-trigger"
                      >
                        <span className="forma-faq-trigger__left">
                          <span className="forma-faq-num">{item.num}</span>
                          <span className="forma-faq-q">{item.question}</span>
                        </span>
                        <span className="forma-faq-icon" aria-hidden="true">
                          {isOpen ? <Minus size={14} /> : <Plus size={14} />}
                        </span>
                      </button>

                      <AnimatePresence initial={false}>
                        {isOpen && (
                          <motion.div
                            initial={reduceMotion ? false : { opacity: 0, height: 0 }}
                            animate={{ opacity: 1, height: "auto" }}
                            exit={{ opacity: 0, height: 0 }}
                            transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
                            className="overflow-hidden"
                          >
                            <p className="forma-faq-answer">{item.answer}</p>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </motion.div>
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        {/* ==================== 7. FULL-WIDTH AI CTA BANNER ==================== */}
        <section className="forma-cta-band">
          <img
            src="/images/forma/hero-ai.jpg"
            alt=""
            aria-hidden="true"
            className="forma-cta-band__bg"
          />
          <div className="forma-cta-band__scrim" aria-hidden="true" />

          <div className="forma-container forma-cta-band__inner">
            <motion.div
              initial={reduceMotion ? false : { opacity: 0, y: 16 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.3 }}
              transition={{ duration: 0.45 }}
            >
              <h2 className="forma-heading text-[clamp(30px,4vw,46px)] leading-[1.04] text-[#f6f3ef] m-0">
                Ready To Accelerate
                <br />
                Your Research?
              </h2>
              <p className="mt-3 mb-0 text-[13.5px] text-[#c8c1b9] max-w-md leading-relaxed">
                Launch the Syntrix AI Research Agent, upload your PDFs, and stream verified
                answers with live citations in seconds.
              </p>
            </motion.div>

            <motion.button
              type="button"
              whileHover={reduceMotion ? undefined : { y: -2, scale: 1.02 }}
              whileTap={reduceMotion ? undefined : { scale: 0.98 }}
              onClick={() => onOpenApp()}
              className="forma-btn forma-btn--copper forma-btn--lg"
            >
              <span>Launch Agent</span>
              <ArrowRight size={14} />
            </motion.button>
          </div>
        </section>
      </main>

      {/* ==================== 8. MULTI-COLUMN FOOTER ==================== */}
      <footer className="forma-footer">
        <div className="forma-container">
          <div className="forma-footer__grid">
            <div>
              <div className="forma-brand mb-4">
                <span className="syntrix-app-icon syntrix-app-icon--sm">
                  <img src="/syntrix-icon.png" alt="Syntrix mark" />
                </span>
                <span className="forma-brand__wordmark">
                  <span className="forma-brand__title text-[14px]">SYNTRIX</span>
                  <span className="forma-brand__sub">AI RESEARCH AGENT</span>
                </span>
              </div>
              <p className="text-[12.5px] leading-[1.7] text-[var(--forma-text-muted)] max-w-xs">
                An autonomous AI research agent built for grounded literature synthesis, private
                PDF Q&amp;A, and verifiable citations.
              </p>
            </div>

            <div>
              <h3 className="forma-footer__col-title">Explore</h3>
              <ul className="forma-footer__list">
                <li>
                  <a href="#home">Home</a>
                </li>
                <li>
                  <a href="#capabilities">Capabilities</a>
                </li>
                <li>
                  <a href="#modules">Research Modules</a>
                </li>
                <li>
                  <a href="#about">About Agent</a>
                </li>
                <li>
                  <a href="#workflow">Workflow</a>
                </li>
                <li>
                  <a href="#faq">Q&amp;A</a>
                </li>
              </ul>
            </div>

            <div>
              <h3 className="forma-footer__col-title">Capabilities</h3>
              <ul className="forma-footer__list">
                <li>
                  <button type="button" onClick={onOpenPaperStudio}>
                    Paper Writing Studio
                  </button>
                </li>
                <li>
                  <button type="button" onClick={onOpenPaperStudio}>
                    Plagiarism Checker
                  </button>
                </li>
                <li>
                  <button type="button" onClick={onOpenPaperStudio}>
                    View &amp; Edit Sharing
                  </button>
                </li>
                <li>
                  <button type="button" onClick={() => onOpenApp()}>
                    Verified Citations
                  </button>
                </li>
              </ul>
            </div>

            <div>
              <h3 className="forma-footer__col-title">Use Cases</h3>
              <ul className="forma-footer__list">
                <li>
                  <button
                    type="button"
                    onClick={() =>
                      onOpenApp("Create a structured literature review on autonomous research agents.")
                    }
                  >
                    Literature Reviews
                  </button>
                </li>
                <li>
                  <button type="button" onClick={() => onOpenApp()}>
                    PDF Paper Q&amp;A
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() =>
                      onOpenApp("Compare conflicting findings across recent AI safety benchmarks.")
                    }
                  >
                    Evidence Comparison
                  </button>
                </li>
                <li>
                  <button type="button" onClick={() => onOpenApp()}>
                    Exportable Briefs
                  </button>
                </li>
              </ul>
            </div>

            <div>
              <div className="forma-footer__thumb">
                <img
                  src="/images/forma/about-ai.jpg"
                  alt="Syntrix AI research core preview"
                />
              </div>
              <button
                type="button"
                onClick={() => onOpenApp()}
                className="forma-editorial-link mt-3"
              >
                <span>Open Agent</span>
                <ArrowRight size={12} />
              </button>
            </div>
          </div>

          <div className="forma-footer__bottom">
            <span>© {COPYRIGHT_YEAR} SYNTRIX AI RESEARCH AGENT. ALL RIGHTS RESERVED.</span>
            <div className="flex items-center gap-6">
              <button
                type="button"
                onClick={() => onOpenAuth("login")}
                className="bg-transparent border-0 text-inherit uppercase tracking-[0.14em] hover:text-[var(--forma-text)]"
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => onOpenApp()}
                className="bg-transparent border-0 text-inherit uppercase tracking-[0.14em] hover:text-[var(--forma-text)]"
              >
                Launch Agent
              </button>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
