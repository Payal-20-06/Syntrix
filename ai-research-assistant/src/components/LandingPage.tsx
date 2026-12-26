"use client";

import { useState } from "react";
import { motion, AnimatePresence, useReducedMotion } from "motion/react";
import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Bot,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Database,
  FileText,
  Files,
  Layers,
  Search,
  ShieldCheck,
  Sparkles,
  Upload,
} from "lucide-react";
import { ThemeToggle, type ThemeMode } from "./ThemeToggle";
import { Cover } from "./ui/cover";
import { EncryptedText } from "./ui/encrypted-text";
import { InfiniteMovingCards } from "./ui/infinite-moving-cards";
import { NavbarMenu } from "./ui/navbar-menu";
import { ObsidianBackdrop } from "./ui/obsidian-backdrop";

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
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [heroPrompt, setHeroPrompt] = useState("");
  const [activePillar, setActivePillar] = useState<"synthesis" | "rag" | "guardrails">("synthesis");
  const reduceMotion = useReducedMotion() === true;

  const pillars = [
    { id: "synthesis" as const, label: "Deep Synthesis", tag: "deep_think" },
    { id: "rag" as const, label: "Pinecone Memory", tag: "vector_rag" },
    { id: "guardrails" as const, label: "NeMo Guardrails", tag: "verified_ai" },
  ];

  const features = [
    {
      title: "Cross-Source Synthesis",
      desc: "Unify arXiv preprints, web literature, and your private PDFs into one cited research brief.",
      badge: "[academic + web]",
      icon: Search,
    },
    {
      title: "Pinecone Cloud Memory",
      desc: "Store session PDFs and long-term semantic research notes in serverless Pinecone vector memory.",
      badge: "[vector memory]",
      icon: Database,
    },
    {
      title: "NeMo Security Guardrails",
      desc: "Input, retrieval, and output rails block prompt injection, verify citations, and scrub sensitive leaks.",
      badge: "[nemo rails]",
      icon: ShieldCheck,
    },
  ];

  const steps = [
    {
      number: "01",
      title: "Frame the Question",
      desc: "Start with a hypothesis, literature gap, or claim. Input guardrails validate intent immediately.",
    },
    {
      number: "02",
      title: "Retrieve & Sanitize",
      desc: "Search arXiv, web sources, and uploaded PDFs while neutralizing indirect prompt injections.",
    },
    {
      number: "03",
      title: "Cross-Validate Claims",
      desc: "Deep Think decomposes sub-questions and highlights conflicting evidence across sources.",
    },
    {
      number: "04",
      title: "Cite, Save & Export",
      desc: "Inspect live-streamed [S1] citations, pin findings to Pinecone memory, or export Markdown/PDF.",
    },
  ];

  const useCases = [
    {
      title: "Literature Mapping",
      desc: "Survey an emerging ML or systems topic and identify seminal papers worth reading next.",
      icon: BookOpen,
    },
    {
      title: "Paper Interrogation",
      desc: "Upload a PDF into a private session and query exact equations, findings, and limitations.",
      icon: FileText,
    },
    {
      title: "Evidence Comparison",
      desc: "Contrast competing methods and flag contradictions across independent studies.",
      icon: Layers,
    },
    {
      title: "Persistent Memory",
      desc: "Pin key takeaways into your Pinecone memory bank and revisit full session histories.",
      icon: Files,
    },
  ];

  const workflowHighlights = [
    {
      quote: "Every factual claim carries a verified [Sx] citation traced directly to retrieved snippets.",
      name: "Grounded Synthesis",
      title: "Zero hallucinated sources",
    },
    {
      quote: "Serverless Pinecone vector storage scales PDF RAG and semantic memory across cloud replicas.",
      name: "Pinecone Cloud RAG",
      title: "Stateless deployment",
    },
    {
      quote: "NeMo Guardrails protect against prompt injection and indirect attacks inside uploaded documents.",
      name: "Hardened Security",
      title: "Input + Retrieval + Output rails",
    },
  ];

  const faqs = [
    {
      q: "How is Syntrix different from a general chat assistant?",
      a: "Syntrix is built around verifiable research sessions: questions, uploaded papers, retrieved sources, Pinecone memory notes, and citation-checked synthesis stay linked together.",
    },
    {
      q: "Can I use my own PDF papers securely?",
      a: "Yes. Sign in, upload a PDF into a research session, and ask questions scoped strictly to your account. Retrieval guardrails automatically strip untrusted instructions embedded in documents.",
    },
    {
      q: "What does Deep Think mode do?",
      a: "Deep Think decomposes your query into focused sub-questions, retrieves multi-angle literature, checks for conflicting claims, and streams a structured synthesis with bracket citations.",
    },
    {
      q: "Can I save findings or export reports?",
      a: "Yes. Save high-value findings straight into Pinecone memory from the chat window, or export any conversation as clean Markdown or a print-ready PDF report.",
    },
  ];

  const handleHeroLaunch = (e: React.FormEvent) => {
    e.preventDefault();
    onOpenApp(heroPrompt.trim() || undefined);
  };

  return (
    <div className="landing-page" data-theme={theme}>
      <ObsidianBackdrop variant="landing" />

      <header className="landing-nav">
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

        <NavbarMenu />

        <div className="landing-nav__actions">
          <ThemeToggle theme={theme} onToggle={onThemeToggle} />
          <button
            type="button"
            className="landing-button landing-button--text"
            onClick={() => onOpenAuth("login")}
          >
            Log in
          </button>
          <button
            type="button"
            className="landing-button landing-button--primary"
            onClick={() => onOpenAuth("signup")}
          >
            Launch Studio <ArrowUpRight size={15} />
          </button>
        </div>
      </header>

      <main>
        <section className="landing-hero">
          <motion.div
            className="landing-pill-strip"
            initial={reduceMotion ? false : { opacity: 0, y: -12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5 }}
          >
            {pillars.map((pillar) => (
              <button
                key={pillar.id}
                type="button"
                onClick={() => setActivePillar(pillar.id)}
                className={`landing-category-pill ${
                  activePillar === pillar.id ? "landing-category-pill--active" : ""
                }`}
              >
                <span>{pillar.label}</span>
              </button>
            ))}
          </motion.div>

          <div className="landing-hero__inner">
            <motion.div
              className="landing-hero__copy"
              initial={reduceMotion ? false : { opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
            >
              <div className="landing-eyebrow">
                <Sparkles size={13} />
                <span>Next.js Research Studio · Guarded RAG</span>
              </div>

              <h1 className="landing-hero__title">
                Research without <span>blind spots.</span>
              </h1>

              <p className="landing-copy landing-hero__description">
                Unify academic literature, uploaded PDFs, and Pinecone semantic memory in an
                obsidian workspace engineered for verifiable, citation-grounded answers.
              </p>

              {/* Frosted glass launch bar inspired by Reference 2 */}
              <div className="landing-glass-launch">
                <div className="flex items-center justify-between mb-3 px-1">
                  <span className="bracket-tag">instant studio launch</span>
                  <span className="text-[10px] font-mono text-[var(--brand-accent-ink)]">
                    {activePillar === "synthesis"
                      ? "Deep Think ready"
                      : activePillar === "rag"
                        ? "Pinecone Vector RAG"
                        : "NeMo Guardrails Active"}
                  </span>
                </div>
                <form className="landing-glass-launch__form" onSubmit={handleHeroLaunch}>
                  <Search size={15} className="text-[var(--brand-accent-ink)] shrink-0" />
                  <input
                    type="text"
                    value={heroPrompt}
                    onChange={(e) => setHeroPrompt(e.target.value)}
                    placeholder="Ask a research question to open the studio..."
                    aria-label="Research question"
                  />
                  <button
                    type="submit"
                    className="landing-button landing-button--primary shrink-0"
                  >
                    Explore <ArrowRight size={14} />
                  </button>
                </form>
              </div>

              <div className="landing-hero__actions">
                <button
                  type="button"
                  className="landing-button landing-button--amber landing-button--large"
                  onClick={() => onOpenAuth("signup")}
                >
                  Create workspace <ArrowRight size={16} />
                </button>
                <a
                  className="landing-button landing-button--secondary landing-button--large"
                  href="#workflow"
                >
                  See architecture
                </a>
              </div>

              <div className="landing-hero__promise">
                <span>
                  <CheckCircle2 size={14} /> Verified [S1] citations
                </span>
                <span>
                  <CheckCircle2 size={14} /> NeMo prompt-injection defense
                </span>
                <span>
                  <CheckCircle2 size={14} /> Pinecone memory ready
                </span>
              </div>
            </motion.div>

            {/* Right Editorial Glass Pipeline Visual */}
            <motion.div
              className="landing-visual"
              aria-label="Illustration of the Syntrix research workflow"
              initial={reduceMotion ? false : { opacity: 0, y: 28, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ duration: 0.75, delay: 0.12, ease: [0.22, 1, 0.36, 1] }}
            >
              <div className="landing-visual__halo" />
              <motion.div
                className="landing-visual__orbit landing-visual__orbit--one"
                animate={reduceMotion ? undefined : { rotate: 360 }}
                transition={{ duration: 54, repeat: Infinity, ease: "linear" }}
              />
              <motion.div
                className="landing-visual__orbit landing-visual__orbit--two"
                animate={reduceMotion ? undefined : { rotate: -360 }}
                transition={{ duration: 64, repeat: Infinity, ease: "linear" }}
              />

              <div className="landing-visual__card">
                <div className="landing-visual__topbar">
                  <div className="landing-visual__dots">
                    <i />
                    <i />
                    <i />
                  </div>
                  <span className="bracket-tag">syntrix pipeline</span>
                  <ShieldCheck size={15} className="text-emerald-400" />
                </div>

                <div className="landing-visual__question landing-visual__reticle">
                  <span className="landing-visual__icon">
                    <Search size={16} />
                  </span>
                  <span>
                    <small>GUARDED INPUT RAIL</small>
                    <strong>
                      <EncryptedText
                        text="Compare agentic RAG vs hybrid retrieval"
                        revealDelayMs={24}
                      />
                    </strong>
                  </span>
                </div>

                <div className="landing-visual__connector">
                  <i />
                </div>

                <div className="landing-visual__sources">
                  <div>
                    <span className="landing-visual__icon">
                      <BookOpen size={15} />
                    </span>
                    <span>
                      <small>RETRIEVE</small>
                      <strong>arXiv + Tavily</strong>
                    </span>
                  </div>
                  <div>
                    <span className="landing-visual__icon">
                      <Upload size={15} />
                    </span>
                    <span>
                      <small>PINECONE RAG</small>
                      <strong>Session PDFs</strong>
                    </span>
                  </div>
                </div>

                <div className="landing-visual__connector">
                  <i />
                </div>

                <div className="landing-visual__answer">
                  <span className="landing-visual__icon">
                    <FileText size={16} />
                  </span>
                  <span>
                    <small>VERIFIED SYNTHESIS</small>
                    <strong>Citation-checked output</strong>
                  </span>
                  <span className="landing-visual__citation">[S1]</span>
                </div>
              </div>

              <motion.div
                className="landing-visual__float landing-visual__float--top"
                animate={reduceMotion ? undefined : { y: [0, -7, 0] }}
                transition={{ duration: 5.5, repeat: Infinity, ease: "easeInOut" }}
              >
                <span className="landing-visual__float-icon">
                  <ShieldCheck size={15} />
                </span>
                <span>
                  <strong>NeMo Guardrails</strong>
                  <small>Injection & leak defense</small>
                </span>
              </motion.div>

              <motion.div
                className="landing-visual__float landing-visual__float--bottom"
                animate={reduceMotion ? undefined : { y: [0, 7, 0] }}
                transition={{ duration: 6.5, delay: 0.4, repeat: Infinity, ease: "easeInOut" }}
              >
                <span className="landing-visual__float-icon">
                  <Database size={15} />
                </span>
                <span>
                  <strong>Pinecone Memory</strong>
                  <small>Serverless vector recall</small>
                </span>
              </motion.div>
            </motion.div>
          </div>
        </section>

        <section className="landing-proofline" aria-label="Research workflow highlights">
          <InfiniteMovingCards
            items={workflowHighlights}
            className="landing-proofline__scroller"
            speed="slow"
          />
        </section>

        <section id="features" className="landing-section">
          <motion.div
            className="landing-section__heading"
            initial={reduceMotion ? false : { opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.25 }}
            transition={{ duration: 0.5 }}
          >
            <span className="bracket-tag">precision research stack</span>
            <h2>
              Less tab chaos. <em>More verified signal.</em>
            </h2>
            <p className="landing-copy">
              Every query passes through structured retrieval, security guardrails, and
              source-linked synthesis.
            </p>
          </motion.div>

          <div className="landing-feature-grid">
            {features.map((feature, idx) => {
              const Icon = feature.icon;
              return (
                <motion.article
                  className="landing-feature-card"
                  key={feature.title}
                  initial={reduceMotion ? false : { opacity: 0, y: 24 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.2 }}
                  transition={{ duration: 0.48, delay: idx * 0.08 }}
                >
                  <div className="landing-feature-card__icon">
                    <Icon size={20} />
                  </div>
                  <span className="landing-feature-card__badge">{feature.badge}</span>
                  <h3>{feature.title}</h3>
                  <p>{feature.desc}</p>
                  <ArrowUpRight className="landing-feature-card__arrow" size={17} />
                </motion.article>
              );
            })}
          </div>
        </section>

        {/* Reference 1 Slide 3 inspired 01-04 Editorial Grid */}
        <section id="workflow" className="landing-section landing-workflow">
          <motion.div
            className="landing-section__heading"
            initial={reduceMotion ? false : { opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.25 }}
            transition={{ duration: 0.5 }}
          >
            <span className="bracket-tag">zero guesswork pipeline</span>
            <h2>
              Research without <em>accidents.</em>
            </h2>
          </motion.div>

          <div className="landing-step-grid">
            {steps.map((step, idx) => (
              <motion.article
                className="landing-step-card"
                key={step.number}
                initial={reduceMotion ? false : { opacity: 0, y: 18 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.2 }}
                transition={{ duration: 0.45, delay: idx * 0.07 }}
              >
                <div className="landing-step-card__head">
                  <h3>{step.title}</h3>
                  <span className="landing-step-card__number">{step.number}</span>
                </div>
                <p>{step.desc}</p>
              </motion.article>
            ))}
          </div>

          <motion.div
            className="landing-workflow-note"
            initial={reduceMotion ? false : { opacity: 0, y: 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.3 }}
            transition={{ duration: 0.5 }}
          >
            <span className="landing-workflow-note__mark">
              <Sparkles size={19} />
            </span>
            <div>
              <strong>
                Stay{" "}
                <Cover
                  containerClassName="landing-workflow-cover"
                  className="landing-workflow-cover__text"
                >
                  anchored to the source material.
                </Cover>
              </strong>
              <p>
                Inspect live thought traces, retrieved citations, and uploaded PDF passages side by
                side inside the customized chat studio.
              </p>
            </div>
            <button
              type="button"
              className="landing-button landing-button--primary"
              onClick={() => onOpenApp()}
            >
              Open studio <ArrowUpRight size={15} />
            </button>
          </motion.div>
        </section>

        <section id="use-cases" className="landing-section">
          <div className="landing-section__heading landing-section__heading--row">
            <div>
              <span className="bracket-tag">built for depth</span>
              <h2>One studio for every stage of investigation.</h2>
            </div>
            <p className="landing-copy">
              Start broad with web + arXiv retrieval, upload a paper, or save durable notes to
              Pinecone memory.
            </p>
          </div>
          <div className="landing-usecase-grid">
            {useCases.map((useCase, index) => {
              const Icon = useCase.icon;
              return (
                <motion.article
                  className="landing-usecase-card"
                  key={useCase.title}
                  initial={reduceMotion ? false : { opacity: 0, y: 18 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.2 }}
                  transition={{ duration: 0.45, delay: index * 0.06 }}
                >
                  <span className="landing-usecase-card__index">0{index + 1}</span>
                  <span className="landing-usecase-card__icon">
                    <Icon size={18} />
                  </span>
                  <h3>{useCase.title}</h3>
                  <p>{useCase.desc}</p>
                </motion.article>
              );
            })}
          </div>
        </section>

        <section id="faq" className="landing-section landing-faq">
          <div className="landing-section__heading">
            <span className="bracket-tag">faq</span>
            <h2>Clear answers before you start.</h2>
          </div>
          <div className="landing-faq__list">
            {faqs.map((faq, index) => {
              const isOpen = openFaq === index;
              return (
                <article className="landing-faq__item" key={faq.q}>
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    aria-controls={`landing-faq-answer-${index}`}
                    onClick={() => setOpenFaq((curr) => (curr === index ? null : index))}
                  >
                    <span>{faq.q}</span>
                    {isOpen ? <ChevronUp size={17} /> : <ChevronDown size={17} />}
                  </button>
                  <AnimatePresence initial={false}>
                    {isOpen && (
                      <motion.p
                        id={`landing-faq-answer-${index}`}
                        className="landing-copy"
                        initial={reduceMotion ? false : { opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: "auto" }}
                        exit={{ opacity: 0, height: 0 }}
                        transition={{ duration: 0.22 }}
                      >
                        {faq.a}
                      </motion.p>
                    )}
                  </AnimatePresence>
                </article>
              );
            })}
          </div>
        </section>

        <motion.section
          className="landing-final-cta"
          initial={reduceMotion ? false : { opacity: 0, y: 24 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.25 }}
          transition={{ duration: 0.55 }}
        >
          <div className="landing-final-cta__glow" />
          <span className="bracket-tag">ready for your next paper</span>
          <h2>Research with clarity, not twenty open tabs.</h2>
          <p className="landing-copy">
            Open the Obsidian-Amber studio, bring your PDFs, and verify every claim with live
            citations.
          </p>
          <div className="landing-final-cta__actions">
            <button
              type="button"
              className="landing-button landing-button--primary landing-button--large"
              onClick={() => onOpenAuth("signup")}
            >
              Get started <ArrowRight size={16} />
            </button>
            <button
              type="button"
              className="landing-button landing-button--secondary landing-button--large"
              onClick={() => onOpenApp()}
            >
              Open studio
            </button>
          </div>
        </motion.section>

        {/* Signature giant outlined watermark from Reference 2 */}
        <div className="landing-watermark" aria-hidden="true">
          <span>Syntrix</span>
        </div>
      </main>

      <footer className="landing-footer">
        <a className="landing-brand" href="#" aria-label="Syntrix home">
          <span className="landing-brand__mark">
            <Bot size={15} />
          </span>
          <span>
            SYNTR<span className="landing-brand__accent">IX</span>
          </span>
        </a>
        <p>Obsidian AI research workspace · Next.js · Pinecone Memory · NeMo Guardrails</p>
        <span className="landing-footer__copyright">© 2026 Syntrix</span>
      </footer>
    </div>
  );
}
