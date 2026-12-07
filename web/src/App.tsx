import { useCallback, useEffect, useRef, useState, type MouseEvent } from 'react';
import { api, ApiError } from './api';
import { Banner, type Problem } from './Banner';
import { announcementFor, answerStillSaving, createAnnouncer, sendOutcome } from './chat-status';
import { ChatView, type Streaming } from './ChatView';
import { DevicesPanel } from './DevicesPanel';
import { closesOnKey, devicesReturnTarget, drawerState, NARROW_QUERY } from './drawer';
import { Sidebar, type ListState } from './Sidebar';
import type { Conversation, ConversationWithMessages, Me } from './types';
import { useMediaQuery } from './useMediaQuery';
import { useTheme } from './useTheme';

type Phase = 'loading' | 'signedOut' | 'ready';

/** After Stop the gateway saves what arrived a moment later: look again this often, this many times. */
const SAVED_PART_RETRY_MS = 500;
const SAVED_PART_RETRIES = 4;

type FocusTarget = 'title' | 'field' | 'menu' | 'devices' | 'newChat';

const asProblem = (err: unknown): Problem =>
  err instanceof ApiError
    ? { message: err.message, hint: err.hint }
    : { message: 'Something went wrong.', hint: String(err) };

export function App() {
  // First, before any early return: the theme follows the device live on every page.
  const [theme, setTheme] = useTheme();
  const narrow = useMediaQuery(NARROW_QUERY); // a phone-sized window: the one breakpoint
  const [phase, setPhase] = useState<Phase>('loading');
  const [me, setMe] = useState<Me | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [listState, setListState] = useState<ListState>('loading');
  const [loadingMore, setLoadingMore] = useState(false);
  /** The conversation the person picked, until it has loaded ("Opening…"). */
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  /** The open conversation, for async work that must not overwrite another one. */
  const activeRef = useRef<string | null>(null);
  useEffect(() => {
    activeRef.current = activeId;
  }, [activeId]);
  const [detail, setDetail] = useState<ConversationWithMessages | null>(null);
  const [defaultModel, setDefaultModel] = useState<string | null>(null);
  const [models, setModels] = useState<string[]>([]);
  /** The model for the next message; follows the open conversation's model. */
  const [model, setModel] = useState<string | null>(null);
  const [streaming, setStreaming] = useState<Streaming | null>(null);
  const abort = useRef<AbortController | null>(null);
  /** The page's one polite status region (design: announcements). */
  const [announcement, setAnnouncement] = useState('');
  const [announce] = useState(() => createAnnouncer(setAnnouncement));
  /** Counts sends, so work left over from an earlier one never touches a newer one. */
  const sendCount = useRef(0);
  const started = useRef(false);
  const [showDevices, setShowDevices] = useState(false);
  const [autoPair, setAutoPair] = useState(false); // llm phone --browser: show the QR at once
  /** On a phone the conversation list is a drawer. */
  const [drawerOpen, setDrawerOpen] = useState(false); // React's StrictMode runs effects twice in development
  /**
   * The chat view's identity: changes only when the person opens another conversation or starts
   * a new chat. Keying it by the conversation id remounted it when a new chat got its id on the
   * first message, which dropped focus, the status line and a refused message's text.
   */
  const [viewKey, setViewKey] = useState(0);

  // Focus goes somewhere on purpose after these moves, once React has drawn the result (an
  // inert part of the page cannot take focus until then). Never left on what just disappeared.
  const titleRef = useRef<HTMLHeadingElement | null>(null);
  const fieldRef = useRef<HTMLTextAreaElement | null>(null);
  const menuRef = useRef<HTMLButtonElement | null>(null);
  const devicesRef = useRef<HTMLButtonElement | null>(null);
  const newChatRef = useRef<HTMLButtonElement | null>(null);
  const focusNext = useRef<FocusTarget | null>(null);
  const [focusTick, setFocusTick] = useState(0);
  const focusAfterRender = (target: FocusTarget) => {
    focusNext.current = target;
    setFocusTick((n) => n + 1);
  };
  useEffect(() => {
    const target = focusNext.current;
    if (!target) return;
    focusNext.current = null;
    const refs = {
      title: titleRef,
      field: fieldRef,
      menu: menuRef,
      devices: devicesRef,
      newChat: newChatRef,
    };
    refs[target].current?.focus();
  }, [focusTick, viewKey, drawerOpen]);

  const closeDrawer = () => {
    setDrawerOpen(false);
    focusAfterRender('menu');
  };
  // Escape closes the drawer (the Devices dialog handles its own Escape).
  useEffect(() => {
    if (!drawerOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (!closesOnKey(e.key)) return;
      setDrawerOpen(false);
      focusAfterRender('menu');
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [drawerOpen]);

  const loadList = useCallback(async () => {
    const page = await api.conversations();
    setConversations(page.data);
    setNextCursor(page.nextCursor);
  }, []);

  // Sign in from the one-time link (#code=...), then load everything.
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    (async () => {
      const params = new URLSearchParams(location.hash.slice(1));
      const code = params.get('code');
      if (code) {
        history.replaceState(null, '', location.pathname); // never leave the code in the address bar
        try {
          await api.signIn(code);
        } catch (err) {
          setProblem(asProblem(err));
        }
      }
      try {
        setMe(await api.me());
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) return setPhase('signedOut');
        setProblem(asProblem(err));
        return setPhase('signedOut');
      }
      setPhase('ready');
      if (params.get('show') === 'phone') {
        setAutoPair(true); // llm phone --browser
        setShowDevices(true);
      }
      loadList().then(
        () => setListState('ready'),
        (err) => {
          setListState('failed');
          setProblem(asProblem(err));
        },
      );
      api.defaultModel().then(
        (m) => setDefaultModel(m.id),
        (err) => setProblem(asProblem(err)),
      );
      api.models().then(
        (m) => setModels(m.data.map((x) => x.id)),
        () => {},
      ); // the banner above already explains failures
    })();
  }, [loadList]);

  /** Opens a conversation; resolves with what it loaded (null if loading failed). */
  const open = useCallback(async (id: string) => {
    setActiveId(id); // the drawer is closed by the person's own moves (pick), never by a reload
    try {
      const d = await api.conversation(id);
      // A late answer for a conversation the person has since left is not shown over the new one.
      if (activeRef.current !== id) return null;
      setDetail(d);
      setModel(d.defaultModel);
      return d;
    } catch (err) {
      setProblem(asProblem(err));
      return null;
    }
  }, []);

  /** The person picks a conversation: a fresh view for another one, focus on its title. */
  const pick = (id: string) => {
    setDrawerOpen(false);
    if (id !== activeId) {
      setViewKey((k) => k + 1);
      setOpeningId(id);
    }
    focusAfterRender('title');
    void open(id).finally(() => setOpeningId((o) => (o === id ? null : o)));
  };

  const newChat = () => {
    setViewKey((k) => k + 1);
    setOpeningId(null);
    focusAfterRender('field');
    setDrawerOpen(false);
    setActiveId(null);
    setDetail(null);
    setModel(null); // back to the gateway's default
  };

  /** Returns false when nothing was sent (refused), so the composer gets the text back. */
  const send = async (content: string): Promise<boolean> => {
    const startedAt = Date.now();
    const thisSend = ++sendCount.current;
    setProblem(null);
    let id = activeId;
    try {
      if (!id) {
        const created = await api.create(model ? { model } : {});
        id = created.id;
        setActiveId(id);
      }
    } catch (err) {
      setProblem(asProblem(err));
      return false;
    }

    const controller = new AbortController();
    abort.current = controller;
    setStreaming({ question: content, answer: '', startedAt });
    announce(announcementFor('sent'));
    let opened = false;
    let failedInStream = false;
    let aborted = false;
    let error: unknown = null;
    let answer = '';
    try {
      await api.send(
        id,
        content,
        { model: model ?? undefined, signal: controller.signal },
        {
          onOpen: () => (opened = true),
          onDelta: (text) => {
            answer += text;
            setStreaming((s) => (s ? { ...s, answer: s.answer + text } : s));
          },
          onError: (err) => {
            failedInStream = true;
            setProblem(asProblem(err));
          },
        },
      );
    } catch (err) {
      if ((err as Error).name === 'AbortError') aborted = true;
      else error = err;
    }
    // Refused before the start: nothing saved, the text goes back. Broken after the start: the
    // question is saved, so the text stays out of the box (sending it again would duplicate it).
    const outcome = sendOutcome({ opened, aborted, failedInStream, error: error !== null });
    if (error !== null) setProblem(asProblem(error));
    abort.current = null;
    setStreaming(null);
    announce(announcementFor(outcome, answer));
    // Reload this conversation only if it is still the open one: the person may have picked
    // another while it answered, and must not be pulled back (with that view's draft) to it.
    const stillOpen = () => activeRef.current === id && sendCount.current === thisSend;
    const [reloaded] = await Promise.all([stillOpen() ? open(id) : null, loadList()]).catch(
      (err) => {
        setProblem(asProblem(err));
        return [null];
      },
    );
    // The part saved after Stop can land just after this reload: look again, for up to ~2 s.
    let latest = reloaded;
    for (let tries = 0; latest && tries < SAVED_PART_RETRIES; tries++) {
      if (!answerStillSaving(outcome, answer, latest.messages)) break;
      await new Promise((resolve) => setTimeout(resolve, SAVED_PART_RETRY_MS));
      if (!stillOpen()) break; // another conversation was opened, or a new send started
      latest = await api.conversation(id).catch(() => null);
      if (latest && stillOpen()) setDetail(latest);
    }
    return outcome !== 'refused';
  };

  const rename = async (title: string) => {
    if (!activeId) return;
    try {
      await api.rename(activeId, title);
      await Promise.all([open(activeId), loadList()]);
    } catch (err) {
      setProblem(asProblem(err));
    }
  };

  const remove = async () => {
    if (!activeId || !confirm('Delete this conversation? This cannot be undone.')) return;
    try {
      await api.remove(activeId);
      newChat();
      await loadList();
    } catch (err) {
      setProblem(asProblem(err));
    }
  };

  const backup = async () => {
    try {
      const b = await api.backup();
      setProblem({
        tone: 'info',
        message: `Saved a backup of ${b.conversations} conversations.`,
        hint: `File: ${b.file}`,
      });
    } catch (err) {
      setProblem(asProblem(err)); // server mode explains it uses Postgres tools instead
    }
  };

  /** A new conversation with the history up to this message; the original stays as it is. */
  const branch = async (messageId: string) => {
    if (!activeId) return;
    try {
      const fork = await api.fork(activeId, messageId);
      await loadList();
      setViewKey((k) => k + 1);
      focusAfterRender('title');
      await open(fork.id);
      setProblem({
        tone: 'info',
        message: 'Branched into a new conversation. The original is unchanged.',
      });
    } catch (err) {
      setProblem(asProblem(err));
    }
  };

  const loadMore = async () => {
    if (!nextCursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const page = await api.conversations(nextCursor);
      setConversations((c) => [...c, ...page.data]);
      setNextCursor(page.nextCursor);
    } catch (err) {
      setProblem(asProblem(err));
    } finally {
      setLoadingMore(false);
    }
  };

  const signOut = async () => {
    await api.signOut().catch(() => {});
    setPhase('signedOut');
    setMe(null);
  };

  const skipToMessageBox = (e: MouseEvent) => {
    e.preventDefault(); // focus the field without changing the address
    setDrawerOpen(false);
    focusAfterRender('field');
  };
  const ds = drawerState({ narrow, open: drawerOpen });

  if (phase === 'loading')
    return (
      <div className="center muted" role="status">
        Loading…
      </div>
    );

  if (phase === 'signedOut') {
    return (
      <div className="center signed-out">
        {problem && <Banner problem={problem} onClose={() => setProblem(null)} />}
        <h1>Your private assistant</h1>
        <p className="lead">This browser isn't signed in.</p>
        <h2>On the computer running the assistant</h2>
        <p>Run this, and it opens this page signed in:</p>
        <pre className="code">
          <code>llm open</code>
        </pre>
        <h2>On a phone</h2>
        <p>
          On the computer, open "Phones &amp; devices" and scan the QR code. Or run{' '}
          <code>llm phone</code> there.
        </p>
        <p className="muted small">
          Conversations are saved on the computer running the assistant, not in this browser.
        </p>
      </div>
    );
  }

  return (
    <div className={drawerOpen ? 'layout drawer-open' : 'layout'}>
      <a className="skip-link" href="#composer-field" onClick={skipToMessageBox}>
        Skip to the message box
      </a>
      {ds.showScrim && <div className="scrim" onClick={closeDrawer} aria-hidden="true" />}
      {showDevices && (
        <DevicesPanel
          autoPair={autoPair}
          onClose={() => {
            setShowDevices(false);
            setAutoPair(false);
            focusAfterRender(devicesReturnTarget(narrow));
          }}
          onSignedOut={() => void signOut()}
        />
      )}
      <Sidebar
        inert={ds.sidebarInert}
        newChatRef={newChatRef}
        devicesRef={devicesRef}
        onClose={closeDrawer}
        conversations={conversations}
        listState={listState}
        loadingMore={loadingMore}
        activeId={activeId}
        hasMore={nextCursor !== null}
        email={me?.email ?? ''}
        onOpen={pick}
        onNew={newChat}
        onMore={loadMore}
        onSignOut={signOut}
        onBackup={backup}
        theme={theme}
        onTheme={setTheme}
        onDevices={() => {
          setDrawerOpen(false);
          setShowDevices(true);
        }}
      />
      <main className="main" inert={ds.mainInert}>
        {problem && <Banner problem={problem} onClose={() => setProblem(null)} />}
        <ChatView
          key={viewKey}
          opening={openingId !== null}
          titleRef={titleRef}
          fieldRef={fieldRef}
          menuRef={menuRef}
          drawerOpen={drawerOpen}
          detail={detail}
          defaultModel={defaultModel}
          models={models}
          model={model}
          onModelChange={setModel}
          onBranch={branch}
          onMenu={() => {
            setDrawerOpen(true);
            focusAfterRender('newChat');
          }}
          streaming={streaming}
          onSend={send}
          onStop={() => abort.current?.abort()}
          onRename={rename}
          onDelete={remove}
        />
      </main>
      {/* Outside the keyed ChatView, always rendered: a live region must exist before its text. */}
      <div className="visually-hidden" role="status">
        {announcement}
      </div>
    </div>
  );
}
