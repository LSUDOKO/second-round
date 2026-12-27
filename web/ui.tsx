import { type ReactNode, StrictMode, useCallback, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import bun from "./brands/bun.svg";
import cloudflare from "./brands/cloudflare.svg";
import sentry from "./brands/sentry.svg";
import stellar from "./brands/stellar.svg";
import varial from "./brands/varial.svg";
import { type Live, readLive } from "./chain";
import { watch } from "./report";
import { addressLink, type Published, percent, portion, short } from "./tables";
import "./site.css";

const PAGES = [
  ["/look-up/", "Look up"],
  ["/try/", "Try it"],
  ["/start/", "Start one"],
  ["/claim/", "Claim"],
  ["/repayment/", "Repayment"],
  ["/return/", "Return"],
  ["/unclaimed/", "Unclaimed"],
  ["/check/", "Check a table"],
] as const;

const BRANDS = Object.entries({
  Stellar: stellar,
  Varial: varial,
  Bun: bun,
  Cloudflare: cloudflare,
  Sentry: sentry,
});

/** Moves the light on the glass under the pointer. */
function light({ target, clientX, clientY }: PointerEvent) {
  const glass = target instanceof Element && target.closest<HTMLElement>(".glass");
  if (!glass) return;
  const { left, top } = glass.getBoundingClientRect();
  glass.style.setProperty("--x", `${clientX - left}px`);
  glass.style.setProperty("--y", `${clientY - top}px`);
}

export function mount(path: string, page: ReactNode) {
  const root = document.getElementById("root");
  if (!root) throw new Error("The page has no root element");
  watch();
  addEventListener("pointermove", light, { passive: true });
  const onUncaughtError = (error: unknown) => {
    reportError(error);
    root.textContent = "This page failed. Reload it to try again.";
  };
  createRoot(root, { onUncaughtError }).render(
    <StrictMode>
      <a className="skip" href="#main">
        Skip to content
      </a>
      <header className="top glass">
        <a className="name" href="/">
          <img src="/icon.svg" alt="" width="34" height="34" />
          Second Round
        </a>
        <button type="button" className="menu second" popoverTarget="pages">
          Menu
        </button>
        <nav id="pages" aria-label="Pages" popover="auto">
          {PAGES.map(([href, label]) => (
            <a key={href} href={href} aria-current={href === path ? "page" : undefined}>
              {label}
            </a>
          ))}
        </nav>
      </header>
      <main id="main" tabIndex={-1}>
        {page}
      </main>
      <footer>
        <div className="foot">
          <p>
            A hackathon project for Stellar, on testnet only. It has no independent audit, and no
            recovery team runs it or has agreed to use it. Do not send it real money.
          </p>
          <nav aria-label="About this project">
            <ul className="about">
              {MORE.map(([label, path]) => (
                <li key={label}>
                  <a href={path.startsWith("/") ? path : `${REPO}/${path}`}>{label}</a>
                </li>
              ))}
            </ul>
          </nav>
        </div>
        <div className="foot">
          <p id="brands">Built with these. None of them is a partner.</p>
          <ul className="brands" aria-labelledby="brands">
            {BRANDS.map(([name, logo]) => (
              <li key={name}>
                <img src={logo} alt="" />
                {name}
              </li>
            ))}
          </ul>
        </div>
      </footer>
    </StrictMode>,
  );
}

const REPO = "https://github.com/LSUDOKO/second-round";
/** What a careful visitor asks for next. Papers open in GitHub's viewer, which needs no download. */
const MORE = [
  ["Source code", ""],
  ["White paper", "blob/main/docs/whitepaper.pdf"],
  ["How it is built", "blob/main/docs/DESIGN.md"],
  ["Security and its limits", "blob/main/SECURITY.md"],
  ["Shared repayments as JSON", "/api/repayments"],
] as const;

/** The top of a page: what it is for, and the object that stands for it. */
export function Intro({
  title,
  art,
  children,
}: {
  title: string;
  art: string;
  children: ReactNode;
}) {
  return (
    <header className="intro">
      <div>
        <h1>{title}</h1>
        {children}
      </div>
      <img src={art} alt="" width="640" height="640" />
    </header>
  );
}

type Debt = { owed: bigint; prior: bigint; paid?: bigint; due?: bigint; more?: bigint };

/**
 * One debt drawn to the same width as every other, so the dashed line for what round one reached
 * runs straight down a list. The numbers are always beside it, so screen readers skip it.
 */
export function Bar({
  owed,
  prior,
  paid = 0n,
  due = 0n,
  more = 0n,
  level,
}: Debt & { level: number }) {
  const parts = { before: prior, here: paid, due, more };
  return (
    <span className="bar" aria-hidden="true">
      <span className="fill">
        {Object.entries(parts).map(([name, amount]) => (
          <span key={name} className={name} style={{ width: percent(portion(amount, owed)) }} />
        ))}
      </span>
      {level > 0 && <span className="level" style={{ left: percent(level) }} />}
    </span>
  );
}

const KEY = {
  before: "Paid before",
  here: "Paid here",
  due: "Due now",
  more: "If more comes back",
  level: "What round one reached",
};

export function Key({ show }: { show: (keyof typeof KEY)[] }) {
  return (
    <ul className="key" aria-hidden="true">
      {show.map((name) => (
        <li key={name}>
          <span className={`swatch ${name}`} />
          {KEY[name]}
        </li>
      ))}
    </ul>
  );
}

export function Address({ id, network }: { id: string; network: Published["network"] }) {
  return (
    <a className="address" href={addressLink(network, id)} title={id}>
      {short(id)}
    </a>
  );
}

export type Reading =
  { state: "loading" } | { state: "failed" } | { state: "ready"; live: Live; at: Date };

/** The published repayment's state, read from testnet when the page opens and on request. */
export function useLive(): [Reading, () => void] {
  const [reading, setReading] = useState<Reading>({ state: "loading" });
  const load = useCallback(() => {
    setReading({ state: "loading" });
    readLive().then(
      (live) => setReading({ state: "ready", live, at: new Date() }),
      () => setReading({ state: "failed" }),
    );
  }, []);
  useEffect(load, [load]);
  return [reading, load];
}

export function ReadingStatus({ reading, retry }: { reading: Reading; retry: () => void }) {
  return (
    <p className="reading" role="status">
      {reading.state === "loading" && "Reading the contract on testnet."}
      {reading.state === "ready" &&
        `Read from the contract on testnet at ${reading.at.toLocaleTimeString()}. `}
      {reading.state === "failed" &&
        "Testnet did not answer, so what was paid here is not shown. The published table is still below. "}
      {reading.state !== "loading" && (
        <button type="button" className="plain" onClick={retry}>
          Read again
        </button>
      )}
    </p>
  );
}
