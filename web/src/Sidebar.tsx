import type { RefObject } from 'react';
import { CloseIcon } from './icons';
import type { ThemeChoice } from './theme';
import { ThemeSwitch } from './ThemeSwitch';
import type { Conversation } from './types';

/** The conversation list's first load (later reloads keep the list and use the banner). */
export type ListState = 'loading' | 'ready' | 'failed';

const WORDS = {
  loading: 'Loading conversations…',
  empty: 'No conversations yet. Your chats will appear here.',
  failed: "Couldn't load your conversations. Reload the page to try again.",
  more: 'Load more',
  moreBusy: 'Loading…',
};

/** The list's id, for the menu button's aria-controls. */
export const CONVERSATION_LIST_ID = 'conversation-list';

interface Props {
  /** On a phone with the drawer closed: unreachable by Tab, VoiceOver and Switch Control. */
  inert: boolean;
  newChatRef: RefObject<HTMLButtonElement | null>;
  devicesRef: RefObject<HTMLButtonElement | null>;
  /** Closes the drawer (phone). */
  onClose(): void;
  conversations: Conversation[];
  listState: ListState;
  loadingMore: boolean;
  activeId: string | null;
  hasMore: boolean;
  email: string;
  onOpen(id: string): void;
  onNew(): void;
  onMore(): void;
  onSignOut(): void;
  onBackup(): void;
  onDevices(): void;
  theme: ThemeChoice;
  onTheme(next: ThemeChoice): void;
}

export function Sidebar(p: Props) {
  return (
    <nav className="sidebar" id={CONVERSATION_LIST_ID} aria-label="Conversations" inert={p.inert}>
      {/* Phone only (CSS): the drawer's own header */}
      <div className="drawer-header">
        <p className="drawer-title">Conversations</p>
        <button
          type="button"
          className="ghost icon-button"
          onClick={p.onClose}
          aria-label="Close conversations"
        >
          <CloseIcon />
        </button>
      </div>
      <button type="button" className="primary new-chat" onClick={p.onNew} ref={p.newChatRef}>
        + New chat
      </button>
      <ul className="conversations">
        {p.conversations.map((c) => (
          <li key={c.id}>
            <button
              type="button"
              className={c.id === p.activeId ? 'conv active' : 'conv'}
              aria-current={c.id === p.activeId ? 'page' : undefined}
              onClick={() => p.onOpen(c.id)}
            >
              <span className="conv-title" title={c.title || 'Untitled'}>
                {c.title || 'Untitled'}
              </span>
              {c.parentConversationId && <span className="tag">branch</span>}
            </button>
          </li>
        ))}
        {p.conversations.length === 0 && (
          // The words sit in the list itself: on a phone the banner can be behind the drawer.
          <li className="muted empty">
            {p.listState === 'loading'
              ? WORDS.loading
              : p.listState === 'failed'
                ? WORDS.failed
                : WORDS.empty}
          </li>
        )}
      </ul>
      {p.hasMore && (
        <button type="button" className="ghost more" onClick={p.onMore} disabled={p.loadingMore}>
          {p.loadingMore ? WORDS.moreBusy : WORDS.more}
        </button>
      )}
      <div className="sidebar-divider" />
      <button
        type="button"
        className="ghost backup"
        ref={p.devicesRef}
        onClick={p.onDevices}
        title="Connect a phone, see and remove signed-in devices"
      >
        Phones &amp; devices
      </button>
      <button
        type="button"
        className="ghost backup"
        onClick={p.onBackup}
        title="Save a copy of all conversations"
      >
        Back up
      </button>
      <ThemeSwitch choice={p.theme} onChange={p.onTheme} />
      <div className="account">
        <span className="muted" title={p.email}>
          {p.email}
        </span>
        <button type="button" className="ghost" onClick={p.onSignOut}>
          Sign out
        </button>
      </div>
    </nav>
  );
}
