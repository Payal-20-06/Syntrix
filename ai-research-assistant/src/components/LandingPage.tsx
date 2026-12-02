import { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Bot,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileText,
  Files,
  Layers,
  Search,
  Sparkles,
  Upload,
} from "lucide-react";
import { ThemeToggle, type ThemeMode } from "./ThemeToggle";
import { Cover } from "./ui/cover";
import { EncryptedText } from "./ui/encrypted-text";
import { InfiniteMovingCards } from "./ui/infinite-moving-cards";
import { NavbarMenu } from "./ui/navbar-menu";

interface LandingPageProps {
  theme: ThemeMode;
  onThemeToggle: () => void;
  onOpenApp: () => void;
  onOpenAuth: (mode: "login" | "signup") => void;
}

export function LandingPage({
  theme,
  onThemeToggle,
  onOpenApp,
  onOpenAuth,
}: LandingPageProps) {
  const [openFaq, setOpenFaq] = useState<number | null>(null);
  const pageRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const page = pageRef.current;
    if (!page) return;

    const targets = page.querySelectorAll<HTMLElement>("[data-reveal]");
    if (
      window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
      !("IntersectionObserver" in window)
    ) {
      targets.forEach((target) => target.classList.add("is-visible"));
      return;
    }

    page.classList.add("has-reveal");
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-visible");
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12, rootMargin: "0px 0px -32px 0px" },
    );

    targets.forEach((target) => observer.observe(target));
    return () => {
      observer.disconnect();
      page.classList.remove("has-reveal");
    };
  }, []);

  const features = [
    {
      title: "Search across sources",
      desc: "Bring academic and web research together around the question you are exploring.",
      badge: "Academic + web",
      icon: Search,
    },
    {
      title: "Work with your papers",
      desc: "Upload PDFs and ask follow-up questions while keeping each paper with its session.",
      badge: "Session-scoped PDFs",
      icon: Files,
    },
    {
      title: "Keep evidence in view",
      desc: "Review source-linked findings beside the synthesis, then export the conversation.",
      badge: "Citations + exports",
      icon: FileText,
    },
  ];

  const steps = [
    {
      number: "01",
      title: "Ask a focused question",
      desc: "Start with a research question, topic, or claim you want to examine.",
    },
    {
      number: "02",
      title: "Gather relevant material",
      desc: "Search available sources or add a PDF to the current research session.",
    },
    {
      number: "03",
      title: "Review and continue",
      desc: "Read a cited synthesis, inspect the sources, and ask follow-up questions.",
    },
  ];

  const useCases = [
    {
      title: "Explore a literature area",
      desc: "Build an initial map of a topic and the sources worth reading next.",
      icon: BookOpen,
    },
    {
      title: "Question a paper",
      desc: "Bring a PDF into a session and ask about its claims and supporting passages.",
      icon: FileText,
    },
    {
      title: "Compare evidence",
      desc: "Investigate how sources agree, differ, or leave questions unanswered.",
      icon: Layers,
    },
    {
      title: "Keep research organized",
      desc: "Return to saved conversations with the questions and source context intact.",
      icon: Files,
    },
  ];

  const workflowHighlights = [
    {
      quote: "Bring academic and web research together around your question.",
      name: "Search across sources",
      title: "Academic + web",
    },
    {
      quote: "Ask follow-up questions while keeping each paper with its session.",
      name: "Work with your papers",
      title: "Session-scoped PDFs",
    },
    {
      quote: "Review source-linked findings, then export the conversation.",
      name: "Keep evidence in view",
      title: "Citations + exports",
    },
  ];

  const faqs = [
    {
      q: "How is Syntrix different from a general chat assistant?",
      a: "Syntrix is organized around research sessions: questions, uploaded papers, retrieved sources, and saved conversation history stay together.",
    },
    {
      q: "Can I use my own papers?",
      a: "Yes. Sign in, upload a PDF into a research session, and ask questions in that session. PDF access is scoped to the session owner.",
    },
    {
      q: "What does Deep Think do?",
      a: "Deep Think selects the deeper research path supported by the backend. You can switch modes in the studio before submitting a question.",
    },
    {
      q: "Can I save or export a report?",
      a: "Signed-in conversations are saved in your research history. Open a conversation to export it as Markdown or use the PDF print option.",
    },
  ];

  const toggleFaq = (index: number) => {
    setOpenFaq((current) => current === index ? null : index);
  };

  return (
    <div className="landing-page" data-theme={theme} ref={pageRef}>
      <header className="landing-nav">
        <button
          type="button"
          className="landing-brand"
          onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
          aria-label="Syntrix home"
        >
          <span className="landing-brand__mark"><Bot size={17} /></span>
          <span>Syntrix</span>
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
            className="landing-button landing-button--primary landing-nav__signup"
            onClick={() => onOpenAuth("signup")}
          >
            Sign up <ArrowUpRight size={15} />
          </button>
        </div>
      </header>

      <main>
        <section className="landing-hero">
          <div className="landing-hero__inner">
            <div className="landing-hero__copy">
              <div className="landing-eyebrow">
                <Sparkles size={14} />
                <span>AI research workspace</span>
              </div>
              <h1 className="landing-hero__title">
                Research with the <span>evidence in view.</span>
              </h1>
              <p className="landing-copy landing-hero__description">
                Bring questions, papers, and retrieved sources into one calm workspace for thoughtful research.
              </p>
              <div className="landing-hero__actions">
                <button
                  type="button"
                  className="landing-button landing-button--primary landing-button--large"
                  onClick={() => onOpenAuth("signup")}
                >
                  Start researching <ArrowRight size={16} />
                </button>
                <a className="landing-button landing-button--secondary landing-button--large" href="#workflow">
                  See how it works
                </a>
              </div>
              <div className="landing-hero__promise">
                <span><CheckCircle2 size={14} /> Source-linked responses</span>
                <span><CheckCircle2 size={14} /> Your PDFs, your sessions</span>
              </div>
            </div>

            <div className="landing-visual" aria-label="Illustration of the Syntrix research workflow">
              <div className="landing-visual__halo" />
              <div className="landing-visual__orbit landing-visual__orbit--one" />
              <div className="landing-visual__orbit landing-visual__orbit--two" />
              <div className="landing-visual__card">
                <div className="landing-visual__topbar">
                  <div className="landing-visual__dots"><i /><i /><i /></div>
                  <span>Research workspace</span>
                  <Sparkles size={15} />
                </div>
                <div className="landing-visual__question">
                  <span className="landing-visual__icon"><Search size={16} /></span>
                  <span>
                    <small>START WITH A QUESTION</small>
                    <strong>
                      <EncryptedText
                        text="What do you want to understand?"
                        revealDelayMs={28}
                      />
                    </strong>
                  </span>
                </div>
                <div className="landing-visual__connector"><i /></div>
                <div className="landing-visual__sources">
                  <div>
                    <span className="landing-visual__icon"><BookOpen size={16} /></span>
                    <span><small>RETRIEVE</small><strong>Academic + web</strong></span>
                  </div>
                  <div>
                    <span className="landing-visual__icon"><Upload size={16} /></span>
                    <span><small>ADD CONTEXT</small><strong>Your uploaded PDFs</strong></span>
                  </div>
                </div>
                <div className="landing-visual__connector"><i /></div>
                <div className="landing-visual__answer">
                  <span className="landing-visual__icon"><FileText size={16} /></span>
                  <span><small>REVIEW</small><strong>Evidence-linked synthesis</strong></span>
                  <span className="landing-visual__citation">[S1]</span>
                </div>
              </div>
              <div className="landing-visual__float landing-visual__float--top">
                <span className="landing-visual__float-icon"><Files size={15} /></span>
                <span><strong>Keep context together</strong><small>Questions · papers · sources</small></span>
              </div>
              <div className="landing-visual__float landing-visual__float--bottom">
                <span className="landing-visual__float-icon"><CheckCircle2 size={15} /></span>
                <span><strong>Review before you rely</strong><small>Open the source context</small></span>
              </div>
            </div>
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
          <div className="landing-section__heading" data-reveal>
            <span className="landing-kicker">Built for real research workflows</span>
            <h2>Less tab switching. More time with the evidence.</h2>
            <p className="landing-copy">
              Keep the question, source material, and synthesis connected as your research develops.
            </p>
          </div>
          <div className="landing-feature-grid">
            {features.map((feature) => {
              const Icon = feature.icon;
              return (
                <article className="landing-feature-card" data-reveal key={feature.title}>
                  <div className="landing-feature-card__icon"><Icon size={20} /></div>
                  <span className="landing-feature-card__badge">{feature.badge}</span>
                  <h3>{feature.title}</h3>
                  <p>{feature.desc}</p>
                  <ArrowUpRight className="landing-feature-card__arrow" size={17} />
                </article>
              );
            })}
          </div>
        </section>

        <section id="workflow" className="landing-section landing-workflow">
          <div className="landing-section__heading" data-reveal>
            <span className="landing-kicker">A simple, connected workflow</span>
            <h2>From a question to a source-backed answer.</h2>
          </div>
          <div className="landing-step-grid">
            {steps.map((step) => (
              <article className="landing-step-card" data-reveal key={step.number}>
                <span className="landing-step-card__number">{step.number}</span>
                <div>
                  <h3>{step.title}</h3>
                  <p>{step.desc}</p>
                </div>
                <ArrowRight size={16} className="landing-step-card__arrow" />
              </article>
            ))}
          </div>
          <div className="landing-workflow-note" data-reveal>
            <span className="landing-workflow-note__mark"><Sparkles size={19} /></span>
            <div>
              <strong>
                Stay{" "}
                <Cover
                  containerClassName="landing-workflow-cover"
                  className="landing-workflow-cover__text"
                >
                  close to the source material.
                </Cover>
              </strong>
              <p>Inspect retrieved references and uploaded-paper passages alongside your synthesis.</p>
            </div>
            <button type="button" className="landing-button landing-button--secondary" onClick={onOpenApp}>
              Open research studio <ArrowUpRight size={15} />
            </button>
          </div>
        </section>

        <section id="use-cases" className="landing-section">
          <div className="landing-section__heading landing-section__heading--row" data-reveal>
            <div>
              <span className="landing-kicker">Use Syntrix your way</span>
              <h2>One workspace for the questions that move research forward.</h2>
            </div>
            <p className="landing-copy">
              Start broad, bring a paper, or follow a promising source into the next question.
            </p>
          </div>
          <div className="landing-usecase-grid">
            {useCases.map((useCase, index) => {
              const Icon = useCase.icon;
              return (
                <article className="landing-usecase-card" data-reveal key={useCase.title}>
                  <span className="landing-usecase-card__index">0{index + 1}</span>
                  <span className="landing-usecase-card__icon"><Icon size={19} /></span>
                  <h3>{useCase.title}</h3>
                  <p>{useCase.desc}</p>
                </article>
              );
            })}
          </div>
        </section>

        <section id="faq" className="landing-section landing-faq">
          <div className="landing-section__heading" data-reveal>
            <span className="landing-kicker">Frequently asked questions</span>
            <h2>Good questions deserve clear answers.</h2>
          </div>
          <div className="landing-faq__list">
            {faqs.map((faq, index) => {
              const isOpen = openFaq === index;
              return (
                <article className="landing-faq__item" data-reveal key={faq.q}>
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    aria-controls={`landing-faq-answer-${index}`}
                    onClick={() => toggleFaq(index)}
                  >
                    <span>{faq.q}</span>
                    {isOpen ? <ChevronUp size={17} /> : <ChevronDown size={17} />}
                  </button>
                  {isOpen && (
                    <p id={`landing-faq-answer-${index}`} className="landing-copy">
                      {faq.a}
                    </p>
                  )}
                </article>
              );
            })}
          </div>
        </section>

        <section className="landing-final-cta" data-reveal>
          <div className="landing-final-cta__glow" />
          <span className="landing-kicker">Make your next question count</span>
          <h2>Research with clarity, not more tabs.</h2>
          <p className="landing-copy">
            Bring your question, keep the evidence close, and continue the conversation when you are ready.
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
              onClick={onOpenApp}
            >
              Open the studio
            </button>
          </div>
        </section>
      </main>

      <footer className="landing-footer">
        <a className="landing-brand" href="#" aria-label="Syntrix home">
          <span className="landing-brand__mark"><Bot size={16} /></span>
          <span>Syntrix</span>
        </a>
        <p>A focused workspace for research questions, papers, and source-led synthesis.</p>
        <span className="landing-footer__copyright">© 2026 Syntrix</span>
      </footer>
    </div>
  );
}
