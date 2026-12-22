import { generateRoomCode, generateShortId, normalizeId, type PeerInfo } from '@voicecall/protocol';
import { VoiceClient } from './VoiceClient.js';
import type { IncomingCallHandle, ParticipantState, SessionMode } from './types.js';

export type EmbedPosition = 'bottom-right' | 'bottom-left' | 'top-right' | 'top-left';

export interface EmbedOptions {
  /** Signaling server URL. Defaults to current origin. */
  serverUrl?: string;
  /** Namespace separating this game from other games. */
  gameId?: string;
  /** Optional custom User ID. Defaults to a saved random short ID in localStorage. */
  userId?: string;
  /** Optional display name. */
  displayName?: string;
  /** Corner position for the floating bubble. */
  position?: EmbedPosition;
  /** Start expanded instead of collapsed bubble. */
  defaultOpen?: boolean;
  /** Optional room code to auto-join once connected (after user gesture or prompt). */
  room?: string;
}

export interface EmbedInstance {
  client: VoiceClient;
  open: () => void;
  close: () => void;
  toggle: () => void;
  destroy: () => void;
}

const STORAGE_ID_KEY = 'voicecall_embed_user_id';

function getSavedId(): string {
  try {
    const existing = localStorage.getItem(STORAGE_ID_KEY);
    if (existing) return existing;
    const created = generateShortId();
    localStorage.setItem(STORAGE_ID_KEY, created);
    return created;
  } catch {
    return generateShortId();
  }
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const STYLES = `
  :host {
    all: initial;
    font-family: Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    color: #f1f5f9;
    z-index: 2147483640;
    position: fixed;
    pointer-events: none;
  }
  :host([data-pos="bottom-right"]) { right: 16px; bottom: 16px; }
  :host([data-pos="bottom-left"])  { left: 16px; bottom: 16px; }
  :host([data-pos="top-right"])    { right: 16px; top: 16px; }
  :host([data-pos="top-left"])     { left: 16px; top: 16px; }

  * { box-sizing: border-box; }

  .wrap {
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 10px;
    pointer-events: none;
  }
  :host([data-pos$="left"]) .wrap { align-items: flex-start; }
  :host([data-pos^="top"]) .wrap { flex-direction: column-reverse; }

  .panel {
    pointer-events: auto;
    width: 300px;
    max-width: calc(100vw - 32px);
    background: rgba(11, 17, 32, 0.96);
    border: 1px solid rgba(51, 65, 85, 0.85);
    border-radius: 18px;
    box-shadow: 0 20px 50px rgba(0, 0, 0, 0.55);
    backdrop-filter: blur(14px);
    overflow: hidden;
    display: none;
    flex-direction: column;
  }
  .panel.open { display: flex; }

  .header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 12px 14px;
    border-bottom: 1px solid rgba(30, 41, 59, 0.9);
  }
  .brand { display: flex; align-items: center; gap: 8px; }
  .dot {
    width: 8px;
    height: 8px;
    border-radius: 999px;
    background: #f59e0b;
  }
  .dot.online { background: #34d399; box-shadow: 0 0 8px #34d399; }
  .title { font-size: 13px; font-weight: 700; color: #fff; }
  .game-tag {
    font-size: 10px;
    color: #94a3b8;
    background: rgba(30, 41, 59, 0.9);
    padding: 2px 6px;
    border-radius: 6px;
    max-width: 100px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .icon-btn {
    border: none;
    background: transparent;
    color: #94a3b8;
    cursor: pointer;
    padding: 4px;
    border-radius: 8px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
  }
  .icon-btn:hover { background: rgba(51, 65, 85, 0.5); color: #fff; }

  .body { padding: 12px 14px; display: flex; flex-direction: column; gap: 10px; }

  .id-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    background: rgba(2, 6, 23, 0.65);
    border: 1px solid rgba(51, 65, 85, 0.7);
    border-radius: 11px;
    padding: 7px 10px;
  }
  .id-label { font-size: 9px; text-transform: uppercase; letter-spacing: 0.08em; color: #64748b; }
  .id-val { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; font-weight: 700; color: #67e8f9; letter-spacing: 0.06em; }

  .tabs {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 4px;
    background: rgba(2, 6, 23, 0.65);
    border-radius: 10px;
    padding: 3px;
  }
  .tab {
    border: none;
    background: transparent;
    color: #94a3b8;
    font-size: 12px;
    font-weight: 600;
    padding: 6px;
    border-radius: 8px;
    cursor: pointer;
  }
  .tab.active { background: #1e293b; color: #fff; }

  .input {
    width: 100%;
    border-radius: 10px;
    border: 1px solid #334155;
    background: rgba(2, 6, 23, 0.8);
    color: #fff;
    padding: 8px 10px;
    font-size: 12px;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    letter-spacing: 0.05em;
    outline: none;
  }
  .input:focus { border-color: #06b6d4; }

  .btn {
    border: none;
    border-radius: 10px;
    padding: 8px 12px;
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    transition: filter 0.15s ease, transform 0.1s ease;
  }
  .btn:active { transform: scale(0.97); }
  .btn:disabled { opacity: 0.45; cursor: not-allowed; }
  .btn-primary { background: linear-gradient(90deg, #06b6d4, #4f46e5); color: #fff; width: 100%; }
  .btn-secondary { background: #1e293b; color: #e2e8f0; border: 1px solid #334155; width: 100%; }
  .btn-copy { background: #1e293b; color: #e2e8f0; padding: 5px 8px; font-size: 11px; border-radius: 8px; }
  .btn-accept { background: #10b981; color: #052e16; flex: 1; }
  .btn-danger { background: #e11d48; color: #fff; flex: 1; }

  .row { display: flex; gap: 6px; }
  .error {
    font-size: 11px;
    color: #fda4af;
    background: rgba(244, 63, 94, 0.12);
    border: 1px solid rgba(244, 63, 94, 0.3);
    border-radius: 9px;
    padding: 6px 9px;
  }
  .incoming {
    border-radius: 12px;
    border: 1px solid rgba(16, 185, 129, 0.4);
    background: rgba(16, 185, 129, 0.1);
    padding: 10px;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .incoming-title { font-size: 10px; text-transform: uppercase; letter-spacing: 0.08em; color: #6ee7b7; font-weight: 700; }
  .incoming-name { font-size: 13px; font-weight: 700; color: #fff; }

  .session-box {
    border-radius: 12px;
    border: 1px solid rgba(99, 102, 241, 0.35);
    background: rgba(15, 23, 42, 0.75);
    padding: 10px;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .session-head { display: flex; align-items: center; justify-content: space-between; gap: 6px; }
  .session-code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; font-weight: 700; color: #a5b4fc; }

  .peers { display: flex; flex-direction: column; gap: 6px; max-height: 150px; overflow-y: auto; }
  .peer {
    display: flex;
    flex-direction: column;
    gap: 4px;
    background: rgba(2, 6, 23, 0.55);
    border: 1px solid rgba(51, 65, 85, 0.65);
    border-radius: 9px;
    padding: 6px 8px;
  }
  .peer.speaking { border-color: #34d399; box-shadow: 0 0 12px rgba(52, 211, 153, 0.28); }
  .peer-top { display: flex; align-items: center; justify-content: space-between; font-size: 12px; }
  .peer-name { display: flex; align-items: center; gap: 6px; font-weight: 600; color: #f1f5f9; }
  .speak-dot { width: 7px; height: 7px; border-radius: 999px; background: #475569; }
  .speak-dot.on { background: #34d399; box-shadow: 0 0 6px #34d399; }
  .peer-muted { font-size: 10px; color: #fda4af; }
  .slider { width: 100%; height: 4px; accent-color: #06b6d4; cursor: pointer; }

  .controls {
    display: grid;
    grid-template-columns: 1fr 1fr auto;
    gap: 6px;
    padding: 10px 14px;
    border-top: 1px solid rgba(30, 41, 59, 0.9);
    background: rgba(2, 6, 23, 0.45);
  }
  .ctrl {
    border: 1px solid #334155;
    background: #1e293b;
    color: #e2e8f0;
    border-radius: 10px;
    padding: 7px 9px;
    font-size: 11px;
    font-weight: 600;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 4px;
  }
  .ctrl.active-warn { background: rgba(244, 63, 94, 0.2); border-color: rgba(244, 63, 94, 0.5); color: #fda4af; }
  .ctrl.active-deaf { background: rgba(245, 158, 11, 0.2); border-color: rgba(245, 158, 11, 0.5); color: #fcd34d; }
  .ctrl.leave { background: #e11d48; border-color: #e11d48; color: #fff; }

  .fab {
    pointer-events: auto;
    width: 52px;
    height: 52px;
    border-radius: 999px;
    border: 1px solid rgba(56, 189, 248, 0.4);
    background: linear-gradient(135deg, #0ea5e9, #4f46e5);
    color: #fff;
    box-shadow: 0 10px 28px rgba(14, 165, 233, 0.35);
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    position: relative;
    transition: transform 0.15s ease, box-shadow 0.2s ease;
  }
  .fab:hover { transform: scale(1.05); }
  .fab:active { transform: scale(0.96); }
  .fab.speaking { box-shadow: 0 0 0 5px rgba(52, 211, 153, 0.4), 0 10px 28px rgba(16, 185, 129, 0.45); border-color: #34d399; }
  .fab.ringing { animation: pulse 1s infinite; border-color: #34d399; }

  .badge {
    position: absolute;
    top: -3px;
    right: -3px;
    min-width: 18px;
    height: 18px;
    border-radius: 999px;
    background: #10b981;
    color: #052e16;
    font-size: 10px;
    font-weight: 800;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    padding: 0 4px;
    border: 2px solid #090d16;
  }
  .badge.muted { background: #e11d48; color: #fff; }

  @keyframes pulse {
    0% { box-shadow: 0 0 0 0 rgba(16, 185, 129, 0.65); }
    70% { box-shadow: 0 0 0 12px rgba(16, 185, 129, 0); }
    100% { box-shadow: 0 0 0 0 rgba(16, 185, 129, 0); }
  }
`;

const ICON_MIC = `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" x2="12" y1="19" y2="22"/></svg>`;
const ICON_CLOSE = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>`;

let activeInstance: EmbedInstance | null = null;

export function init(options: EmbedOptions = {}): EmbedInstance {
  if (activeInstance) {
    activeInstance.destroy();
  }

  const host = document.createElement('voicecall-widget');
  const pos: EmbedPosition = options.position ?? 'bottom-right';
  host.setAttribute('data-pos', pos);
  const shadow = host.attachShadow({ mode: 'open' });

  const userId = options.userId || getSavedId();
  const gameId = options.gameId || 'embedded-game';
  const displayName = options.displayName || `Player-${userId.slice(0, 3)}`;
  const serverUrl = options.serverUrl || window.location.origin;

  const client = new VoiceClient({
    serverUrl,
    userId,
    displayName,
    gameId,
  });

  // Widget state
  let isOpen = Boolean(options.defaultOpen);
  let activeTab: 'call' | 'squad' = options.room ? 'squad' : 'call';
  let connected = false;
  let selfUser: PeerInfo | null = null;
  let sessionMode: SessionMode = 'idle';
  let activeRoomId: string | null = null;
  let remotePeer: PeerInfo | null = null;
  let participants: ParticipantState[] = [];
  let incomingCall: IncomingCallHandle | null = null;
  let muted = false;
  let deafened = false;
  let isDraggingSlider = false;
  let lastParticipantsKey = '';
  let localSpeaking = false;
  let errorMsg: string | null = null;
  let callInput = '';
  let roomInput = options.room ?? '';
  let copied = false;

  const styleEl = document.createElement('style');
  styleEl.textContent = STYLES;

  const wrap = document.createElement('div');
  wrap.className = 'wrap';

  const panel = document.createElement('div');
  panel.className = 'panel';

  const fab = document.createElement('button');
  fab.className = 'fab';
  fab.setAttribute('aria-label', 'Toggle VoiceCall');
  fab.innerHTML = ICON_MIC;

  wrap.appendChild(panel);
  wrap.appendChild(fab);
  shadow.appendChild(styleEl);
  shadow.appendChild(wrap);
  document.body.appendChild(host);

  const render = () => {
    panel.classList.toggle('open', isOpen);
    fab.classList.toggle('speaking', sessionMode !== 'idle' && localSpeaking && !muted);
    fab.classList.toggle('ringing', Boolean(incomingCall));

    // Update FAB badge
    const existingBadge = fab.querySelector('.badge');
    if (existingBadge) existingBadge.remove();
    if (sessionMode !== 'idle') {
      const badge = document.createElement('span');
      badge.className = `badge${muted ? ' muted' : ''}`;
      badge.textContent = muted ? 'M' : String(participants.length + 1);
      fab.appendChild(badge);
    }

    const activeEl = shadow.activeElement as HTMLInputElement | null;
    const focusedId = activeEl?.id;
    const selStart = activeEl?.selectionStart ?? null;

    panel.innerHTML = `
      <div class="header">
        <div class="brand">
          <span class="dot ${connected ? 'online' : ''}"></span>
          <span class="title">VoiceCall</span>
          <span class="game-tag" title="${escapeHtml(gameId)}">${escapeHtml(gameId)}</span>
        </div>
        <button class="icon-btn" id="vc-close" aria-label="Minimize">${ICON_CLOSE}</button>
      </div>
      <div class="body">
        ${selfUser ? `
          <div class="id-row">
            <div>
              <div class="id-label">Your ID</div>
              <div class="id-val">${escapeHtml(selfUser.userId)}</div>
            </div>
            <button class="btn btn-copy" id="vc-copy">${copied ? 'Copied!' : 'Copy'}</button>
          </div>
        ` : `<div style="font-size:12px;color:#94a3b8;">Connecting to voice server…</div>`}

        ${errorMsg ? `<div class="error">${escapeHtml(errorMsg)}</div>` : ''}

        ${incomingCall ? `
          <div class="incoming">
            <div>
              <div class="incoming-title">Incoming Call</div>
              <div class="incoming-name">${escapeHtml(incomingCall.from.displayName)} (${escapeHtml(incomingCall.from.userId)})</div>
            </div>
            <div class="row">
              <button class="btn btn-danger" id="vc-decline">Decline</button>
              <button class="btn btn-accept" id="vc-accept">Accept</button>
            </div>
          </div>
        ` : ''}

        ${sessionMode === 'idle' ? `
          <div class="tabs">
            <button class="tab ${activeTab === 'call' ? 'active' : ''}" id="vc-tab-call">Call ID</button>
            <button class="tab ${activeTab === 'squad' ? 'active' : ''}" id="vc-tab-squad">Squad</button>
          </div>
          ${activeTab === 'call' ? `
            <form id="vc-call-form" style="display:flex;flex-direction:column;gap:7px;">
              <input class="input" id="vc-call-input" value="${escapeHtml(callInput)}" placeholder="Friend ID (e.g. A7K9-M2P4)" autocomplete="off" />
              <button class="btn btn-primary" type="submit" ${!connected ? 'disabled' : ''}>Call User</button>
            </form>
          ` : `
            <div style="display:flex;flex-direction:column;gap:7px;">
              <button class="btn btn-primary" id="vc-create-room" ${!connected ? 'disabled' : ''}>+ Create Squad Room</button>
              <form id="vc-room-form" class="row">
                <input class="input" id="vc-room-input" value="${escapeHtml(roomInput)}" placeholder="SQUAD-XXXX" autocomplete="off" style="flex:1;" />
                <button class="btn btn-secondary" type="submit" style="width:auto;" ${!connected ? 'disabled' : ''}>Join</button>
              </form>
            </div>
          `}
        ` : sessionMode === 'calling' ? `
          <div class="session-box" style="text-align:center;">
            <div style="font-size:13px;font-weight:700;color:#67e8f9;">Calling ${escapeHtml(normalizeId(callInput))}…</div>
            <div style="font-size:11px;color:#94a3b8;">Waiting for answer</div>
          </div>
        ` : `
          <div class="session-box">
            <div class="session-head">
              <span class="session-code">${escapeHtml(sessionMode === 'call' && remotePeer ? `Call: ${remotePeer.displayName}` : activeRoomId || '')}</span>
              ${activeRoomId && sessionMode === 'room' ? `<button class="btn btn-copy" id="vc-copy-room">Copy Code</button>` : ''}
            </div>
            <div class="peers">
              <div class="peer ${localSpeaking && !muted ? 'speaking' : ''}">
                <div class="peer-top">
                  <span class="peer-name">
                    <span class="speak-dot ${localSpeaking && !muted ? 'on' : ''}"></span>
                    ${escapeHtml(selfUser?.displayName || 'You')} (You)
                  </span>
                  ${muted ? `<span class="peer-muted">Muted</span>` : ''}
                </div>
              </div>
              ${participants.map((p) => `
                <div class="peer ${p.isSpeaking && !p.muted ? 'speaking' : ''}">
                  <div class="peer-top">
                    <span class="peer-name">
                      <span class="speak-dot ${p.isSpeaking && !p.muted ? 'on' : ''}"></span>
                      ${escapeHtml(p.displayName)}
                    </span>
                    ${p.muted ? `<span class="peer-muted">Muted</span>` : `<span class="peer-vol-pct" style="font-size:10px;color:#64748b;">${Math.round(p.volume * 100)}%</span>`}
                  </div>
                  <input class="slider" type="range" min="0" max="1" step="0.05" value="${p.volume}" data-peer-vol="${escapeHtml(p.userId)}" />
                </div>
              `).join('')}
            </div>
          </div>
        `}
      </div>
      ${sessionMode !== 'idle' ? `
        <div class="controls">
          <button class="ctrl ${muted ? 'active-warn' : ''}" id="vc-mute">${muted ? 'Unmute' : 'Mute'}</button>
          <button class="ctrl ${deafened ? 'active-deaf' : ''}" id="vc-deaf">${deafened ? 'Undeafen' : 'Deafen'}</button>
          <button class="ctrl leave" id="vc-leave">End</button>
        </div>
      ` : ''}
    `;

    // Wire events
    shadow.getElementById('vc-close')?.addEventListener('click', () => {
      isOpen = false;
      render();
    });

    shadow.getElementById('vc-copy')?.addEventListener('click', async () => {
      if (!selfUser) return;
      await navigator.clipboard.writeText(selfUser.userId);
      copied = true;
      render();
      setTimeout(() => {
        copied = false;
        render();
      }, 1500);
    });

    shadow.getElementById('vc-copy-room')?.addEventListener('click', async () => {
      if (!activeRoomId) return;
      await navigator.clipboard.writeText(activeRoomId);
    });

    shadow.getElementById('vc-tab-call')?.addEventListener('click', () => {
      activeTab = 'call';
      render();
    });
    shadow.getElementById('vc-tab-squad')?.addEventListener('click', () => {
      activeTab = 'squad';
      render();
    });

    const callInputEl = shadow.getElementById('vc-call-input') as HTMLInputElement | null;
    callInputEl?.addEventListener('input', (e) => {
      callInput = (e.target as HTMLInputElement).value.toUpperCase();
    });

    shadow.getElementById('vc-call-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!callInput.trim()) return;
      errorMsg = null;
      try {
        await client.unlockAudio();
        await client.callUser(callInput);
      } catch (err) {
        errorMsg = err instanceof Error ? err.message : 'Call failed.';
        render();
      }
    });

    const roomInputEl = shadow.getElementById('vc-room-input') as HTMLInputElement | null;
    roomInputEl?.addEventListener('input', (e) => {
      roomInput = (e.target as HTMLInputElement).value.toUpperCase();
    });

    shadow.getElementById('vc-create-room')?.addEventListener('click', async () => {
      errorMsg = null;
      const code = generateRoomCode();
      roomInput = code;
      try {
        await client.unlockAudio();
        await client.joinRoom(code);
      } catch (err) {
        errorMsg = err instanceof Error ? err.message : 'Could not create room.';
        render();
      }
    });

    shadow.getElementById('vc-room-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!roomInput.trim()) return;
      errorMsg = null;
      try {
        await client.unlockAudio();
        await client.joinRoom(roomInput);
      } catch (err) {
        errorMsg = err instanceof Error ? err.message : 'Could not join room.';
        render();
      }
    });

    shadow.getElementById('vc-accept')?.addEventListener('click', async () => {
      if (!incomingCall) return;
      const handle = incomingCall;
      incomingCall = null;
      await client.unlockAudio();
      await handle.accept();
      render();
    });

    shadow.getElementById('vc-decline')?.addEventListener('click', () => {
      incomingCall?.decline();
      incomingCall = null;
      render();
    });

    shadow.getElementById('vc-mute')?.addEventListener('click', () => {
      muted = !muted;
      client.setMuted(muted);
      render();
    });

    shadow.getElementById('vc-deaf')?.addEventListener('click', () => {
      deafened = !deafened;
      client.setDeafened(deafened);
      render();
    });

    shadow.getElementById('vc-leave')?.addEventListener('click', () => {
      client.leave();
    });

    shadow.querySelectorAll<HTMLInputElement>('[data-peer-vol]').forEach((slider) => {
      slider.addEventListener('pointerdown', () => {
        isDraggingSlider = true;
      });
      slider.addEventListener('pointerup', () => {
        isDraggingSlider = false;
      });
      slider.addEventListener('pointercancel', () => {
        isDraggingSlider = false;
      });
      slider.addEventListener('input', (e) => {
        const target = e.target as HTMLInputElement;
        const peerId = target.getAttribute('data-peer-vol');
        const val = Number(target.value);
        if (peerId) client.setPeerVolume(peerId, val);
        const label = target.parentElement?.querySelector('.peer-vol-pct');
        if (label) label.textContent = `${Math.round(val * 100)}%`;
      });
    });

    // Restore focus while typing
    if (focusedId) {
      const next = shadow.getElementById(focusedId) as HTMLInputElement | null;
      if (next) {
        next.focus();
        if (selStart !== null) {
          try {
            next.setSelectionRange(selStart, selStart);
          } catch {
            // Ignore
          }
        }
      }
    }
  };

  fab.addEventListener('click', async () => {
    isOpen = !isOpen;
    await client.unlockAudio().catch(() => {});
    render();
  });

  // Subscribe to SDK events
  client.on('connected', ({ user }) => {
    connected = true;
    selfUser = user;
    errorMsg = null;
    render();
  });

  client.on('disconnected', () => {
    connected = false;
    render();
  });

  client.on('sessionChanged', ({ mode, roomId, remotePeer: peer }) => {
    sessionMode = mode;
    activeRoomId = roomId;
    remotePeer = peer ?? null;
    render();
  });

  client.on('participantsChanged', (list) => {
    participants = list;
    const nextKey = list
      .map((p) => `${p.userId}:${p.displayName}:${p.muted}:${p.deafened}:${p.isSpeaking}:${p.connectionState}`)
      .join('|');
    if (nextKey !== lastParticipantsKey && !isDraggingSlider) {
      lastParticipantsKey = nextKey;
      render();
    }
  });

  client.on('localSpeaking', ({ isSpeaking }) => {
    if (localSpeaking !== isSpeaking) {
      localSpeaking = isSpeaking;
      render();
    }
  });

  client.on('incomingCall', (call) => {
    incomingCall = call;
    isOpen = true;
    render();
  });

  client.on('callEnded', ({ reason }) => {
    incomingCall = null;
    if (reason === 'declined') errorMsg = 'Call was declined.';
    if (reason === 'offline') errorMsg = 'User went offline.';
    render();
  });

  client.on('error', ({ message }) => {
    errorMsg = message;
    render();
  });

  render();

  client.connect().catch((err) => {
    errorMsg = err instanceof Error ? err.message : 'Unable to connect.';
    render();
  });

  const instance: EmbedInstance = {
    client,
    open: () => {
      isOpen = true;
      render();
    },
    close: () => {
      isOpen = false;
      render();
    },
    toggle: () => {
      isOpen = !isOpen;
      render();
    },
    destroy: () => {
      client.disconnect();
      host.remove();
      if (activeInstance === instance) activeInstance = null;
    },
  };

  activeInstance = instance;
  (window as unknown as { __voiceCallEmbed?: EmbedInstance }).__voiceCallEmbed = instance;
  return instance;
}

// Auto-initialize when loaded via <script src=".../voicecall-embed.js" data-server="..." data-game-id="...">
function autoInitFromScriptTag() {
  const script = document.currentScript as HTMLScriptElement | null;
  if (!script) return;

  const hasAttr =
    script.hasAttribute('data-server') ||
    script.hasAttribute('data-game-id') ||
    script.hasAttribute('data-auto-init');
  if (!hasAttr) return;

  const mount = () => {
    init({
      serverUrl: script.getAttribute('data-server') || window.location.origin,
      gameId: script.getAttribute('data-game-id') || 'embedded-game',
      userId: script.getAttribute('data-user-id') || undefined,
      displayName: script.getAttribute('data-name') || undefined,
      room: script.getAttribute('data-room') || undefined,
      position: (script.getAttribute('data-position') as EmbedPosition) || 'bottom-right',
      defaultOpen: script.getAttribute('data-open') === 'true',
    });
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mount, { once: true });
  } else {
    mount();
  }
}

autoInitFromScriptTag();

export { VoiceClient } from './VoiceClient.js';
