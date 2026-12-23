import { useCallback, useEffect, useRef, useState } from "react";
import { getLenis, scrollToTarget } from "../lib/smooth";
import { complete, run, SUGGESTIONS } from "../lib/shell";
import { play } from "../lib/sound";

const TONES = { bright: "text-bone", soft: "text-mute", error: "text-[#ff8a5c]", input: "text-bone" };

function Line({ line }) {
  if (line.facts)
    return (
      <div className="my-3 flex items-start gap-10">
        {line.face && (
          <pre aria-hidden="true" className="hidden text-[9px] leading-[1.02] text-taxi md:block">
            {line.face}
          </pre>
        )}
        <dl className="grid grid-cols-[auto_1fr] gap-x-5 gap-y-1">
          {line.facts.map((fact, i) =>
            fact ? (
              <div key={fact[0]} className="contents">
                <dt className="text-taxi">{fact[0]}</dt>
                <dd>{fact[1]}</dd>
              </div>
            ) : (
              <div key={i} className="col-span-2 my-1.5 border-t border-bone/15" />
            )
          )}
        </dl>
      </div>
    );
  const body = (
    <>
      {line.prompt && <span className="mr-2 text-taxi">❯</span>}
      <span className={TONES[line.tone] ?? "text-bone/85"}>{line.text}</span>
      {line.note && <span className="text-mute"> {line.note}</span>}
      {line.source && <span className="mt-0.5 block text-[0.85em] text-mute">{line.source}</span>}
    </>
  );
  const className = `block ${line.pre ? "whitespace-pre-wrap" : ""} ${line.prompt ? "mt-4" : ""}`;
  return line.href ? (
    <a href={line.href} target={line.href.startsWith("http") ? "_blank" : undefined} rel="noreferrer" className={`${className} hover:bg-taxi hover:[&_*]:text-ink`}>
      {body}
    </a>
  ) : (
    <p className={className}>{body}</p>
  );
}

// A drop-down console, opened with "/" or the button in the nav. The commands live in lib/shell.js.
export default function Terminal({ open, onClose }) {
  const dialog = useRef(null);
  const screen = useRef(null);
  const input = useRef(null);
  const history = useRef({ list: [], at: 0 });
  const nextId = useRef(0);
  const started = useRef(false);
  const [lines, setLines] = useState([]);
  const [busy, setBusy] = useState(false);

  const print = useCallback((line) => {
    const id = nextId.current++;
    setLines((all) => [...all.slice(-250), { ...line, id }]);
    return id;
  }, []);

  const execute = useCallback(
    async (text, { silent } = {}) => {
      if (!silent) print({ text, tone: "input", prompt: true });
      setBusy(true);
      await run(text, {
        print,
        clear: () => setLines([]),
        close: () => dialog.current?.close(),
        goTo: (section) => {
          dialog.current?.close();
          getLenis()?.start();
          scrollToTarget(section === "top" ? 0 : `#${section}`, { duration: 2 });
        },
        // A line that grows while an answer is being written.
        stream: () => {
          const id = print({ text: "…", tone: "soft" });
          let answer = "";
          return {
            add: (piece, source) => {
              answer += piece;
              setLines((all) => all.map((l) => (l.id === id ? { ...l, text: answer, tone: "bright", source } : l)));
            },
          };
        },
        wide: window.innerWidth >= 768,
      });
      setBusy(false);
    },
    [print]
  );

  useEffect(() => {
    const el = dialog.current;
    if (!open || el.open) return;
    el.showModal();
    getLenis()?.stop();
    input.current?.focus();
    play("open");
    if (!started.current) {
      started.current = true;
      execute("neofetch", { silent: true });
    }
  }, [open, execute]);

  useEffect(() => {
    screen.current?.scrollTo({ top: screen.current.scrollHeight });
  }, [lines]);

  const submit = (event) => {
    event.preventDefault();
    const text = input.current.value.trim();
    if (!text || busy) return;
    history.current.list.push(text);
    history.current.at = history.current.list.length;
    input.current.value = "";
    execute(text);
  };

  const onKeyDown = (event) => {
    const field = input.current;
    const past = history.current;
    if (event.key === "Tab" && field.value && !event.shiftKey) {
      const full = complete(field.value);
      if (full !== field.value) {
        event.preventDefault();
        field.value = full;
      }
    } else if (event.key === "ArrowUp" || event.key === "ArrowDown") {
      event.preventDefault();
      past.at = Math.min(past.list.length, Math.max(0, past.at + (event.key === "ArrowUp" ? -1 : 1)));
      field.value = past.list[past.at] ?? "";
    } else if (event.key.length === 1) play("key");
  };

  return (
    <dialog
      ref={dialog}
      aria-label="Terminal"
      data-lenis-prevent
      onClose={() => {
        getLenis()?.start();
        onClose();
      }}
      onClick={(event) => event.target === dialog.current && dialog.current.close()}
      className="terminal font-mono text-[13px] leading-[1.55] text-bone/85 md:text-sm"
    >
      <div className="flex h-full flex-col">
        <div className="label flex items-center justify-between border-b border-bone/15 px-5 py-3 md:px-10">
          <span>
            apurba<span className="text-taxi">@</span>kolkata
          </span>
          <button type="button" onClick={() => dialog.current.close()} className="-mr-2 px-2 py-1 hover:text-taxi">
            Close <kbd className="ml-1 hidden text-mute sm:inline">Esc</kbd>
          </button>
        </div>

        <div ref={screen} role="log" aria-live="polite" tabIndex={-1} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4 md:px-10">
          <p className="text-bone">Type help, pick a command below, or just ask something about Apurba.</p>
          {lines.map((line) => (
            <Line key={line.id} line={line} />
          ))}
        </div>

        <div className="flex gap-2 overflow-x-auto px-5 pb-3 [scrollbar-width:none] md:px-10">
          {SUGGESTIONS.map((name) => (
            <button
              key={name}
              type="button"
              disabled={busy}
              onClick={() => execute(name)}
              className="shrink-0 border border-bone/25 px-3 py-1.5 transition-colors hover:border-taxi hover:bg-taxi hover:text-ink disabled:opacity-50"
            >
              {name}
            </button>
          ))}
        </div>
        <form onSubmit={submit} className="flex items-center gap-3 border-t border-bone/15 px-5 py-4 md:px-10">
          <span className="text-taxi" aria-hidden="true">
            ❯
          </span>
          <input
            ref={input}
            aria-label="Command or question"
            placeholder="does Apurba know Rust?"
            onKeyDown={onKeyDown}
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="go"
            className="w-full bg-transparent text-base text-bone caret-taxi outline-none placeholder:text-mute focus-visible:outline-none"
          />
        </form>
      </div>
    </dialog>
  );
}
