import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import { noteFor, NOT_SENT, statusText, type StreamPhase } from './chat-status';
import {
  ArrowDownIcon,
  ArrowUpIcon,
  ChevronDownIcon,
  MenuIcon,
  PencilIcon,
  StopIcon,
  TrashIcon,
} from './icons';
import { Markdown } from './markdown';
import { ReceiptLine } from './ReceiptLine';
import { CONVERSATION_LIST_ID } from './Sidebar';
import { useMediaQuery } from './useMediaQuery';
import {
  END_THRESHOLD_REM,
  isAtEnd,
  scrollBehavior,
  shouldFollow,
  type FollowReason,
} from './scroll';
import type { ConversationWithMessages, Message } from './types';

/** Where a hardware keyboard is likely: the Enter / Shift+Enter hint is shown only there. */
const KEYBOARD_QUERY = '(hover: hover) and (pointer: fine)';

const WORDS = {
  emptyTitle: 'Ask anything.',
  emptyLine: "Under each answer you'll see where it was made.",
  opening: 'Opening…',
  placeholder: 'Message the assistant',
  keyHint: 'Enter to send · Shift+Enter for a new line',
};

/** The question just sent and the answer arriving for it. */
export interface Streaming {
  question: string;
  answer: string;
  /** When Send was pressed (Date.now()), for the status line's counter. */
  startedAt: number;
}

/**
 * Under the answer being written, in place of the footer row (design 4.8). Not a live region:
 * App's status region announces the start and the end once; the counter is never announced.
 */
function StatusLine({ phase, startedAt }: { phase: StreamPhase; startedAt: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (phase !== 'waiting') return; // the counter ticks only while waiting
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [phase]);
  const { line, hint } = statusText(phase, Math.max(0, now - startedAt));
  return (
    <div className="status">
      <p className="status-line">
        <span className="dot" aria-hidden="true" />
        {line}
      </p>
      {hint && <p className="status-hint">{hint}</p>}
    </div>
  );
}

interface Props {
  detail: ConversationWithMessages | null;
  defaultModel: string | null;
  /** Models this gateway allows, and the one the next message uses. */
  models: string[];
  model: string | null;
  onModelChange(model: string): void;
  onBranch(messageId: string): void;
  /** Opens the conversation list (a drawer on phones). */
  onMenu(): void;
  streaming: Streaming | null;
  /** Resolves false if nothing was sent (the text stays in the box). */
  onSend(content: string): Promise<boolean>;
  onStop(): void;
  onRename(title: string): void;
  onDelete(): void;
  /** Focus targets App moves to: the title after picking, the field after New chat or the skip link. */
  titleRef: RefObject<HTMLHeadingElement | null>;
  fieldRef: RefObject<HTMLTextAreaElement | null>;
  menuRef: RefObject<HTMLButtonElement | null>;
  /** The phone drawer is open (the menu button's aria-expanded). */
  drawerOpen: boolean;
  /** The person picked this conversation and it has not loaded yet. */
  opening: boolean;
}

function Bubble({
  role,
  text,
  note,
  receipt,
  onBranch,
  status,
}: {
  role: Message['role'];
  text: string;
  note?: string;
  receipt?: Message['receipt'];
  /** The status line, for the answer being written. */
  status?: ReactNode;
  /** Answers only (owner, question 1); null while an answer is running: dimmed, not hidden. */
  onBranch?: (() => void) | null;
}) {
  const branch = onBranch !== undefined && (
    <button
      type="button"
      className="ghost branch"
      onClick={onBranch ?? undefined}
      disabled={onBranch === null}
      aria-label="Branch from here: start a new conversation from this point"
    >
      Branch from here
    </button>
  );
  return (
    <div className={`msg ${role}`}>
      <div className="who">{role === 'user' ? 'You' : 'Assistant'}</div>
      <div className="body">
        {role === 'assistant' ? <Markdown text={text} /> : <p className="plain">{text}</p>}
      </div>
      {note && <div className="note">{note}</div>}
      {status}
      {receipt ? (
        <ReceiptLine receipt={receipt} end={branch} />
      ) : (
        branch && <div className="answer-footer">{branch}</div>
      )}
    </div>
  );
}

export function ChatView({
  detail,
  defaultModel,
  models,
  model,
  onModelChange,
  onBranch,
  onMenu,
  streaming,
  onSend,
  onStop,
  onRename,
  onDelete,
  titleRef,
  fieldRef: field,
  menuRef,
  drawerOpen,
  opening,
}: Props) {
  const [draft, setDraft] = useState('');
  /** Refused before the start: the text is back in the box; shown until the person types or sends. */
  const [notSent, setNotSent] = useState(false);
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(detail?.title ?? '');
  const list = useRef<HTMLDivElement>(null);
  /** The list's height when last measured: new text is judged against the height before it. */
  const lastHeight = useRef(0);
  const [showJump, setShowJump] = useState(false);
  const renameButton = useRef<HTMLButtonElement>(null);
  /** Stop had focus: when the answer ends it disappears, so focus moves to the field. */
  const stopFocused = useRef(false);
  const busy = streaming !== null;
  const keyboard = useMediaQuery(KEYBOARD_QUERY);

  // Never leave focus on a button that just disappeared (design 4.11).
  useEffect(() => {
    if (!busy && stopFocused.current) {
      stopFocused.current = false;
      field.current?.focus();
    }
  }, [busy]);

  useEffect(() => {
    setTitle(detail?.title ?? '');
  }, [detail?.title]);

  /** Leaves the rename form (Save, Cancel or Escape): focus back on Rename. */
  const stopEditing = () => {
    setEditing(false);
    setTitle(detail?.title ?? '');
    requestAnimationFrame(() => renameButton.current?.focus());
  };
  /** Where the reader is; "Jump to latest" shows when they are more than 4rem above the end. */
  const threshold = () =>
    END_THRESHOLD_REM * (parseFloat(getComputedStyle(document.documentElement).fontSize) || 16);

  const measure = () => {
    const el = list.current;
    if (!el) return;
    lastHeight.current = el.scrollHeight;
    setShowJump(!isAtEnd(el, threshold()));
  };

  const follow = (reason: FollowReason) => {
    const el = list.current;
    if (!el) return;
    // Was the reader at the end when the text arrived? Their scroll position now (a scroll event
    // can come a frame late) against the height before the text: never pull back a reader who
    // just scrolled up.
    const before = { scrollTop: el.scrollTop, clientHeight: el.clientHeight };
    const wasAtEnd = isAtEnd(
      { ...before, scrollHeight: lastHeight.current || el.scrollHeight },
      threshold(),
    );
    if (shouldFollow(reason, wasAtEnd)) el.scrollTop = el.scrollHeight;
    measure(); // text that grew below a reader who scrolled up shows the pill
  };

  // Layout effects, so the list never paints at the old place first. Braces matter: an effect
  // must return nothing or a cleanup function.
  useLayoutEffect(() => {
    follow('open'); // another conversation, or a new chat, starts at its end
  }, [detail?.id]);
  useLayoutEffect(() => {
    if (streaming) follow('send');
  }, [streaming?.startedAt]);
  useLayoutEffect(() => {
    follow('text');
  }, [streaming?.answer, detail?.messages.length]);

  const jumpToLatest = () => {
    const el = list.current;
    if (!el) return;
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.scrollTo({ top: el.scrollHeight, behavior: scrollBehavior(reduce) });
    el.focus({ preventScroll: true }); // keyboard and screen readers continue from the latest
  };

  const submit = async (e?: FormEvent) => {
    e?.preventDefault();
    const content = draft.trim();
    if (!content || busy) return;
    setDraft('');
    setNotSent(false);
    field.current?.focus(); // after Send by click: Send turns into Stop
    if (!(await onSend(content))) {
      setDraft(content); // refused: give the text back
      setNotSent(true);
    }
  };

  const stop = () => {
    onStop();
    field.current?.focus();
  };

  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void submit();
    }
  };

  const current = model ?? detail?.defaultModel ?? defaultModel;

  return (
    <section className="chat">
      <header className="chat-header">
        <button
          type="button"
          className="ghost menu icon-button"
          ref={menuRef}
          onClick={onMenu}
          aria-label="Conversations"
          aria-expanded={drawerOpen}
          aria-controls={CONVERSATION_LIST_ID}
        >
          <MenuIcon />
        </button>
        {detail && editing ? (
          <form
            className="rename"
            onSubmit={(e) => {
              e.preventDefault();
              if (!title.trim()) return;
              onRename(title.trim());
              setEditing(false);
              requestAnimationFrame(() => renameButton.current?.focus());
            }}
          >
            <input
              aria-label="Conversation title"
              value={title}
              maxLength={200}
              autoFocus
              onFocus={(e) => e.currentTarget.select()}
              onKeyDown={(e) => {
                if (e.key === 'Escape') stopEditing();
              }}
              onChange={(e) => setTitle(e.target.value)}
            />
            <button type="submit" className="primary" disabled={!title.trim()}>
              Save
            </button>
            <button type="button" className="ghost" onClick={stopEditing}>
              Cancel
            </button>
          </form>
        ) : (
          <h1
            className={opening ? 'title muted' : 'title'}
            ref={titleRef}
            tabIndex={-1}
            title={opening ? undefined : detail ? detail.title || 'Untitled' : 'New chat'}
          >
            {opening ? WORDS.opening : detail ? detail.title || 'Untitled' : 'New chat'}
          </h1>
        )}
        {detail && !editing && !opening && (
          <div className="header-actions">
            <button
              type="button"
              className="ghost icon-text"
              ref={renameButton}
              onClick={() => setEditing(true)}
            >
              <PencilIcon />
              <span className="narrow-hidden">Rename</span>
            </button>
            <button
              type="button"
              className="ghost danger icon-text"
              onClick={onDelete}
              disabled={busy}
            >
              <TrashIcon />
              <span className="narrow-hidden">Delete</span>
            </button>
          </div>
        )}
      </header>

      {/* Not a live region: the growing text would be read piece by piece. App's status region
          announces the answer once, when it is ready. */}
      <div
        className="messages"
        ref={list}
        onScroll={measure}
        tabIndex={-1}
        role="region"
        aria-label="Conversation"
      >
        {opening ? (
          <p className="welcome muted">{WORDS.opening}</p>
        ) : (
          !detail &&
          !streaming && (
            <div className="welcome">
              <p className="welcome-title">{WORDS.emptyTitle}</p>
              <p className="muted">{WORDS.emptyLine}</p>
            </div>
          )
        )}
        {/* While another conversation opens, the old one's messages are not shown under its name. */}
        {!opening &&
          detail?.messages.map((m) => (
            <Bubble
              key={m.id}
              role={m.role}
              text={m.content}
              note={noteFor(m.status)}
              receipt={m.receipt}
              onBranch={m.role !== 'assistant' ? undefined : busy ? null : () => onBranch(m.id)}
            />
          ))}
        {streaming && (
          <>
            <Bubble role="user" text={streaming.question} />
            <Bubble
              role="assistant"
              text={streaming.answer}
              status={
                <StatusLine
                  phase={streaming.answer ? 'writing' : 'waiting'}
                  startedAt={streaming.startedAt}
                />
              }
            />
          </>
        )}
      </div>

      {/* Just before the composer, so its Tab position matches where it is drawn. */}
      <div className="jump-wrap">
        {showJump && (
          <button type="button" className="jump" onClick={jumpToLatest}>
            <ArrowDownIcon />
            Jump to latest
          </button>
        )}
      </div>

      {/* One box (design, owner's look 2026-12-06): the field on top; the model picker and a
          round Send (Stop while answering) in a row inside the box, at the bottom. */}
      <form className="composer" onSubmit={submit}>
        {/* Always rendered so screen readers announce the words when they appear. */}
        <p className="not-sent" role="status">
          {notSent ? NOT_SENT : ''}
        </p>
        <div className="composer-box">
          <textarea
            ref={field}
            id="composer-field"
            aria-label="Message"
            aria-describedby={keyboard ? 'composer-hint' : undefined}
            placeholder={WORDS.placeholder}
            value={draft}
            rows={3}
            onChange={(e) => {
              setDraft(e.target.value);
              setNotSent(false);
            }}
            onKeyDown={onKey}
          />
          <div className="composer-row">
            <div className="composer-model">
              {models.length > 1 && current ? (
                <span className="select-wrap">
                  <select
                    className="model"
                    aria-label="Model"
                    value={current}
                    disabled={busy}
                    onChange={(e) => onModelChange(e.target.value)}
                  >
                    {/* keep the current one listed even if it was removed from Ollama since */}
                    {[...new Set([current, ...models])].map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                  <ChevronDownIcon />
                </span>
              ) : (
                current && (
                  <span className="model" title="Model">
                    {current}
                  </span>
                )
              )}
            </div>
            {busy ? (
              <button
                type="button"
                className="send-button stop icon-button"
                onClick={stop}
                onFocus={() => (stopFocused.current = true)}
                onBlur={() => (stopFocused.current = false)}
                aria-label="Stop"
              >
                <StopIcon />
              </button>
            ) : (
              <button
                type="submit"
                className="send-button primary icon-button"
                disabled={!draft.trim()}
                aria-label="Send"
              >
                <ArrowUpIcon />
              </button>
            )}
          </div>
        </div>
        {/* Not rendered on touch screens: a hidden element named by aria-describedby is still read. */}
        {keyboard && (
          <p className="composer-hint" id="composer-hint">
            {WORDS.keyHint}
          </p>
        )}
      </form>
    </section>
  );
}
