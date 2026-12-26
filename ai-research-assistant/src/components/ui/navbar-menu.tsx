"use client";

import { useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ChevronDown } from "lucide-react";

const menuGroups = [
  {
    label: "Features",
    href: "#features",
    links: [
      { title: "Search across sources", description: "Bring academic and web research together.", href: "#features" },
      { title: "Work with your papers", description: "Ask questions about PDFs in a session.", href: "#features" },
      { title: "Keep evidence in view", description: "Review sources and export your research.", href: "#features" },
    ],
  },
  {
    label: "How it works",
    href: "#workflow",
    links: [
      { title: "Ask a focused question", description: "Start with a topic or claim to examine.", href: "#workflow" },
      { title: "Gather relevant material", description: "Search sources or add a PDF to your session.", href: "#workflow" },
      { title: "Review and continue", description: "Inspect citations and ask follow-ups.", href: "#workflow" },
    ],
  },
  {
    label: "Use cases",
    href: "#use-cases",
    links: [
      { title: "Explore a literature area", description: "Map a topic and find useful sources.", href: "#use-cases" },
      { title: "Question a paper", description: "Investigate claims in your uploaded PDFs.", href: "#use-cases" },
      { title: "Compare evidence", description: "See where sources agree or differ.", href: "#use-cases" },
      { title: "Organize research", description: "Return to saved conversations.", href: "#use-cases" },
    ],
  },
];

export function NavbarMenu() {
  const [activeMenu, setActiveMenu] = useState<string | null>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const reduceMotion = useReducedMotion() === true;
  const panelTransition = { duration: reduceMotion ? 0 : 0.18 };

  const closeMenus = () => {
    setActiveMenu(null);
    setMobileOpen(false);
  };

  return (
    <nav
      className="landing-nav__links landing-mega-nav"
      aria-label="Main navigation"
      onMouseLeave={() => setActiveMenu(null)}
      onKeyDown={(event) => {
        if (event.key === "Escape") closeMenus();
      }}
      onBlur={(event) => {
        const nextFocus = event.relatedTarget;
        if (!(nextFocus instanceof Node) || !event.currentTarget.contains(nextFocus)) {
          closeMenus();
        }
      }}
    >
      <div className="landing-mega-nav__desktop">
        {menuGroups.map((group) => {
          const isOpen = activeMenu === group.label;
          const panelId = `landing-menu-${group.label.toLowerCase().replaceAll(" ", "-")}`;

          return (
            <div className="landing-mega-nav__item" key={group.label}>
              <button
                type="button"
                className="landing-mega-nav__trigger"
                aria-expanded={isOpen}
                aria-controls={panelId}
                onMouseEnter={() => setActiveMenu(group.label)}
                onFocus={() => setActiveMenu(group.label)}
                onClick={() => setActiveMenu(isOpen ? null : group.label)}
              >
                {group.label}
                <ChevronDown size={13} aria-hidden="true" />
              </button>
              <AnimatePresence>
                {isOpen && (
                  <motion.div
                    id={panelId}
                    className="landing-mega-nav__panel"
                    initial={reduceMotion ? false : { opacity: 0, y: 8, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 5, scale: 0.99 }}
                    transition={panelTransition}
                  >
                    {group.links.map((link) => (
                      <a
                        className="landing-mega-nav__link"
                        href={link.href}
                        key={link.title}
                        onClick={closeMenus}
                      >
                        <span>{link.title}</span>
                        <small>{link.description}</small>
                      </a>
                    ))}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          );
        })}
        <a className="landing-mega-nav__plain-link" href="#faq">
          FAQ
        </a>
      </div>

      <button
        type="button"
        className="landing-mega-nav__mobile-trigger"
        aria-expanded={mobileOpen}
        aria-controls="landing-mobile-navigation"
        onClick={() => setMobileOpen((open) => !open)}
      >
        Explore <ChevronDown size={14} aria-hidden="true" />
      </button>
      <AnimatePresence>
        {mobileOpen && (
          <motion.div
            id="landing-mobile-navigation"
            className="landing-mega-nav__mobile-panel"
            initial={reduceMotion ? false : { opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={panelTransition}
          >
            {[
              ...menuGroups.map(({ label, href }) => ({ label, href })),
              { label: "FAQ", href: "#faq" },
            ].map((link) => (
                <a href={link.href} key={link.label} onClick={closeMenus}>
                  {link.label}
                </a>
              ))}
          </motion.div>
        )}
      </AnimatePresence>
    </nav>
  );
}
