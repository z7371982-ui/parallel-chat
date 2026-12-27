/* Parallel Tavern 0.7.13 — Tavern Helper global script.
 * No external dependencies, new API keys, custom generation or chat-file writes.
 * Each mounted same-origin document keeps its own native SillyTavern pipeline.
 */
(function parallelTavernBootstrap() {
    'use strict';
    const KEY = '__PARALLEL_TAVERN_V2__';
    // 副窗口（含被重载后丢失引导脚本的副窗口）内不得再作为宿主启动。
    const ptChildPage = w => {
        try { return !!w.__PT_CHILD_ID__ || (w !== w.top && (!!w.frameElement?.classList?.contains('pt-frame') || !!w.parent.__PARALLEL_TAVERN_V2__)); }
        catch { return false; }
    };
    try { if (window.__PT_CHILD_ID__ || window.parent.__PT_CHILD_ID__ || window.frameElement?.classList?.contains('pt-frame') || window.parent.frameElement?.classList?.contains('pt-frame')) return; } catch {}
    const startupTiming = { scriptStartedAt: Date.now(), hostPageAgeAtStartMs: null, hostFoundMs: null, launcherReadyMs: null };
    let pendingEntry;
    const owner = `helper-${Date.now()}-${Math.random()}`;
    let host;
    let retry;
    let stopped = false;
    function resolveHost() {
        let candidate = window;
        while (true) {
            if (candidate.__PT_CHILD_ID__) { stopped = true; return null; }
            if (candidate.document.getElementById('send_textarea')) {
                if (ptChildPage(candidate)) { stopped = true; return null; }
                startupTiming.hostFoundMs ??= Date.now() - startupTiming.scriptStartedAt;
                startupTiming.hostPageAgeAtStartMs ??= Math.round(startupTiming.scriptStartedAt - candidate.performance.timeOrigin);
                if (!candidate.SillyTavern?.getContext) {
                    if (!pendingEntry && candidate.document.body && !candidate.document.getElementById('pt-launcher')) {
                        pendingEntry = candidate.document.createElement('button');
                        pendingEntry.textContent = '并行 · 正在连接…';
                        pendingEntry.style.cssText = 'position:fixed!important;right:18px!important;bottom:24px!important;z-index:2147483647!important;padding:12px 18px!important;border:1px solid #e4dcd7!important;border-radius:28px!important;background:#faf7f3!important;color:#66585d!important;font:14px sans-serif!important';
                        pendingEntry.onclick = () => start(true);
                        candidate.document.body.append(pendingEntry);
                    }
                    return null;
                }
                return candidate;
            }
            if (candidate.parent === candidate) return null;
            candidate = candidate.parent;
        }
    }
    function report(error) {
        console.error('[Parallel Tavern startup]', error);
        let target = host;
        try { target ||= window.parent; } catch { target = window; }
        const message = `并行对话 v0.7.13 启动失败：${String(error?.message || error).slice(0, 350)}`;
        try {
            const d = target.document;
            d.getElementById('pt-startup-error')?.remove();
            const box = d.createElement('div'); box.id = 'pt-startup-error';
            box.style.cssText = 'display:block!important;position:fixed!important;top:15%!important;left:5%!important;width:90%!important;z-index:2147483647!important;background:#321f28!important;color:white!important;padding:20px!important;border:2px solid #e99!important;white-space:pre-wrap!important;font:16px/1.5 sans-serif!important';
            box.textContent = message + '\n请把这段错误文字发给我。点击此提示可关闭。';
            box.onclick = () => box.remove(); d.body.append(box);
        } catch { try { target.alert(message); } catch {} }
    }
    function start(show = false) {
        if (stopped) return;
        try {
            host = resolveHost();
            if (!host) {
                if (show) report('没有找到主聊天页面。请先打开一个角色，再点脚本按钮。');
                return false;
            }
            // Opening UI never aborts or waits for the native main generation.
            // v0.1.0–2 used a shared version/owner guard that incorrectly blocked it.
            const legacy = host.__PARALLEL_TAVERN_V1__;
            if (legacy && !host[KEY]) {
                const oldState = legacy.diagnostics?.();
                if (oldState?.sessions?.length > 1) {
                    legacy.show?.();
                    return true; // Keep existing child contexts alive, never destroy streams.
                }
                legacy.requestDispose?.();
                for (const id of ['pt-launcher','pt-shell','pt-panel','pt-picker','pt-toast','pt-startup-error']) {
                    host.document.getElementById(id)?.remove();
                }
            }
            const existing = host[KEY];
            if (existing && existing.owner !== owner) {
                const state = existing.diagnostics();
                if (state.sessions.length === 1) existing.dispose();
                else { existing.show(); return true; }
            }
            if (!host[KEY]) install(host);
            pendingEntry?.remove(); pendingEntry = null;
            startupTiming.launcherReadyMs ??= Date.now() - startupTiming.scriptStartedAt;
            host[KEY].claim?.(owner);
            if (show) host[KEY].show();
            host.document.getElementById('pt-startup-error')?.remove();
            return true;
        } catch (error) { report(error); return false; }
    }
    // Register the button before any initialization or existing-instance checks.
    // Helper reruns must re-bind their own button even when a controller exists.
    try {
        if (typeof window.getButtonEvent === 'function' && typeof window.eventOn === 'function') {
            window.eventOn(window.getButtonEvent('并行对话'), () => start(true));
        }
    } catch (error) { report(error); }
    let attempts = 0;
    if (!start()) {
        retry = window.setInterval(() => {
            if (stopped || start() || ++attempts >= 120) {
                window.clearInterval(retry);
                if (!host && !stopped && attempts >= 120) report('等待主聊天页面超时。请打开角色后点击“并行对话”。');
            }
        }, 500);
    }
    window.addEventListener('pagehide', () => {
        stopped = true; window.clearInterval(retry); pendingEntry?.remove();
        if (host?.[KEY]?.owner === owner) host[KEY].requestDispose();
    }, { once: true });

    function install(host) {
    const doc = host.document;
    let launcherVisible = host.__PT_EXTENSION_CONFIG__?.showLauncher !== false;
    const VERSION = '0.7.13';
    const iosBrowser = /iPhone|iPad|iPod/.test(host.navigator.userAgent) || (host.navigator.platform === 'MacIntel' && host.navigator.maxTouchPoints > 1);
    let previousPageStage = null;
    let currentPageStage = null;
    try { previousPageStage = JSON.parse(host.sessionStorage.getItem('parallel-tavern.last-stage') || 'null'); } catch {}
    function recordPageStage(stage) {
        currentPageStage = { version: VERSION, stage, time: Date.now(), sessions: sessions.size };
        try { host.sessionStorage.setItem('parallel-tavern.last-stage', JSON.stringify(currentPageStage)); } catch {}
    }
    const MAX_SESSIONS = 3;
    const sessions = new Map();
    recordPageStage('启动扩展');
    const recentChatTimes = new Map();
    const teardown = [];
    const soundKey = 'parallel-tavern.completion-sound';
    let nightMode = false;
    try { nightMode = host.localStorage.getItem('parallel-tavern.night-mode') === 'on'; } catch {}
    let soundEnabled = true;
    try { soundEnabled = host.localStorage.getItem(soundKey) !== 'off'; } catch {}
    let audioContext = null;
    const sounding = new Set();
    function unlockSound() {
        if (!soundEnabled || disposed) return;
        try {
            const Audio = host.AudioContext || host.webkitAudioContext;
            if (!Audio) return;
            audioContext ||= new Audio();
            if (audioContext.state === 'suspended') void audioContext.resume().catch(() => {});
        } catch { /* Audio restrictions must not interrupt chat. */ }
    }
    function completionSound() {
        // Never queue a delayed chime: a later user gesture must not replay old completions.
        if (!soundEnabled || disposed || audioContext?.state !== 'running') return;
        try {
            const start = audioContext.currentTime;
            const gain = audioContext.createGain(); gain.connect(audioContext.destination);
            gain.gain.setValueAtTime(0, start);
            gain.gain.linearRampToValueAtTime(0.10, start + 0.02);
            gain.gain.exponentialRampToValueAtTime(0.001, start + 0.6);
            const tone = audioContext.createOscillator(); tone.type = 'sine';
            tone.frequency.setValueAtTime(660, start); tone.frequency.setValueAtTime(880, start + 0.16);
            tone.connect(gain); sounding.add(tone);
            tone.onended = () => { sounding.delete(tone); tone.disconnect(); gain.disconnect(); };
            tone.start(start); tone.stop(start + 0.65);
        } catch { /* A missing output device does not affect generation. */ }
    }
    function bindAudioGesture(w) {
        w.addEventListener('pointerdown', unlockSound, true);
        w.addEventListener('keydown', unlockSound, true);
        return () => { w.removeEventListener('pointerdown', unlockSound, true); w.removeEventListener('keydown', unlockSound, true); };
    }
    teardown.push(bindAudioGesture(host), () => {
        for (const tone of sounding) { try { tone.stop(); } catch {} }
        if (audioContext) void audioContext.close().catch(() => {});
    });
    const bookIsolation = host.__PT_SETTINGS_BRIDGE__?.plan?.isolated === true;
    let enabled = bookIsolation && host.__PT_EXTENSION_CONFIG__?.parallelEnabled === true && !host.SillyTavern.getContext().groupId;
    let requestedSession = null;
    let activeId = 'main';
    let disposed = false;
    let panelOpen = false;
    let pickerOpen = false;
    let menuOpen = false;
    let controlsId = null;
    let launcherSignature = '';
    let dockSide = '', dockRatio = 0.5;
    try {
        const dock = JSON.parse(host.localStorage.getItem('parallel-tavern.launcher-dock') || 'null');
        if (['left', 'right'].includes(dock?.side)) dockSide = dock.side;
        if (Number.isFinite(dock?.ratio)) dockRatio = Math.max(0, Math.min(1, dock.ratio));
    } catch {}
    let appHTML = null;
    let renderPending = false;
    let pointerActive = false;
    let lastAction = null;
    let toastTimer;
    let appReady = false;
    let disposeRequested = false;
    const ctx = w => w.SillyTavern.getContext();
    const element = (tag, className, text) => {
        const e = doc.createElement(tag);
        if (className) e.className = className;
        if (text !== undefined) e.textContent = text;
        return e;
    };
    const button = (text, fn, label = text) => {
        const b = element('button', 'pt-button', text);
        b.type = 'button'; b.title = label; b.setAttribute('aria-label', label);
        b.addEventListener('click', fn);
        return b;
    };
    const shortError = error => String(error?.message || error || '未知错误').slice(0, 240);
    function iconButton(label, name, action) {
        const b = button('', action, label); b.classList.add('pt-icon-button');
        const paths = { plus: 'M12 5v14M5 12h14', minus: 'M5 12h14', more: 'M5 12h.01M12 12h.01M19 12h.01', arrow: 'M5 12h14M13 6l6 6-6 6' };
        const svg = doc.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('class', 'pt-icon'); svg.setAttribute('aria-hidden', 'true');
        const path = doc.createElementNS('http://www.w3.org/2000/svg', 'path'); path.setAttribute('d', paths[name] || paths.more);
        svg.append(path); b.append(svg); return b;
    }
    function portrait(session) {
        const face = element('span', 'pt-portrait', [...(session.title || '聊')][0]);
        face.setAttribute('aria-hidden', 'true');
        try {
            const url = session.avatar && ctx(host).getThumbnailUrl?.('avatar', session.avatar);
            if (url) {
                const img = doc.createElement('img'); img.alt = ''; img.src = url;
                img.addEventListener('error', () => img.remove(), { once: true }); face.append(img);
            }
        } catch { /* Initials remain available before host thumbnails are ready. */ }
        return face;
    }
    const main = { id: 'main', win: host, ready: true, busy: false, status: '待命', title: '主页面', avatar: null, cleanups: [] };
    sessions.set('main', main);

    const style = element('style');
    style.textContent = `
#pt-shell{position:fixed;inset:0;z-index:2147482999;pointer-events:none}
#pt-shell .pt-frame{position:absolute;inset:0;width:100%;height:100%;border:0;background:#171b22;pointer-events:auto}
#pt-shell .pt-frame.pt-hidden{visibility:hidden;pointer-events:none}
#pt-panel,#pt-picker,#pt-launcher,#pt-toast{box-sizing:border-box;font:13px/1.5 system-ui,-apple-system,"Microsoft YaHei",sans-serif;color:#35312f;text-shadow:none;letter-spacing:normal}
#pt-panel *,#pt-launcher *{box-sizing:border-box;text-shadow:none}
#pt-panel{position:fixed;z-index:2147483002;inset:auto 18px calc(158px + env(safe-area-inset-bottom,0px)) auto;width:min(364px,calc(100vw - 24px));max-height:70vh;max-height:70dvh;overflow:auto;overscroll-behavior:contain;margin:0;padding:0;background:#fcfbf9;border:1px solid #fff;border-radius:26px;box-shadow:0 20px 70px #29232926,0 2px 8px #2923290a;scrollbar-width:thin;scrollbar-color:#d6cfcc transparent}
#pt-panel[hidden],#pt-picker[hidden],#pt-toast[hidden]{display:none!important}
#pt-panel .pt-row{display:flex;align-items:center;gap:8px;padding:22px 20px 15px;margin:0}
#pt-panel .pt-heading{display:block;flex:1;min-width:0;cursor:move;touch-action:none;user-select:none;font:italic 30px/1.1 Georgia,"Times New Roman",serif;letter-spacing:-1px;color:#322f31}
#pt-panel .pt-subheading{display:block;font:10px/1.5 system-ui,sans-serif;letter-spacing:2px;color:#8c8587;margin-top:7px}
#pt-panel .pt-button{font:12px/1.4 system-ui,-apple-system,"Microsoft YaHei",sans-serif;box-shadow:none;text-shadow:none;min-height:40px;min-width:40px;padding:9px 13px;margin:0;border:0;border-radius:12px;background:#f0ece9;color:#615856;cursor:pointer;touch-action:manipulation;transition:background .15s}
#pt-panel .pt-button:hover{background:#e9e2df;color:#332b2a}
#pt-panel .pt-button:disabled{opacity:.4;cursor:default}
#pt-panel .pt-button:focus-visible,#pt-panel summary:focus-visible,#pt-launcher:focus-visible{outline:2px solid #ad7777;outline-offset:2px}
#pt-panel .pt-icon-button{display:grid;place-items:center;flex-shrink:0;width:40px;height:40px;padding:0;background:transparent;border-radius:50%}
.pt-icon{display:block;width:19px;height:19px;fill:none;stroke:currentColor;stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round;pointer-events:none}
#pt-panel .pt-add{background:#353034;color:#fff}
#pt-panel .pt-add:hover{background:#554b52;color:#fff}
#pt-panel .pt-overview{display:flex;gap:14px;margin:0 20px 17px;font-size:11px;color:#8a8181;align-items:center}
#pt-panel .pt-overview span{display:flex;align-items:center;gap:5px}
#pt-panel .pt-overview .pt-live-count::before{content:'';width:5px;height:5px;border-radius:50%;background:#aa879c}
#pt-panel .pt-overview .pt-ready-count{color:#b16f68}
#pt-panel .pt-section-label{display:flex;justify-content:space-between;border-top:1px solid #eee9e7;padding:14px 20px 5px;font-size:10px;letter-spacing:1.5px;color:#9b9294}
#pt-panel .pt-session-list{padding:0 8px 10px}
#pt-panel .pt-card{position:relative;margin:0;border:0;padding:0;border-radius:15px;background:transparent}
#pt-panel .pt-card+.pt-card{margin-top:3px}
#pt-panel .pt-card.pt-active{background:#f1ecea}
#pt-panel .pt-session-row{display:flex;align-items:center;min-width:0}
#pt-panel .pt-session-open{display:flex;align-items:center;text-align:left;gap:12px;flex:1;min-width:0;padding:15px 5px 15px 12px;background:transparent;border-radius:15px;min-height:96px;white-space:normal}
#pt-panel .pt-session-open:hover{background:#eae3e550}
.pt-portrait{position:relative;display:grid;place-items:center;flex-shrink:0;width:49px;height:49px;border-radius:50%;background:#e8e0de;color:#88726e;font:20px Georgia,serif;isolation:isolate}
.pt-portrait img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;border-radius:inherit;border:0;margin:0}
#pt-panel .pt-card:nth-child(even) .pt-portrait{background:#e7e2ec;color:#8a779c}
#pt-panel .pt-card[data-busy="true"] .pt-portrait::after{content:'';position:absolute;inset:-4px;border:1.5px dashed #b39eaf;border-radius:50%;animation:pt-orbit 12s linear infinite;pointer-events:none}
#pt-panel .pt-card[data-unread="true"] .pt-portrait::after{content:'';position:absolute;inset:-4px;border:2px solid #c99084;border-radius:50%;pointer-events:none}
#pt-panel .pt-session-copy{display:block;min-width:0;flex:1}
#pt-panel .pt-title{display:flex;gap:6px;align-items:center;margin:0;font-size:13px;font-weight:600;line-height:1.5;color:#393235}
#pt-panel .pt-name{overflow:hidden;white-space:nowrap;text-overflow:ellipsis;min-width:0}
#pt-panel .pt-current{font-size:9px;font-weight:400;color:#9e9093;white-space:nowrap}
#pt-panel .pt-completed{font-size:9px;font-weight:500;white-space:nowrap;color:#ae6c61}
#pt-panel .pt-preview{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:#a09394;font-size:11px;line-height:1.7;margin:3px 0}
#pt-panel .pt-status{display:block;font-size:10px;font-weight:400;line-height:1.5;color:#9b8e92}
#pt-panel .pt-card[data-busy="true"] .pt-status{color:#9c7d99}
#pt-panel .pt-card[data-unread="true"] .pt-status{color:#b5756b}
#pt-panel .pt-session-row>.pt-icon-button{margin-right:5px;color:#aca0a4}
#pt-panel .pt-actions{display:flex;gap:6px;flex-wrap:wrap;padding:0 12px 12px 73px}
#pt-panel .pt-actions .pt-button{font-size:11px;min-height:36px;padding:7px 10px}
#pt-panel .pt-error{font-size:11px;color:#a45758;padding:0 12px 10px;margin:0;overflow-wrap:anywhere}
#pt-panel .pt-footer{position:sticky;bottom:0;z-index:2;background:#fcfbf9;display:flex;align-items:center;justify-content:space-between;padding:10px 16px 12px;border-top:1px solid #eee9e7;color:#a19598;font-size:10px}
#pt-panel .pt-footer .pt-button{background:transparent;color:#8c7c83;font-size:11px;padding:8px;min-height:36px}
#pt-panel .pt-menu{margin:0 15px 12px;padding:12px;background:#f2edeb;border-radius:14px;display:flex;gap:6px;flex-wrap:wrap}
#pt-panel .pt-menu .pt-button{background:#fffcfa;font-size:11px;flex:1}
#pt-panel .pt-menu .pt-exit{flex-basis:100%;background:transparent;color:#aa7370}
#pt-panel .pt-muted{font-size:11px;line-height:1.7;color:#93868c;margin:8px 0}
#pt-panel .pt-welcome{padding:0 22px 24px}
#pt-panel .pt-welcome .pt-button{margin-top:10px;background:#3b343a;color:white;width:100%}
#pt-panel #pt-picker{position:static;margin:0;padding:0;background:transparent;width:100%;border:0}
#pt-panel #pt-picker .pt-heading{font:600 18px/1.4 system-ui,sans-serif;letter-spacing:0}
#pt-search{display:block;width:calc(100% - 40px);margin:0 20px 12px;padding:12px 14px;border:1px solid #e8e0df;border-radius:13px;background:#f5f0ee;color:#54454d;font:13px/1.5 system-ui;box-sizing:border-box}
#pt-search::placeholder{color:#a6979d}
#pt-panel .pt-search-bar{display:flex;gap:8px;margin:0 20px 12px}
#pt-panel .pt-search-bar #pt-search{flex:1;width:auto;min-width:0;margin:0}
#pt-sort{flex-shrink:0;width:auto;max-width:40%;padding:12px 10px;border:1px solid #e8e0df;border-radius:13px;background:#f5f0ee;color:#54454d;font:13px/1.5 system-ui;box-sizing:border-box}
#pt-character-list{padding:0 12px 16px}
#pt-character-list .pt-button{display:block;width:100%;background:transparent;text-align:left;margin:3px 0;overflow-wrap:anywhere}
#pt-picker>.pt-muted,#pt-picker>textarea,#pt-picker>.pt-button{margin:10px 20px;max-width:calc(100% - 40px)}
#pt-launcher{position:fixed;z-index:2147483001;inset:auto 18px calc(88px + env(safe-area-inset-bottom,0px)) auto;margin:0;min-width:64px;min-height:56px;padding:8px 13px 8px 8px;border-radius:28px;border:1px solid #fff;background:#fcf9f5;box-shadow:0 5px 25px #37293224;color:#594b52;cursor:pointer;touch-action:none}
#pt-launcher .pt-dock{display:flex;align-items:center;gap:10px;pointer-events:none}
#pt-launcher .pt-dock-faces{display:flex;padding-left:4px}
#pt-launcher .pt-portrait{width:32px;height:32px;font-size:13px;border:2px solid #fcf9f5;margin-left:-4px}
#pt-launcher .pt-dock-label{display:block;font-size:11px;line-height:1.5;font-weight:600;text-align:left}
#pt-launcher .pt-dock-note{display:block;font-size:9px;color:#a4949b;font-weight:400}
#pt-completion-badge{position:fixed;inset:0 auto auto 0;margin:0;width:0;height:0;min-width:0;min-height:0;padding:0;border:0;background:transparent;overflow:visible;pointer-events:none;z-index:2147483004}
#pt-completion-badge .pt-avatar-badge{position:fixed;box-sizing:border-box;width:16px;height:16px;padding:0;border:1.5px solid #fcf9f5;border-radius:50%;background:#c28880;color:white;font:600 9px/13px system-ui;text-align:center;pointer-events:none;box-shadow:0 1px 3px #37293218}
#pt-completion-badge[data-night="true"] .pt-avatar-badge{border-color:#242126;background:#ba7e94;color:#fff}
#pt-completion-badge[hidden]{display:none!important}
#pt-toast{pointer-events:none;position:fixed;inset:auto auto calc(20px + env(safe-area-inset-bottom,0px)) 50%;transform:translateX(-50%);z-index:2147483003;width:max-content;max-width:calc(100vw - 32px);margin:0;padding:12px 16px;border:1px solid #fff;border-radius:14px;background:#faf4f1;color:#805f6c;box-shadow:0 4px 20px #39283020;font-size:12px;white-space:pre-wrap}
@keyframes pt-orbit{to{transform:rotate(360deg)}}
@media(prefers-reduced-motion:reduce){#pt-panel .pt-card .pt-portrait::after{animation:none}}
@media(max-width:600px){#pt-panel{right:12px;width:min(364px,calc(100vw - 24px));max-height:70dvh}#pt-launcher{right:12px}#pt-panel .pt-session-row>.pt-icon-button{width:44px;height:44px}#pt-panel .pt-actions .pt-button{min-height:42px}}

#pt-panel .pt-chat-name{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:11px;color:#796b75;margin-top:3px}
#pt-panel .pt-character-choice{display:flex;gap:8px;align-items:center;border-bottom:1px solid #eee9e7}
#pt-panel #pt-character-list .pt-character-choice>.pt-button:first-child{display:flex;align-items:center;gap:10px;flex:1;min-width:0}
#pt-panel .pt-character-choice .pt-portrait{width:40px;height:40px;font-size:18px}
#pt-panel .pt-character-copy{min-width:0;flex:1;white-space:normal;overflow-wrap:anywhere}
#pt-panel #pt-character-list .pt-character-choice>.pt-button:last-child{display:inline-flex;align-items:center;justify-content:center;gap:8px;width:auto;min-height:44px;padding:10px 12px;border:1px solid #d7bec9;border-radius:13px;background:#efe3e8;color:#654956;font-size:12px;font-weight:600;white-space:nowrap;flex-shrink:0}
#pt-panel #pt-character-list .pt-character-choice>.pt-button:last-child:hover{background:#e5d2dc;border-color:#b993a5}
#pt-panel #pt-character-list .pt-character-choice>.pt-button:last-child:focus-visible{outline:2px solid #9b6882;outline-offset:2px}
#pt-panel #pt-character-list .pt-character-choice>.pt-button:last-child:active{background:#dbc3ce}
#pt-panel .pt-history-arrow{font-size:16px;line-height:1;font-weight:400}
#pt-panel .pt-character-choice .pt-muted{display:block;margin:3px 0 0}
#pt-history-list{padding:0 20px 18px}
#pt-panel #pt-history-list .pt-button{display:block;text-align:left;width:100%;margin:6px 0;background:#f2edeb;white-space:normal;overflow-wrap:anywhere}
#pt-panel .pt-history-name,#pt-panel #pt-history-list .pt-muted{display:block}
#pt-panel .pt-menu details{width:100%;font-size:12px;padding:8px}
#pt-panel .pt-menu summary{cursor:pointer;min-height:32px}
    `;
    doc.head.append(style);
    const shell = element('div'); shell.id = 'pt-shell'; shell.dataset.ttMobileSurface = 'none';
    const launcher = button('并行', event => {
        recordPageStage('点击悬浮入口');
        if (dockSide) { expandLauncher(); panelOpen = true; pickerOpen = false; render(); return; }
        if (enabled && host.__PT_EXTENSION_CONFIG__?.avatarQuickSwitch === true && event.detail > 0) {
            // Pointer capture for dragging retargets clicks to the launcher.
            // Hit-test visible avatars; reverse order respects overlapping faces.
            const face = [...launcher.querySelectorAll('[data-pt-session]')].reverse().find(node => {
                const r = node.getBoundingClientRect();
                return event.clientX >= r.left && event.clientX <= r.right && event.clientY >= r.top && event.clientY <= r.bottom;
            });
            if (face) { setActive(face.dataset.ptSession); return; }
        }
        panelOpen = !panelOpen; pickerOpen = false; render();
    });
    launcher.id = 'pt-launcher'; launcher.dataset.ttMobileSurface = 'free-window';
    launcher.dataset.dock = dockSide;
    style.textContent += `
#pt-launcher{width:max-content;box-sizing:border-box}
#pt-launcher[data-dock="left"],#pt-launcher[data-dock="right"]{box-sizing:border-box!important;width:18px!important;min-width:18px!important;max-width:18px!important;height:72px!important;min-height:72px!important;padding:0!important;border:1px solid #b19eab!important;background:#c2adbc!important;box-shadow:0 2px 8px #37293230!important}
#pt-launcher[data-dock="left"]{border-radius:0 10px 10px 0!important}
#pt-launcher[data-dock="right"]{border-radius:10px 0 0 10px!important}
#pt-launcher[data-dock="left"] .pt-dock,#pt-launcher[data-dock="right"] .pt-dock{display:none!important}
#pt-launcher[data-dock="left"]::after,#pt-launcher[data-dock="right"]::after{content:'';position:absolute;left:7px;top:24px;width:3px;height:24px;border-radius:2px;background:#fff9}
#pt-launcher[data-dock]:not([data-dock=""])[data-signal="generating"]{background:#f0c44e!important;border-color:#b88722!important}
#pt-launcher[data-dock]:not([data-dock=""])[data-signal="completed"]{background:#64ba83!important;border-color:#398256!important}
    `;
    const completionBadge = element('span'); completionBadge.id = 'pt-completion-badge'; completionBadge.hidden = true; completionBadge.setAttribute('aria-hidden', 'true');
    const panel = element('section'); panel.id = 'pt-panel'; panel.hidden = true;
    panel.setAttribute('aria-label', '并行角色会话'); panel.dataset.ttMobileSurface = 'free-window';
    const picker = element('section'); picker.id = 'pt-picker'; picker.hidden = true;
    picker.setAttribute('aria-label', '选择并行角色'); picker.dataset.ttMobileSurface = 'free-window';
    const toast = element('div'); toast.id = 'pt-toast'; toast.hidden = true; toast.setAttribute('role', 'status');
    style.textContent += "\n#pt-panel[data-night=\"true\"],#pt-launcher[data-night=\"true\"],#pt-toast[data-night=\"true\"]{color-scheme:dark;background:#242126;border-color:#494149;color:#eee7eb;box-shadow:0 12px 40px #0005;scrollbar-color:#655762 transparent}\n#pt-panel[data-night=\"true\"] .pt-heading,#pt-panel[data-night=\"true\"] .pt-title{color:#f2e9ee}\n#pt-panel[data-night=\"true\"] .pt-button{background:#3b333b;color:#ede1e7}\n#pt-panel[data-night=\"true\"] .pt-button:hover{background:#51434f;color:#fff}\n#pt-panel[data-night=\"true\"] .pt-add,#pt-panel[data-night=\"true\"] .pt-welcome .pt-button{background:#d2b5c5;color:#281f26}\n#pt-panel[data-night=\"true\"] .pt-card.pt-active,#pt-panel[data-night=\"true\"] .pt-menu{background:#302a31}\n#pt-panel[data-night=\"true\"] .pt-session-open,#pt-panel[data-night=\"true\"] .pt-icon-button,#pt-panel[data-night=\"true\"] #pt-character-list .pt-button{background:transparent}\n#pt-panel[data-night=\"true\"] .pt-session-open:hover{background:#433743}\n#pt-panel[data-night=\"true\"] .pt-footer{background:#242126;border-color:#494149;color:#c2b2bc}\n#pt-panel[data-night=\"true\"] .pt-section-label,#pt-panel[data-night=\"true\"] .pt-character-choice{border-color:#494149;color:#bfb0bb}\n#pt-panel[data-night=\"true\"] :is(.pt-subheading,.pt-overview,.pt-current,.pt-preview,.pt-status,.pt-muted,.pt-chat-name),#pt-launcher[data-night=\"true\"] .pt-dock-note{color:#c2b0bb}\n#pt-panel[data-night=\"true\"] :is(.pt-completed,.pt-ready-count),#pt-panel[data-night=\"true\"] .pt-card[data-unread=\"true\"] .pt-status{color:#edb1a4}\n#pt-panel[data-night=\"true\"] .pt-card[data-busy=\"true\"] .pt-status{color:#d2acd1}\n#pt-panel[data-night=\"true\"] .pt-error{color:#ffb3b3}\n#pt-panel[data-night=\"true\"] .pt-portrait,#pt-launcher[data-night=\"true\"] .pt-portrait{background:#51424c;color:#efcadc;border-color:#242126}\n#pt-panel[data-night=\"true\"] #pt-search,#pt-panel[data-night=\"true\"] #pt-sort,#pt-panel[data-night=\"true\"] #pt-diagnostic-text{background:#302a31!important;color:#ede1e7!important;border-color:#675561!important;color-scheme:dark}\n#pt-panel[data-night=\"true\"] #pt-search::placeholder{color:#bcaab5}\n#pt-panel[data-night=\"true\"] #pt-history-list .pt-button{background:#38303a;color:#eee4eb}\n#pt-panel[data-night=\"true\"] #pt-character-list .pt-character-choice>.pt-button:last-child{background:#493843;border-color:#806372;color:#f3dce7}\n#pt-panel[data-night=\"true\"] .pt-footer .pt-button{color:#d0bec9}\n\n";
    style.textContent += `
#pt-panel[data-night="true"] .pt-card:nth-child(even) .pt-portrait{background:#484152;color:#ddcdee}
#pt-panel[data-night="true"] .pt-footer .pt-button,#pt-panel[data-night="true"] .pt-footer .pt-button:hover{background:transparent}
#pt-panel[data-night="true"] .pt-footer .pt-button:hover{color:#fff}
#pt-panel[data-night="true"] #pt-character-list .pt-character-choice>.pt-button:last-child:hover{background:#5a4553;border-color:#9a7788;color:#fff}
#pt-panel[data-night="true"] #pt-character-list .pt-character-choice>.pt-button:last-child:active{background:#664e5d}
#pt-panel .pt-card[data-error="true"] .pt-status{color:#a45758}
#pt-panel[data-night="true"] .pt-card[data-error="true"] .pt-status{color:#ffb3b3}
#pt-launcher .pt-portrait[data-unread="true"]{z-index:1;box-shadow:0 0 0 2px #c28880}
#pt-launcher[data-night="true"] .pt-portrait[data-unread="true"]{box-shadow:0 0 0 2px #ba7e94}
#pt-launcher[data-dock="left"]::before,#pt-launcher[data-dock="right"]::before{content:'';position:absolute;top:-8px;bottom:-8px;width:36px;background:transparent}
#pt-launcher[data-dock="left"]::before{left:-1px}
#pt-launcher[data-dock="right"]::before{right:-1px}
#pt-panel .pt-footer .pt-button{min-height:44px}
#pt-panel .pt-menu summary{min-height:44px;padding:10px 0;box-sizing:border-box}
@media (pointer:coarse){#pt-panel #pt-search,#pt-panel #pt-sort{font-size:16px}}
    `;
    doc.body.append(shell, launcher, panel, toast, completionBadge);
    const safeArea = element('div');
    safeArea.dataset.ttMobileSurface = 'none';
    safeArea.style.cssText = 'position:fixed;visibility:hidden;pointer-events:none;width:0;height:0;padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px)';
    doc.body.append(safeArea); teardown.push(() => safeArea.remove());
    function floatingBounds() {
        const v = host.visualViewport, css = host.getComputedStyle(safeArea), root = host.getComputedStyle(doc.documentElement);
        const usable = n => Number.isFinite(n) && n >= 80;
        const vw = usable(v?.width) ? v.width : (host.innerWidth || doc.documentElement.clientWidth || 360);
        const vh = usable(v?.height) ? v.height : (host.innerHeight || doc.documentElement.clientHeight || 640);
        const x = usable(v?.width) && Number.isFinite(v.offsetLeft) ? v.offsetLeft : 0;
        const y = usable(v?.height) && Number.isFinite(v.offsetTop) ? v.offsetTop : 0;
        const inset = (side, padding, limit) => Math.min(limit / 4, Math.max(0, parseFloat(root.getPropertyValue(`--tt-inset-${side}`)) || parseFloat(padding) || 0));
        return { left: x + inset('left', css.paddingLeft, vw) + 12,
            top: y + inset('top', css.paddingTop, vh) + 12,
            right: x + vw - inset('right', css.paddingRight, vw) - 12,
            bottom: y + vh - inset('bottom', css.paddingBottom, vh) - 12 };
    }
    function positionCompletionBadge() {
        if (completionBadge.hidden) return;
        if (dockSide) { for (const badge of completionBadge.children) badge.hidden = true; return; }
        const viewport = host.visualViewport;
        const left = viewport?.offsetLeft || 0, top = viewport?.offsetTop || 0;
        const width = viewport?.width || host.innerWidth, height = viewport?.height || host.innerHeight;
        const faces = [...launcher.querySelectorAll('[data-pt-session]')];
        for (const badge of completionBadge.children) {
            const face = faces.find(node => node.dataset.ptSession === badge.dataset.ptSession);
            badge.hidden = !face;
            if (!face) continue;
            const r = face.getBoundingClientRect();
            // 角标放在自己头像的正上方居中，避免因头像重叠被误认为属于下一个头像。
            badge.style.setProperty('left', `${Math.max(left + 2, Math.min(left + width - 18, r.left + r.width / 2 - 8))}px`, 'important');
            badge.style.setProperty('top', `${Math.max(top + 2, Math.min(top + height - 18, r.top - 10))}px`, 'important');
        }
    }
    // TT can give generic floating containers a zero/auto height. Do not resolve
    // a frame's height through a percentage of that container: size both explicitly.
    function layoutSessions() {
        const viewport = host.visualViewport;
        const width = Math.round(viewport?.width || host.innerWidth || doc.documentElement.clientWidth);
        const height = Math.round(viewport?.height || host.innerHeight || doc.documentElement.clientHeight);
        if (width <= 0 || height <= 0) return;
        const set = (node, values) => {
            for (const [property, value] of Object.entries(values)) {
                if (node.style.getPropertyValue(property) !== value || node.style.getPropertyPriority(property) !== 'important') {
                    node.style.setProperty(property, value, 'important');
                }
            }
        };
        const dimensions = { width: `${width}px`, height: `${height}px`, 'max-width': 'none', 'max-height': 'none',
            'min-width': '0px', 'min-height': '0px', margin: '0px', padding: '0px', border: '0px', 'box-sizing': 'border-box' };
        set(shell, { ...dimensions, position: 'fixed', left: `${viewport?.offsetLeft || 0}px`,
            top: `${viewport?.offsetTop || 0}px`, right: 'auto', bottom: 'auto', overflow: 'hidden', 'pointer-events': 'none' });
        for (const s of sessions.values()) if (s.frame) {
            set(s.frame, { ...dimensions, position: 'absolute', left: '0px', top: '0px', right: 'auto', bottom: 'auto' });
        }
    }
    host.addEventListener('resize', layoutSessions);
    host.visualViewport?.addEventListener('resize', layoutSessions);
    const sessionSizer = typeof host.ResizeObserver === 'function' ? new host.ResizeObserver(layoutSessions) : null;
    sessionSizer?.observe(shell);
    teardown.push(() => {
        sessionSizer?.disconnect(); host.removeEventListener('resize', layoutSessions);
        host.visualViewport?.removeEventListener('resize', layoutSessions);
    });
    layoutSessions();
    function setFloating(node, visible) {
        if (iosBrowser) node.dataset.ptFixedFallback = 'true';
        if ((node === launcher || node === completionBadge) && !launcherVisible) {
            try { if (node.matches(':popover-open')) node.hidePopover(); } catch {}
            node.hidden = true; node.style.setProperty('display', 'none', 'important'); return;
        }
        if (node === launcher) node.hidden = false;

        if (typeof node.showPopover === 'function' && node.dataset.ptFixedFallback !== 'true') {
            node.setAttribute('popover', 'manual');
            try {
                const open = node.matches(':popover-open');
                if (visible && !open) node.showPopover();
                if (!visible && open) node.hidePopover();
            } catch {
                // A closed/unsupported popover can remain suppressed by the WebView.
                // Remove the attribute before falling back to ordinary fixed positioning.
                node.removeAttribute('popover'); node.dataset.ptFixedFallback = 'true';
            }
        } else node.removeAttribute('popover');
        if (visible) {
            node.style.setProperty('display', 'block', 'important');
            node.style.setProperty('visibility', 'visible', 'important');
            node.style.setProperty('opacity', '1', 'important');
            node.style.setProperty('position', 'fixed', 'important');
            if (node === launcher || node === panel || node === completionBadge) {
                node.style.setProperty('transform', 'none', 'important');
                node.style.setProperty('content-visibility', 'visible', 'important');
                node.style.setProperty('pointer-events', node === completionBadge ? 'none' : 'auto', 'important');
            }
        } else node.style.removeProperty('display');
    }
    function saveDock() {
        try { host.localStorage.setItem('parallel-tavern.launcher-dock', JSON.stringify({ side: dockSide, ratio: dockRatio })); } catch {}
    }
    function collapseLauncher(side) {
        if (!['left', 'right'].includes(side)) return;
        const b = floatingBounds(), r = launcher.getBoundingClientRect();
        dockRatio = Math.max(0, Math.min(1, (r.top + r.height / 2 - b.top) / Math.max(1, b.bottom - b.top)));
        dockSide = side; launcher.dataset.dock = side;
        launcher.dataset.ptDragged = 'true'; panelOpen = false; pickerOpen = false;
        saveDock(); render();
    }
    function expandLauncher() {
        if (!dockSide) return;
        const side = dockSide, b = floatingBounds();
        dockSide = ''; launcher.dataset.dock = ''; saveDock();
        const r = launcher.getBoundingClientRect();
        launcher.style.setProperty('left', `${side === 'left' ? b.left : Math.max(b.left, b.right - r.width)}px`, 'important');
        launcher.style.setProperty('top', `${Math.max(b.top, Math.min(b.bottom - r.height, b.top + dockRatio * (b.bottom - b.top) - r.height / 2))}px`, 'important');
        launcher.dataset.ptDragged = 'true';
    }
    function draggable(node, handle) {
        let drag = null, suppressClick = false;
        node.addEventListener('pointerdown', e => {
            if (e.button !== 0 || drag || !handle(e.target)) return;
            const rect = node.getBoundingClientRect();
            const b = floatingBounds();
            suppressClick = false;
            drag = { pointer: e.pointerId, x: e.clientX, y: e.clientY, left: rect.left, top: rect.top, moved: false,
                docked: node === launcher && !!dockSide,
                edge: node === launcher ? (rect.left <= b.left + 24 ? 'left' : rect.right >= b.right - 24 ? 'right' : '') : '' };
            node.setPointerCapture?.(e.pointerId);
        });
        node.addEventListener('pointermove', e => {
            if (!drag || e.pointerId !== drag.pointer) return;
            const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
            if (Math.abs(dx) + Math.abs(dy) < 5 && !drag.moved) return;
            drag.moved = true; e.preventDefault();
            node.dataset.ptDragged = 'true';
            const bounds = floatingBounds();
            if (drag.docked) {
                const center = drag.top + node.offsetHeight / 2 + dy;
                dockRatio = Math.max(0, Math.min(1, (center - bounds.top) / Math.max(1, bounds.bottom - bounds.top)));
                keepFloatingVisible(); return;
            }
            const left = Math.max(bounds.left, Math.min(bounds.right - node.offsetWidth, drag.left + dx));
            const top = Math.max(bounds.top, Math.min(bounds.bottom - node.offsetHeight, drag.top + dy));
            node.style.setProperty('left', left + 'px', 'important');
            node.style.setProperty('top', top + 'px', 'important');
            node.style.setProperty('right', 'auto', 'important');
            node.style.setProperty('bottom', 'auto', 'important');
            node.style.setProperty('margin', '0', 'important');
            if (node === launcher) positionCompletionBadge();
        });
        node.addEventListener('pointerup', e => {
            if (!drag || e.pointerId !== drag.pointer) return;
            const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
            const inward = drag.docked && (dockSide === 'left' ? dx >= 28 : dx <= -28);
            const outward = !drag.docked && (drag.edge === 'left' ? dx <= -28 : drag.edge === 'right' && dx >= 28);
            suppressClick = !!drag.moved;
            if (Math.abs(dx) > Math.abs(dy) * 1.2) {
                if (outward) collapseLauncher(drag.edge);
                else if (inward) { expandLauncher(); render(); }
            }
            if (drag.docked) saveDock();
            drag = null;
        });
        const cancel = e => { if (drag && e.pointerId === drag.pointer) { suppressClick = drag.moved; drag = null; } };
        node.addEventListener('pointercancel', cancel);
        node.addEventListener('lostpointercapture', cancel);
        node.addEventListener('click', e => { if (suppressClick) { suppressClick = false; e.preventDefault(); e.stopImmediatePropagation(); } }, true);
    }
    draggable(launcher, () => true);
    draggable(panel, target => !!target.closest?.('.pt-heading'));
    function keepFloatingVisible() {
        if (disposed) return;
        const b = floatingBounds();
        const width = Math.max(1, b.right - b.left), height = Math.max(1, b.bottom - b.top);
        const compact = width < 600 || height < 500;
        const panelReserve = compact ? (launcher.offsetHeight || 56) + 18 : 146;
        const set = (e, k, v) => { if (e.style.getPropertyValue(k) !== v) e.style.setProperty(k, v, 'important'); };
        for (const node of [launcher, panel]) {
            set(node, 'max-width', `${width}px`);
            if (node === panel) {
                set(node, 'width', `${Math.min(364, width)}px`);
                set(node, 'max-height', `${Math.max(1, height - panelReserve)}px`);
            }
            if (node.hidden || !node.offsetHeight) continue;
            const rect = node.getBoundingClientRect();
            if (node === launcher && dockSide) {
                const top = Math.max(b.top, Math.min(b.bottom - rect.height, b.top + dockRatio * height - rect.height / 2));
                set(node, 'top', `${top}px`);
                set(node, 'left', `${dockSide === 'left' ? b.left - 12 : b.right + 12 - rect.width}px`);
                set(node, 'right', 'auto'); set(node, 'bottom', 'auto'); set(node, 'margin', '0px');
                continue;
            }
            const preferredTop = node.dataset.ptDragged ? rect.top : b.bottom - rect.height - (node === panel ? panelReserve : compact ? 0 : 76);
            const top = Math.max(b.top, Math.min(b.bottom - rect.height, preferredTop));
            const left = Math.max(b.left, Math.min(b.right - rect.width, node.dataset.ptDragged ? rect.left : b.right - rect.width));
            set(node, 'top', `${top}px`); set(node, 'left', `${left}px`);
            set(node, 'right', 'auto'); set(node, 'bottom', 'auto'); set(node, 'margin', '0px');
        }
        if (!toast.hidden) {
            set(toast, 'max-width', `${width}px`); set(toast, 'max-height', `${height}px`); set(toast, 'overflow', 'auto');
            set(toast, 'left', `${(b.left + b.right) / 2}px`);
            set(toast, 'top', `${Math.max(b.top, b.bottom - toast.offsetHeight)}px`); set(toast, 'bottom', 'auto');
        }
        positionCompletionBadge();
    }
    let floatingLayoutFrame = 0, viewportLayoutPending = false;
    const requestFloatingLayout = () => {
        if (disposed || floatingLayoutFrame) return;
        floatingLayoutFrame = host.requestAnimationFrame(() => {
            floatingLayoutFrame = 0;
            if (viewportLayoutPending) { viewportLayoutPending = false; layoutSessions(); }
            keepFloatingVisible();
        });
    };
    // 视口滚动事件很密集：合并到下一帧再布局。
    const viewportScrolled = () => { viewportLayoutPending = true; requestFloatingLayout(); };
    // Dock/undock changes dimensions. Defer observer-driven writes to the next
    // frame instead of changing observed sizes during WebKit's notification pass.
    const floatObserver = typeof host.ResizeObserver === 'function' ? new host.ResizeObserver(requestFloatingLayout) : null;
    floatObserver?.observe(panel); floatObserver?.observe(launcher); floatObserver?.observe(toast);
    host.addEventListener('resize', keepFloatingVisible);
    host.visualViewport?.addEventListener('resize', keepFloatingVisible);
    host.visualViewport?.addEventListener('scroll', viewportScrolled);
    teardown.push(() => { floatObserver?.disconnect(); host.cancelAnimationFrame(floatingLayoutFrame); host.removeEventListener('resize', keepFloatingVisible);
        host.visualViewport?.removeEventListener('resize', keepFloatingVisible); host.visualViewport?.removeEventListener('scroll', viewportScrolled); });
    const notify = message => {
        toast.textContent = message; toast.hidden = false; setFloating(toast, true);
        host.clearTimeout(toastTimer); toastTimer = host.setTimeout(() => { toast.hidden = true; setFloating(toast, false); }, 6500);
    };

    function chatTimestamp(value) {
        if (value == null || value === '') return 0;
        const number = Number(value);
        const time = Number.isFinite(number) ? number : Date.parse(value);
        return Number.isFinite(time) && time > 0 ? time : 0;
    }
    const chatFile = name => String(name || '').replace(/\.jsonl$/i, '') || null;
    function independentBook(session) {
        const w = session.win;
        if (!w || typeof w.bbs_generateInterceptor !== 'function') return false;
        const local = ctx(w);
        return ![...sessions.values()].some(other => {
            if (other === session || !other.ready || !other.win || other.released) return false;
            const remote = ctx(other.win);
            return w.bbs_generateInterceptor === other.win.bbs_generateInterceptor
                || (w.STBaiBaiBook && w.STBaiBaiBook === other.win.STBaiBaiBook)
                || local.eventSource === remote.eventSource || (local.chat && local.chat === remote.chat);
        });
    }
    function identity(session) {
        if (!session.ready) return;
        try {
            const c = ctx(session.win);
            session.avatar = c.characters[c.characterId]?.avatar || null;
            if (session.avatar) {
                const time = chatTimestamp(c.characters[c.characterId]?.date_last_chat);
                recentChatTimes.set(session.avatar, Math.max(time, recentChatTimes.get(session.avatar) || 0));
            }
            session.title = c.characters[c.characterId]?.name || (c.groupId ? '群聊（原生模式）' : '主页面');
            session.chatId = chatFile(c.chatId || c.getCurrentChatId?.());
        } catch { /* document may still be loading */ }
    }
    // 同一角色同一份聊天开在另一个会话里（含主页面）时返回那个会话。
    function chatConflict(session) {
        const avatar = session.avatar || session.targetAvatar, chat = session.chatId || session.targetChat;
        if (!avatar || !chat) return null;
        return [...sessions.values()].find(other => {
            if (other === session || other.released) return false;
            identity(other);
            return (other.avatar || other.targetAvatar) === avatar && (other.chatId || other.targetChat) === chat;
        }) || null;
    }
    const sessionName = session => session.id === 'main' ? '主页面' : `卡${[...sessions.keys()].indexOf(session.id) + 1}「${session.title}」`;
    function isGenerating(session) {
        try { return !!(session.busy || session.win.__PT_CORE__?.is_send_press === true); }
        catch { return !!session.busy; }
    }
    const saveProtection = session => session.writeProtection || session.win?.__PT_BOOT_TRACE__?.chatProtection;
    function isSaving(session) {
        try { return session.win.__PT_CORE__?.isChatSaving === true || saveProtection(session)?.pendingWrites > 0 || saveProtection(session)?.writeFailed === true; }
        catch { return false; }
    }
    function activityLabel(session) {
        if (saveProtection(session)?.writeFailed) return '待保存或保存失败 · 回复仍在此窗口';
        return isGenerating(session) ? '正在回复…' : isSaving(session) ? '正在保存…' : session.status;
    }
    function isBusy(session) {
        try {
            return isGenerating(session) || isSaving(session);
        } catch { return session.busy; }
    }
    function preview(session) {
        try {
            const messages = ctx(session.win).chat;
            for (let i = messages.length - 1; i >= 0; i--) {
                if (messages[i] && !messages[i].is_user && !messages[i].is_system) return String(messages[i].mes || '').slice(-420);
            }
        } catch { /* not ready */ }
        return '';
    }
    panel.addEventListener('pointerdown', () => { pointerActive = true; }, true);
    host.addEventListener('pointerup', releasePointer, true);
    host.addEventListener('pointercancel', releasePointer, true);
    function releasePointer() { pointerActive = false; }
    teardown.push(() => { host.removeEventListener('pointerup', releasePointer, true); host.removeEventListener('pointercancel', releasePointer, true); });
    function queueRender() {
        if (renderPending || disposed) return;
        renderPending = true;
        host.setTimeout(() => { renderPending = false; if (!disposed) { if (pointerActive) queueRender(); else render(); } }, 160);
    }
    function chatScroller(w) {
        const d = w.document;
        let node = d.querySelector('#chat .mes[mesid], .mes[mesid]')?.parentElement;
        while (node && node !== d.body) {
            if (node.clientHeight > 0 && node.scrollHeight > node.clientHeight && /auto|scroll/.test(w.getComputedStyle(node).overflowY)) return node;
            node = node.parentElement;
        }
        return d.querySelector('#chat, #dialogue, .chat-container, #chat_story_container, .list-messages, .chatdisplay') || d.scrollingElement;
    }
    function rememberReading(session) {
        if (!session?.win || !session.ready) return;
        try {
            const w = session.win, el = chatScroller(w);
            if (!el) return;
            const top = el === w.document.scrollingElement ? 0 : el.getBoundingClientRect().top + el.clientTop;
            const anchor = [...el.querySelectorAll('.mes[mesid]')].find(n => n.getBoundingClientRect().bottom > top && n.getBoundingClientRect().height > 0);
            session.reading = { chatId: ctx(w).chatId || ctx(w).getCurrentChatId?.(),
                scrollTop: el.scrollTop, bottom: el.scrollHeight - el.clientHeight - el.scrollTop < 8,
                mesid: anchor?.getAttribute('mesid'), offset: anchor ? anchor.getBoundingClientRect().top - top : 0 };
        } catch {}
    }
    function restoreReading(session) {
        cancelReadingRestore();
        const saved = session?.reading, w = session?.win;
        if (!saved || !w) return;
        let cancelled = false;
        const cancel = () => { cancelled = true; };
        const inputs = ['wheel', 'touchstart', 'pointerdown', 'keydown'];
        for (const name of inputs) w.addEventListener(name, cancel, { capture: true, passive: true });
        const apply = () => {
            if (cancelled || disposed || activeId !== session.id || (ctx(w).chatId || ctx(w).getCurrentChatId?.()) !== saved.chatId) return;
            const el = chatScroller(w); if (!el) return;
            const anchor = [...el.querySelectorAll('.mes[mesid]')].find(n => n.getAttribute('mesid') === saved.mesid);
            const top = el === w.document.scrollingElement ? 0 : el.getBoundingClientRect().top + el.clientTop;
            const value = saved.bottom ? el.scrollHeight - el.clientHeight : anchor ? el.scrollTop + anchor.getBoundingClientRect().top - top - saved.offset : saved.scrollTop;
            el.scrollTo({ top: value, behavior: 'instant' });
        };
        const raf = host.requestAnimationFrame(() => { apply(); });
        const timer = host.setTimeout(() => { apply(); cleanup(); }, 180);
        const cleanup = () => { cancel(); host.cancelAnimationFrame(raf); host.clearTimeout(timer); for (const name of inputs) w.removeEventListener(name, cancel, true); };
        cancelReadingRestore = cleanup;
    }
    let cancelReadingRestore = () => {};
    teardown.push(() => cancelReadingRestore());
    function setActive(id) {
        lastAction = { action: 'view-session', session: id, time: new Date().toISOString() };
        if (!sessions.has(id)) return;
        if (bookIsolation) requestedSession = id;
        if (!sessions.get(id).ready && !sessions.get(id).needsConfirmation) {
            panelOpen = true; pickerOpen = false; render();
            notify(sessions.get(id).error || '这个角色还在加载，请稍等。');
            return;
        }
        const switching = activeId !== id;
        if (switching) { sessions.get(activeId)?.profile?.flush(); void sessions.get(id).profile?.activate(); }
        if (switching) { cancelReadingRestore(); rememberReading(sessions.get(activeId)); }
        activeId = id;
        sessions.get(id).unreadCompletion = false;
        layoutSessions();
        for (const session of sessions.values()) {
            if (session.frame) {
                const hidden = session.id !== id;
                session.frame.classList.toggle('pt-hidden', hidden);
                session.frame.setAttribute('aria-hidden', String(hidden));
                session.frame.inert = hidden;
            }
        }
        panelOpen = false; pickerOpen = false; render();
        if (switching) restoreReading(sessions.get(id));
        // Do not move or remove frames: doing so can tear down their browsing context.
    }
    panel.addEventListener('cancel', e => { e.preventDefault(); panelOpen = false; pickerOpen = false; render(); });
    // popover=manual 不会触发 cancel：Esc 由这里关闭面板/选择器并把焦点还给悬浮入口。
    panel.addEventListener('keydown', e => {
        if (e.key !== 'Escape' || e.isComposing || (!panelOpen && !pickerOpen)) return;
        e.preventDefault(); e.stopPropagation();
        panelOpen = false; pickerOpen = false; render();
        try { launcher.focus({ preventScroll: true }); } catch {}
    });
    // 标题未读数：只管理自己加的 "(n) " 前缀，宿主改标题后重新补上。
    let badgeSignature = '';
    const titlePrefix = /^\(\d+\) /;
    let titledUnread = 0;
    function updateUnreadTitle(count) {
        const n = host.__PT_EXTENSION_CONFIG__?.completionAlert !== false && !disposed ? count : 0;
        try {
            const base = doc.title.replace(titlePrefix, '');
            const next = n > 0 ? `(${n}) ${base}` : (titledUnread > 0 ? base : doc.title);
            if (doc.title !== next) doc.title = next;
            titledUnread = n;
        } catch {}
    }
    teardown.push(() => updateUnreadTitle(0));
    // 后台会话完成时的额外提醒：振动、系统通知。当前可见会话且页面可见时不打扰。
    function completionAlert(session) {
        const config = host.__PT_EXTENSION_CONFIG__ || {};
        if (config.completionAlert === false || disposed) return;
        let hidden = false;
        try { hidden = doc.hidden === true; } catch {}
        if (activeId === session.id && !hidden) return;
        try { host.navigator.vibrate?.([120, 60, 120]); } catch {}
        if (config.completionNotify !== true || !hidden) return;
        try {
            if (host.Notification?.permission !== 'granted') return;
            let icon;
            try { icon = (session.avatar && ctx(host).getThumbnailUrl?.('avatar', session.avatar)) || undefined; } catch {}
            const note = new host.Notification('并行对话', { body: `${session.title} 的回复已完成`, tag: 'pt-' + session.id, ...(icon ? { icon } : {}) });
            note.onclick = () => {
                try { host.focus(); } catch {}
                try { if (!disposed && sessions.get(session.id) === session) setActive(session.id); } catch {}
                try { note.close(); } catch {}
            };
        } catch {}
    }
    function updateLauncher() {
        const all = [...sessions.values()];
        const running = all.filter(isGenerating).length;
        const completed = enabled ? all.filter(s => s.unreadCompletion) : [];
        launcher.dataset.signal = running ? 'generating' : completed.length ? 'completed' : 'idle';
        launcher.dataset.completed = String(completed.length);
        const signature = JSON.stringify([enabled, running, completed.length, all.map(s => [s.title, s.avatar, enabled && !!s.unreadCompletion])]);
        if (signature !== launcherSignature) {
            launcherSignature = signature;
            const dock = element('span', 'pt-dock'), faces = element('span', 'pt-dock-faces');
            for (const s of (enabled ? all : [main])) {
                const face = portrait(s); face.dataset.ptSession = s.id;
                if (enabled && s.unreadCompletion) face.dataset.unread = 'true';
                faces.append(face);
            }
            const label = element('span', 'pt-dock-label', completed.length ? `${completed.length} 个已完成` : '并行会话');
            label.append(element('span', 'pt-dock-note', enabled ? (running ? `${running} 个正在回复` : '点开查看会话') : '点击开启'));
            dock.append(faces, label);
            launcher.replaceChildren(dock);
        }
        // 角标显示卡位序号（与面板顺序一致），而不是固定的“1”。内容不变时不重建。
        const badgeKey = JSON.stringify(completed.map(session => [session.id, all.indexOf(session) + 1]));
        if (badgeKey !== badgeSignature) {
            badgeSignature = badgeKey;
            completionBadge.replaceChildren(...completed.map(session => {
                const badge = element('span', 'pt-avatar-badge', String(all.indexOf(session) + 1));
                badge.dataset.ptSession = session.id;
                return badge;
            }));
        }
        updateUnreadTitle(completed.length);
        completionBadge.hidden = completed.length === 0 || !!dockSide;
        setFloating(completionBadge, !completionBadge.hidden); positionCompletionBadge();
        const stateLabel = running ? `${running} 个正在回复${completed.length ? `，${completed.length} 个已完成待查看` : ''}` : completed.length ? `${completed.length} 个已生成完成，待查看` : '空闲';
        const label = dockSide ? `并行对话侧边条：${stateLabel}，点击展开` : `并行对话：${stateLabel}`;
        launcher.title = label; launcher.setAttribute('aria-label', label);
    }
    function applyTheme() { for (const node of [panel, launcher, toast, completionBadge]) node.dataset.night = String(nightMode); }
    function setNightMode(value) {
        nightMode = !!value;
        try { host.localStorage.setItem('parallel-tavern.night-mode', nightMode ? 'on' : 'off'); } catch {}
        applyTheme(); render();
        host.dispatchEvent(new host.CustomEvent('pt-night-mode', { detail: nightMode }));
    }
    function render() {
        applyTheme();
        if (disposed) return;
        for (const session of sessions.values()) identity(session);
        updateLauncher();
        launcher.setAttribute('aria-expanded', String(panelOpen || pickerOpen));
        if (!panelOpen) setFloating(panel, false);
        panel.hidden = !panelOpen; picker.hidden = !pickerOpen;
        if (panelOpen) setFloating(panel, true);
        setFloating(launcher, true);
        keepFloatingVisible();
        // Raise the independent badge after the launcher in the browser top layer.
        if (!completionBadge.hidden) { setFloating(completionBadge, false); setFloating(completionBadge, true); positionCompletionBadge(); }
        if (!panelOpen) panel.style.removeProperty('display');
        if (!panelOpen) return;
        if (pickerOpen) {
            if (picker.parentNode !== panel) panel.replaceChildren(picker);
            return; // Preserve the search input and focus during status refreshes.
        }
        panel.replaceChildren();
        const row = element('div', 'pt-row');
        const heading = element('span', 'pt-heading', 'Parallel');
        heading.append(element('span', 'pt-subheading', '并 行 会 话'));
        row.append(heading);
        if (enabled) { const add = button('＋ 打开对话', showPicker, '打开对话'); add.classList.add('pt-add'); row.append(add); }
        row.append(iconButton('收起', 'minus', () => { panelOpen = false; render(); }));
        panel.append(row);
        if (!enabled) {
            const welcome = element('div', 'pt-welcome');
            welcome.append(element('p', 'pt-muted', '一个角色在回复，也能继续另一场对话。最多同时保留 3 个会话。'));
            welcome.append(button('开启角色并行', () => {
                if (!appReady) return notify('酒馆还在初始化，请稍后再试。');
                if (ctx(host).groupId) return notify('这一版支持单角色聊天，请先打开一个角色。');
                enabled = true;
                rememberBookParallel(true);
                render(); notify('已开启。可点击角色列表切换，也可用“打开对话”。');
            })); panel.append(welcome);
            return;
        }
        const overview = element('div', 'pt-overview');
        overview.append(element('span', 'pt-live-count', `${[...sessions.values()].filter(isGenerating).length} 正在回复`), element('span', 'pt-ready-count', `${[...sessions.values()].filter(s => s.unreadCompletion).length} 待查看`));
        panel.append(overview);
        if (bookIsolation) panel.append(element('small', 'pt-muted', '柏宝书逐聊天隔离 · 切换后原聊天继续总结'));
        const section = element('div', 'pt-section-label', '对话'); section.append(element('span', '', `${sessions.size} / ${MAX_SESSIONS}`)); panel.append(section);
        const list = element('div', 'pt-session-list'); panel.append(list);
        for (const session of sessions.values()) {
            const card = element('div', `pt-card${activeId === session.id ? ' pt-active' : ''}`);
            card.dataset.session = session.id;
            card.dataset.busy = String(isGenerating(session)); card.dataset.unread = String(!!session.unreadCompletion);
            card.dataset.error = String(!!session.error);
            const sessionRow = element('div', 'pt-session-row');
            const open = button('', () => setActive(session.id), '查看此会话'); open.classList.add('pt-session-open');
            const copy = element('span', 'pt-session-copy');
            const title = element('span', 'pt-title');
            title.append(element('span', 'pt-name', session.title));
            if (activeId === session.id) title.append(element('span', 'pt-current', '当前'));
            else if (session.unreadCompletion) title.append(element('span', 'pt-completed', '新回复'));
            copy.append(title, element('span', 'pt-chat-name', session.chatId || session.targetChat || '最近聊天'), element('span', 'pt-preview', preview(session).replace(/\s+/g, ' ') || '点击进入对话'), element('span', 'pt-status', `${session.id === 'main' ? '主页面 · ' : ''}${activityLabel(session)}`));
            open.append(portrait(session), copy); sessionRow.append(open);
            const more = iconButton('会话操作', 'more', () => { controlsId = controlsId === session.id ? null : session.id; render(); });
            more.setAttribute('aria-expanded', String(controlsId === session.id)); sessionRow.append(more); card.append(sessionRow);
            if (session.error) card.append(element('p', 'pt-error', session.error));
            else if (session.blockedWrite && saveProtection(session)?.writeFailed) card.append(element('p', 'pt-error', session.blockedWrite));
            if (controlsId === session.id) {
                const controls = element('div', 'pt-actions');
                if (isGenerating(session)) controls.append(button('停止生成', () => stopSession(session)));
                if (saveProtection(session)?.writeFailed) {
                    const retry = button('重试原生保存', () => void retrySessionSave(session));
                    retry.disabled = !!session.retryingSave; controls.append(retry);
                }
                if (session.id === 'main' && session.writeProtection?.writeFailed && !session.writeProtection.pendingWrites) {
                    controls.append(button('我已确认保存，解除保护', releaseMainProtection));
                }
                if (session.id !== 'main') {
                    const close = button('关闭窗口', () => closeSession(session));
                    close.disabled = isBusy(session); controls.append(close);
                }
                if (!controls.childElementCount) controls.append(element('span', 'pt-muted', '这是主页面，无需关闭'));
                card.append(controls);
            }
            list.append(card);
        }
        const footer = element('div', 'pt-footer');
        footer.append(button('退出并行', endParallel), element('span', '', '保持页面开启'), button('设置', () => { menuOpen = !menuOpen; render(); })); panel.append(footer);
        if (menuOpen) {
            const menu = element('div', 'pt-menu');
            menu.append(button('收至左侧', () => collapseLauncher('left')), button('收至右侧', () => collapseLauncher('right')));
            menu.append(button('复制诊断', exportDiagnostics));
            const theme = button('夜间模式：' + (nightMode ? '开启' : '关闭'), () => setNightMode(!nightMode), '夜间模式');
            theme.setAttribute('role', 'switch'); theme.setAttribute('aria-checked', String(nightMode)); menu.append(theme);
            const sound = button(`完成提示音：${soundEnabled ? '开启' : '关闭'}`, () => {
                soundEnabled = !soundEnabled;
                try { host.localStorage.setItem(soundKey, soundEnabled ? 'on' : 'off'); } catch {}
                if (soundEnabled) unlockSound();
                else for (const tone of sounding) { try { tone.stop(); } catch {} }
                render();
            }, '完成提示音');
            sound.setAttribute('role', 'switch'); sound.setAttribute('aria-checked', String(soundEnabled)); menu.append(sound);
            const tips = element('details'); tips.append(element('summary', '', '使用说明'), element('p', 'pt-muted', '点击对话行切换窗口；打开对话里可直接进入角色最近聊天，也可选择其他对话。悬浮窗拖到左边后向左滑、右边后向右滑，可收成侧边条；黄色表示生成中，绿色表示有完成回复待查看，点击展开。刷新或退出页面会结束这些会话。')); menu.append(tips); panel.insertBefore(menu, footer);
        }
    }
    function refreshLiveStatus() {
        if (pointerActive) return;
        updateLauncher();
        if (!panelOpen || pickerOpen) return;
        for (const card of panel.querySelectorAll('.pt-card[data-session]')) {
            const session = sessions.get(card.dataset.session);
            if (!session) continue;
            const status = card.querySelector('.pt-status');
            const next = `${session.id === 'main' ? '主页面 · ' : ''}${activityLabel(session)}`;
            if (status && status.textContent !== next) status.textContent = next;
            card.dataset.busy = String(isGenerating(session)); card.dataset.error = String(!!session.error);
            const snippet = card.querySelector('.pt-preview'), text = preview(session).replace(/\s+/g, ' ') || '点击进入对话';
            if (snippet && snippet.textContent !== text) snippet.textContent = text;
        }
        const live = panel.querySelector('.pt-live-count'); if (live) live.textContent = `${[...sessions.values()].filter(isGenerating).length} 正在回复`;
    }
    // 角色搜索的排序方式，和名称搜索叠加使用；选择记在本机。
    const SORT_KEY = 'parallel-tavern.picker-sort';
    const SORT_MODES = [['recent', '最近'], ['newest', '最新'], ['fav', '收藏'], ['most-chat', '最多聊天'], ['least-chat', '最少聊天']];
    function sortSelect() {
        const select = element('select'); select.id = 'pt-sort'; select.setAttribute('aria-label', '角色排序方式');
        for (const [value, label] of SORT_MODES) { const option = element('option', '', label); option.value = value; select.append(option); }
        let saved = 'recent';
        try { saved = host.localStorage.getItem(SORT_KEY) || saved; } catch {}
        select.value = SORT_MODES.some(([value]) => value === saved) ? saved : 'recent';
        return select;
    }
    function saveSortMode(value) { try { host.localStorage.setItem(SORT_KEY, value); } catch {} }
    function sortCharacters(characters, mode, recentTime) {
        const added = c => chatTimestamp(c.date_added) || chatTimestamp(c.create_date);
        const size = c => Number(c.chat_size) || 0;
        const fav = c => c.fav === true || c.fav === 'true' ? 1 : 0;
        const key = { newest: c => added(c), fav, 'most-chat': size, 'least-chat': c => -size(c) }[mode] || recentTime;
        // 每次填充只计算一次排序键，比较时不再重复解析日期。
        const keys = new Map(characters.map(c => [c, [key(c), recentTime(c)]]));
        // 相同时按最近聊天排，保证结果稳定。
        return characters.sort((a, b) => {
            const x = keys.get(a), y = keys.get(b);
            return (y[0] - x[0]) || (y[1] - x[1]);
        });
    }
    // 聊天记录时间：优先 last_mes，其次文件名里的时间。
    // 酒馆对没有聊天文件的角色返回 { error: true }。只有角色卡上的聊天大小明确为 0、
    // 且没有最后聊天时间时才当作“没有聊天”；字段缺失时保守处理，仍视为读取失败。
    function isEmptyHistory(data, character) {
        return !!data && typeof data === 'object' && !!data.error
            && Number(character?.chat_size) === 0 && !chatTimestamp(character?.date_last_chat);
    }
    function historyTime(chat) {
        const raw = String(chat?.last_mes || '');
        // “June 5, 2024 9:00pm” 需在 am/pm 前补空格才能解析；旧版 @ 格式可能不补零。
        const human = chatTimestamp(raw.replace(/(\d)\s*([ap])\.?m\.?$/i, '$1 $2m'));
        if (human) return human;
        const pattern = /(\d{4})-(\d{1,2})-(\d{1,2})@(\d{1,2})h(\d{1,2})m(\d{1,2})s/;
        const match = raw.match(pattern) || String(chat?.file_name || '').match(pattern);
        if (!match) return 0;
        const p = match.slice(1).map(v => v.padStart(2, '0'));
        return Date.parse(`${p[0]}-${p[1]}-${p[2]}T${p[3]}:${p[4]}:${p[5]}`) || 0;
    }
    // 从“其他对话”返回时恢复搜索词、排序和滚动位置。
    let pickerState = null;
    let searchTimer = 0;
    teardown.push(() => host.clearTimeout(searchTimer));
    function showPicker(restore) {
        recordPageStage('打开角色搜索');
        if (!enabled) return;
        const saved = restore === true ? pickerState : null;
        pickerState = null;
        pickerOpen = true; panelOpen = true;
        picker.replaceChildren();
        const row = element('div', 'pt-row');
        row.append(element('span', 'pt-heading', '打开对话'), button('返回', () => { pickerOpen = false; panelOpen = true; render(); }));
        const search = element('input'); search.id = 'pt-search'; search.placeholder = '搜索角色名称'; search.setAttribute('aria-label', '搜索角色名称');
        const sort = sortSelect();
        if (saved) { search.value = saved.search; if (SORT_MODES.some(([value]) => value === saved.sort)) sort.value = saved.sort; }
        const bar = element('div', 'pt-search-bar'); bar.append(search, sort);
        const list = element('div'); list.id = 'pt-character-list';
        const fill = () => {
            host.clearTimeout(searchTimer);
            list.replaceChildren();
            const filter = search.value.toLocaleLowerCase();
            for (const session of sessions.values()) identity(session);
            const characters = ctx(host).characters.filter(c => c?.avatar && c.name?.toLocaleLowerCase().includes(filter));
            const recentTime = c => Math.max(chatTimestamp(c.date_last_chat), recentChatTimes.get(c.avatar) || 0);
            sortCharacters(characters, sort.value, recentTime);
            for (const c of characters.slice(0, 120)) {
                const item = element('div', 'pt-character-choice');
                const recent = button('', () => void openCharacter(c.avatar), c.name);
                const face = portrait({ title: c.name, avatar: c.avatar });
                const image = face.querySelector('img');
                if (image) { image.loading = 'lazy'; image.decoding = 'async'; }
                const copy = element('span', 'pt-character-copy', c.name);
                copy.append(element('span', 'pt-muted', '最近聊天'));
                recent.append(face, copy);
                const history = button('其他对话', () => {
                    pickerState = { search: search.value, sort: sort.value, scroll: panel.scrollTop };
                    void showHistory(c);
                }, `${c.name}的其他对话`);
                const arrow = element('span', 'pt-history-arrow', '→'); arrow.setAttribute('aria-hidden', 'true'); history.append(arrow);
                item.append(recent, history); list.append(item);
            }
            if (!characters.length) list.append(element('p', 'pt-muted', '没有匹配角色'));
            if (characters.length > 120) list.append(element('p', 'pt-muted', '仅显示前 120 个，请继续输入名称筛选。'));
        };
        search.addEventListener('input', () => { host.clearTimeout(searchTimer); searchTimer = host.setTimeout(fill, 150); });
        sort.addEventListener('change', () => { saveSortMode(sort.value); fill(); });
        picker.append(row, bar, list); fill(); render();
        // 触屏上自动聚焦会弹出键盘，只在精确指针设备上聚焦。
        let finePointer = false;
        try { finePointer = host.matchMedia('(pointer:fine)').matches; } catch {}
        if (finePointer && !saved) { try { search.focus({ preventScroll: true }); } catch {} }
        if (saved) panel.scrollTop = saved.scroll || 0;
    }
    async function showHistory(character) {
        pickerOpen = true; panelOpen = true; picker.replaceChildren();
        const row = element('div', 'pt-row');
        row.append(element('span', 'pt-heading', character.name), button('返回', () => showPicker(true)));
        const list = element('div', 'pt-history-list');
        list.id = 'pt-history-list';
        list.append(element('p', 'pt-muted', '正在读取聊天记录…')); picker.append(row, list); render();
        try {
            const response = await host.fetch(new URL('api/characters/chats', host.location.href).href, {
                method: 'POST', headers: ctx(host).getRequestHeaders(), body: JSON.stringify({ avatar_url: character.avatar, ch_name: character.name }),
            });
            if (!response.ok) throw new Error(`读取聊天记录失败（HTTP ${response.status}）`);
            const data = await response.json();
            const noChats = isEmptyHistory(data, character);
            if (!noChats && (!data || data.error)) throw new Error('宿主未能返回聊天记录');
            if (!list.isConnected || !pickerOpen) return;
            const chats = noChats ? [] : Object.values(data).filter(x => x && typeof x.file_name === 'string');
            const times = new Map(chats.map(chat => [chat, historyTime(chat)]));
            chats.sort((a, b) => times.get(b) - times.get(a));
            list.replaceChildren();
            for (const chat of chats) {
                const name = chat.file_name.replace(/\.jsonl$/i, '');
                const item = button('', () => void openCharacter(character.avatar, name), name);
                item.append(element('span', 'pt-history-name', name), element('span', 'pt-muted', `${chat.last_mes || ''}${chat.mes ? ' · ' + String(chat.mes).replace(/\s+/g, ' ').slice(-90) : ''}`));
                list.append(item);
            }
            if (!chats.length) list.append(element('p', 'pt-muted', '暂无其他聊天记录，可返回打开最近聊天。'));
        } catch (error) {
            if (!list.isConnected || !pickerOpen) return;
            list.replaceChildren(element('p', 'pt-error', shortError(error)), button('重试', () => void showHistory(character)));
        }
    }
    function on(emitter, name, fn, session) {
        if (!name || !emitter?.on) return;
        const live = (...args) => { if (!disposed && sessions.get(session.id) === session) return fn(...args); };
        emitter.on(name, live);
        session.cleanups.push(() => {
            if (emitter.removeListener) emitter.removeListener(name, live);
            else emitter.off?.(name, live);
        });
    }
    function attachSession(session) {
        if (host.__PT_INSTALL_CHARACTER_PROFILES__ && !session.profile) {
            session.profile = host.__PT_INSTALL_CHARACTER_PROFILES__(session.win, { busy: () => isBusy(session), notify });
            session.cleanups.push(() => session.profile.dispose());
        }
        if (host.__PT_INSTALL_SCROLL_QR_COMPAT__) session.cleanups.push(host.__PT_INSTALL_SCROLL_QR_COMPAT__(session.win, () => sessions.get(activeId)?.win || host));
        const w = session.win, c = ctx(w), events = c.eventTypes || c.event_types;
        if (w !== host) session.cleanups.push(bindAudioGesture(w));
        on(c.eventSource, events.GENERATION_STARTED, (type, _options, dryRun) => {
            if (dryRun) return;
            // 后台总结等 quiet 生成不算回复：不提示、不标记完成。
            // 不置 busy，于是其结束事件里 wasBusy 为假，不会响铃或标记完成。
            if (type === 'quiet') return;
            session.generationSeen = true;
            session.unreadCompletion = false;
            session.busy = true; session.status = '生成中'; session.error = null; queueRender();
        }, session);
        on(c.eventSource, events.GENERATION_ENDED, () => {
            const wasBusy = session.busy; session.busy = false; session.status = '生成已结束';
            if (wasBusy && enabled) completionSound();
            if (wasBusy && enabled && activeId !== session.id) session.unreadCompletion = true;
            if (wasBusy && enabled) completionAlert(session);
            queueRender();
            if (wasBusy && enabled && activeId !== session.id) notify(`卡${[...sessions.keys()].indexOf(session.id) + 1}「${session.title}」的回复已完成，可以切回查看。`);
            saveAfterStreamError(session);
        }, session);
        // 宿主的 date_last_chat 不一定及时更新：收发消息时记下本机时间供“最近”排序。
        const touchRecent = () => { identity(session); const avatar = session.avatar || session.targetAvatar; if (avatar) recentChatTimes.set(avatar, Date.now()); };
        on(c.eventSource, events.MESSAGE_SENT, touchRecent, session);
        on(c.eventSource, events.MESSAGE_RECEIVED, touchRecent, session);
        on(c.eventSource, events.GENERATION_STOPPED, () => {
            // Native core can still be saving after STOPPED; isBusy also reads it.
            session.busy = false; session.status = '已停止'; queueRender();
        }, session);
        on(c.eventSource, events.MESSAGE_RECEIVED, index => {
            const message = ctx(w).chat?.[index];
            if (session.generationSeen && message && message.is_user === false && !message.is_system) {
                session.generationSeen = false;
                w.__PT_MARK_CHAT_DIRTY__?.(); queueRender();
            }
        }, session);
        on(c.eventSource, events.CHAT_CHANGED, () => {
            identity(session); queueRender();
            const other = session.ready && enabled ? chatConflict(session) : null;
            if (other) notify(`${sessionName(session)}打开的聊天已在${sessionName(other)}中打开。两边同时写会冲突，副窗口的保存会被拦下。请切到别的聊天或关闭其中一个窗口。`);
        }, session);
        const capture = e => {
            if (!enabled || !session.ready) return;
            const history = e.target?.closest?.('.select_chat_block[file_name]');
            if (history) {
                identity(session);
                const chat = history.getAttribute('file_name')?.replace(/\.jsonl$/i, '');
                if (!chat || !session.avatar) return;
                e.preventDefault(); e.stopImmediatePropagation();
                // Different histories keep separate native documents and drafts.
                void openCharacter(session.avatar, chat);
                return;
            }
            const target = e.target?.closest?.('.character_select[data-chid], .character_select[chid]');
            if (target) {
                if (e.target.closest('.bulk_select_checkbox, .group_overlay_mode_select')) return;
                const char = ctx(w).characters[Number(target.dataset.chid ?? target.getAttribute('chid'))];
                if (!char?.avatar) return;
                identity(session);
                if (char.avatar === session.avatar) {
                    if (bookIsolation && session.chatId) { e.preventDefault(); e.stopImmediatePropagation(); setActive(session.id); }
                    return;
                }
                e.preventDefault(); e.stopImmediatePropagation();
                void openCharacter(char.avatar);
            } else if (e.target?.closest?.('.group_select')) {
                e.preventDefault(); e.stopImmediatePropagation();
                notify('试用版仅支持单角色。请结束并行模式后使用群聊。');
            }
        };
        w.addEventListener('click', capture, true);
        session.cleanups.push(() => w.removeEventListener('click', capture, true));
        // Read-only access to native busy/save state, imported in that document's realm.
        const core = w.document.createElement('script'); core.type = 'module';
        core.textContent = `import * as core from ${JSON.stringify(new URL('script.js', host.location.href).href)}; window.__PT_CORE__ = core;`;
        w.document.head.append(core);
        session.cleanups.push(() => core.remove());
    }
    // 流式中途出错时酒馆不保存，半截回复会一直标着“待保存”。收尾后按原生方式补存一次。
    function saveAfterStreamError(session) {
        host.setTimeout(() => {
            if (disposed || sessions.get(session.id) !== session) return;
            const core = session.win?.__PT_CORE__;
            if (!core?.streamingProcessor?.isStopped || core.is_send_press || core.isChatSaving || !saveProtection(session)?.writeFailed) return;
            if (typeof core.saveChatConditional !== 'function') return;
            void Promise.resolve(core.saveChatConditional()).catch(() => {}).finally(queueRender);
        }, 500);
    }
    async function stopSession(session) {
        if (disposed || sessions.get(session.id) !== session) return;
        session.status = '正在停止'; queueRender();
        try { await ctx(session.win).stopGeneration(); if (!disposed && sessions.get(session.id) === session) { session.status = isGenerating(session) ? '正在停止' : '已停止'; queueRender(); } }
        catch (error) { notify(`停止失败：${shortError(error)}`); }
    }
    async function retrySessionSave(session) {
        if (disposed || sessions.get(session.id) !== session || session.retryingSave || isGenerating(session)) return;
        const protection = saveProtection(session);
        if (protection?.pendingWrites || session.win?.__PT_CORE__?.isChatSaving === true) return notify('保存仍在进行，请稍后重试。');
        const saveChat = session.win?.__PT_CORE__?.saveChat;
        if (typeof saveChat !== 'function') return notify('宿主没有导出原生保存接口，请在此窗口另存回复或通过宿主重新保存。');
        session.retryingSave = true; render();
        try {
            // No arguments: valid for both the old positional and new object signatures.
            await saveChat();
            if (!disposed && sessions.get(session.id) === session) notify(protection?.writeFailed ? '保存仍未成功，请保留此窗口并另存回复后检查宿主错误。' : '聊天已通过原生接口重新保存。');
        } catch (error) { if (!disposed && sessions.get(session.id) === session) notify(`保存失败：${shortError(error)}`); }
        finally { session.retryingSave = false; if (!disposed && sessions.get(session.id) === session) render(); }
    }
    function closeSession(session) {
        if (session.id === 'main') return;
        if (saveProtection(session)?.writeFailed) return notify('此窗口的聊天尚未成功保存，回复仍保留在窗口中。请重试原生保存或另存回复，保存成功后再关闭。');
        if (isBusy(session)) return notify('请先停止或等待这个角色生成、保存结束。');
        identity(session);
        if (session.ready) {
            const input = session.win.document.querySelector('#send_textarea');
            if (input?.value && !host.confirm('这个会话还有未发送的草稿。仍然关闭？')) return;
        }
        host.clearTimeout(session.timeout);
        for (const clean of session.cleanups) clean();
        session.frame?.remove(); sessions.delete(session.id);
        if (session.frame) sessionSizer?.unobserve(session.frame);
        if (activeId === session.id) setActive('main');
        render();
    }
    function rememberBookParallel(value) {
        if (!bookIsolation) return;
        host.__PT_EXTENSION_CONFIG__.parallelEnabled = value;
        host.__PT_SETTINGS_BRIDGE__.persist();
    }
    function endParallel() {
        if ([...sessions.values()].some(isBusy)) return notify('还有角色在生成或保存。请等待完成，或先分别停止。');
        for (const s of [...sessions.values()]) if (s.id !== 'main') closeSession(s);
        if (sessions.size > 1) return;
        enabled = false; rememberBookParallel(false); setActive('main'); panelOpen = true; render();
    }

    async function loadHTML() {
        if (!appHTML) appHTML = (async () => {
            const url = new URL(host.location.href); url.hash = ''; url.search = '';
            const res = await host.fetch(url.href, { credentials: 'same-origin' });
            if (!res.ok) throw new Error(`无法读取酒馆页面（HTTP ${res.status}）`);
            const html = await res.text();
            if (!/<html[\s>]/i.test(html) || !/script/i.test(html)) throw new Error('宿主没有返回酒馆页面 HTML');
            return html;
        })().catch(error => { appHTML = null; throw error; });
        return appHTML;
    }

    // This prelude executes BEFORE native scripts in each child document. It uses the
    // existing TT bridge, retains native stream parsing, and isolates settings.
    function childPrelude(id, avatar, baseURL, protectExisting, isolateParent) {
        const parentHost = window.parent;
        window.__PT_CHILD_ID__ = id;
        // 本插件自己用这份引用找主页面；下面隔离后 window.parent 不再指向主页面。
        Object.defineProperty(window, '__PT_HOST__', { value: parentHost });
        // 让副窗口在其他扩展和酒馆助手脚本眼里就是顶层页面：它们沿 parent 往上找“最外层窗口”时
        // 停在本副窗口，不再越过它挂到主页面上（例如幻想·数据库：多个副窗口抢同一个菜单和界面，只剩一套可用）。
        // window.top 浏览器不允许改，仍指向主页面。
        if (isolateParent) {
            try { Object.defineProperty(window, 'parent', { value: window, writable: true, configurable: true }); } catch {}
        }
        const trace = window.__PT_BOOT_TRACE__ = { requests: [], resourceErrors: {} };
        trace.parentIsolated = window.parent === window;
        trace.chatProtection = { existingHistory: !!protectExisting, blockedWrites: 0, verified: false, pendingWrites: 0, writeFailed: false };
        const failedWrites = new Set();
        const writeVersions = new Map();
        let nativeCommitVersion;
        const currentChatKey = () => {
            try { const c = window.SillyTavern.getContext(); return JSON.stringify([c.characters[c.characterId]?.avatar, String(c.chatId || c.getCurrentChatId?.() || '').replace(/\.jsonl$/i, '')]); } catch { return '(boot)'; }
        };
        window.__PT_MARK_CHAT_DIRTY__ = () => {
            const key = currentChatKey();
            writeVersions.set(key, (writeVersions.get(key) || 0) + 1);
            failedWrites.add(key); trace.chatProtection.writeFailed = true;
        };
        window.__PT_CHAT_WRITE_READY__ = !protectExisting;
        // 就绪后被拦下的保存要让用户看到原因：酒馆只会弹「聊天无法保存，请刷新」，刷新反而丢掉内存里的回复。
        const blockedWrite = message => {
            try { parentHost.__PARALLEL_TAVERN_V2__?.blockedWrite?.(window, id, message); } catch {}
            return new Error(message);
        };
        const guardChatWrite = () => {
            if (!parentHost.__PARALLEL_TAVERN_V2__?.ownsChild?.(window, id)) {
                trace.chatProtection.blockedWrites++;
                throw new Error('副窗口已关闭，已阻止晚到的聊天写入。');
            }
            if (window.__PT_CHAT_WRITE_READY__ && window.SillyTavern?.getContext) {
                const c = window.SillyTavern.getContext();
                const chat = c.chatId || c.getCurrentChatId?.();
                const ownerAvatar = c.characters[c.characterId]?.avatar;
                if (chat && ownerAvatar && !parentHost.__PARALLEL_TAVERN_V2__?.ownsChat?.(window, id, ownerAvatar, chat)) {
                    failedWrites.add(currentChatKey()); trace.chatProtection.writeFailed = true;
                    trace.chatProtection.blockedWrites++;
                    throw blockedWrite('这份聊天已在另一个窗口打开，已阻止重复写入。请保留回复，关闭冲突窗口后重试保存。');
                }
            }
            if (window.__PT_CHAT_WRITE_READY__) return;
            trace.chatProtection.blockedWrites++;
            throw new Error('历史聊天尚未验证，已阻止副窗口写入。请关闭此副窗口后重试，不要在空白对话中继续生成。');
        };
        // TT's focus keeper uses instanceof. Host iframe integrations can expose
        // constructors from another realm, or adopt real elements from one.
        // Keep this child realm's constructor and use the native DOM getter as
        // the brand check. A DIV or a tagName-shaped object must still fail.
        const NativeTextarea = window.HTMLTextAreaElement;
        const inputCompat = trace.inputCompat = { installed: false, constructorWrites: 0, foreignNodeMatches: 0, types: {} };
        if (parentHost.__TAURITAVERN__ || parentHost.__TAURI_RUNNING__) {
            const nativeInstance = Function.prototype[Symbol.hasInstance];
            // Each getter performs the browser's native interface brand check.
            // No tag-name duck typing, prototype rewriting or parent mutation.
            const brands = { Node: 'nodeType', Element: 'tagName', HTMLElement: 'title',
                HTMLTextAreaElement: 'value', HTMLInputElement: 'value', HTMLSelectElement: 'selectedIndex',
                HTMLOptionElement: 'selected', HTMLButtonElement: 'disabled', HTMLFormElement: 'name',
                HTMLDivElement: 'align', HTMLDialogElement: 'open', HTMLIFrameElement: 'name',
                HTMLImageElement: 'alt', HTMLAnchorElement: 'target', HTMLLabelElement: 'htmlFor',
                HTMLCanvasElement: 'width', HTMLVideoElement: 'videoWidth', HTMLMediaElement: 'paused',
                CharacterData: 'data', Document: 'documentElement', SVGElement: 'ownerSVGElement' };
            for (const [name, property] of Object.entries(brands)) {
                const Ctor = window[name];
                const getter = Ctor && Object.getOwnPropertyDescriptor(Ctor.prototype, property)?.get;
                if (!getter) continue;
                try {
                    const stats = inputCompat.types[name] = { matches: 0, writes: 0 };
                    Object.defineProperty(Ctor, Symbol.hasInstance, { configurable: true, value(value) {
                        if (nativeInstance.call(this, value)) return true;
                        if (this !== Ctor) return false;
                        try {
                            getter.call(value);
                            if (value !== document && value.ownerDocument !== document) return false;
                            stats.matches++; inputCompat.foreignNodeMatches++;
                            return true;
                        } catch { return false; }
                    } });
                    Object.defineProperty(window, name, { configurable: true,
                        get: () => Ctor,
                        set: value => { if (value !== Ctor) { stats.writes++; inputCompat.constructorWrites++; } } });
                } catch { delete inputCompat.types[name]; }
            }
            inputCompat.installed = !!inputCompat.types.HTMLTextAreaElement && !!inputCompat.types.HTMLElement;
        }
        // Structural facts only. Never retain input values, HTML, or chat text.
        const inputState = () => {
            const input = document.querySelector('#send_textarea');
            return { count: document.querySelectorAll('#send_textarea').length,
                tag: input?.tagName || null, localTextarea: input instanceof HTMLTextAreaElement,
                originalPrototypeMatch: Function.prototype[Symbol.hasInstance].call(NativeTextarea, input),
                originalConstructorActive: window.HTMLTextAreaElement === NativeTextarea,
                connected: !!input?.isConnected, documentReady: document.readyState };
        };
        window.__PT_INPUT_STATE__ = inputState;
        document.addEventListener('DOMContentLoaded', () => { trace.inputAtDOMContentLoaded = inputState(); }, { once: true });
        const report = (phase, issue) => parentHost.__PARALLEL_TAVERN_V2__?.reportChild(window, id, phase, issue);
        function errorDetails(error, file, line, column) {
            const message = String(error?.message || '');
            const kind = /content security|unsafe-eval|unsafe-inline/i.test(message) ? 'CSP' : /fetch|network|load.*module/i.test(message) ? 'RESOURCE_OR_NETWORK' : /not defined/.test(message) ? 'UNDEFINED_GLOBAL' : /Cannot read|Cannot set|undefined|null/.test(message) ? 'MISSING_VALUE' : /not a function/.test(message) ? 'MISSING_FUNCTION' : 'RUNTIME_ERROR';
            const basename = value => { try { const part = new URL(value, baseURL).pathname.split('/').pop(); return /^[\w.-]+\.(?:m?js|html)$/.test(part) ? part : '(inline)'; } catch { return '(unknown)'; } };
            const frames = [...String(error?.stack || '').matchAll(/((?:https?|tauri|asset):\/\/[^\s)]+?):(\d+):(\d+)/g)].slice(0, 5).map(m => ({ file: basename(m[1]), line: Number(m[2]), column: Number(m[3]) }));
            const inputFailure = message === 'Expected #send_textarea to exist';
            if (inputFailure) trace.inputAtError = inputState();
            // 插件自己的写入保护抛出的错误单独标出，诊断里能分清是被拦下的保存还是宿主真的出错。
            const guarded = /已阻止(副窗口|晚到的|重复)写入/.test(message);
            return { name: String(error?.name || 'Error').slice(0, 60), kind: inputFailure ? 'CHAT_INPUT_MISSING' : guarded ? 'PT_WRITE_BLOCKED' : kind,
                file: file ? basename(file) : null, line: Number(line) || null, column: Number(column) || null, frames };
        }
        report('子页面引导脚本已执行');
        window.addEventListener('error', e => {
            if (e.target?.tagName === 'SCRIPT') report('脚本资源加载失败', { ...errorDetails(null, e.target.src), kind: 'SCRIPT_LOAD_FAILED' });
            else if (e.target !== window) {
                const tag = e.target?.tagName || 'OTHER';
                trace.resourceErrors[tag] = (trace.resourceErrors[tag] || 0) + 1;
            } else if (e.error || e.message) report('子页面执行错误', errorDetails(e.error || { message: e.message }, e.filename, e.lineno, e.colno));
        }, true);
        window.addEventListener('unhandledrejection', e => report('子页面异步错误', errorDetails(e.reason)));
        const originalError = console.error.bind(console);
        console.error = (...args) => {
            const error = args.find(v => v && typeof v === 'object' && typeof v.message === 'string');
            report('子页面记录错误', error ? errorDetails(error) : { kind: 'CONSOLE_ERROR' });
            originalError(...args);
        };
        // Tauri does not consistently inject its JS API into same-origin frames.
        // Public Tauri functions keep their original callback registry in parent.
        const bridgeBytes = trace.bridgeBytes = { arrayBuffers: 0, uint8Arrays: 0 };
        function localizeBinary(value) {
            if (value instanceof ArrayBuffer || value instanceof Uint8Array) return value;
            // Keep IPC and callback ownership in the parent. Only the returned
            // byte value is copied into this realm for TT's instanceof checks.
            try {
                Object.getOwnPropertyDescriptor(ArrayBuffer.prototype, 'byteLength').get.call(value);
                const copy = new Uint8Array(new Uint8Array(value));
                bridgeBytes.arrayBuffers++;
                return copy.buffer;
            } catch {}
            if (ArrayBuffer.isView(value) && Object.prototype.toString.call(value) === '[object Uint8Array]') {
                const copy = new Uint8Array(value);
                bridgeBytes.uint8Arrays++;
                return copy;
            }
            return value;
        }
        if (parentHost.__TAURI__) {
            const api = parentHost.__TAURI__, core = api.core;
            if (typeof core?.invoke === 'function') {
                const childApi = Object.create(api), childCore = Object.create(core);
                Object.defineProperty(childCore, 'invoke', { value: async (...args) => {
                    const writesChat = /^(?:(?:begin|append|finish)_chat_commit|(?:save|write|append|truncate|delete|rename|commit)_(?:character_|group_)?chat(?:_|$))/.test(args[0]);
                    if (writesChat) guardChatWrite();
                    const writeKey = writesChat ? currentChatKey() : null;
                    let writeVersion = writeVersions.get(writeKey) || 0;
                    if (args[0] === 'begin_chat_commit') nativeCommitVersion = { key: writeKey, version: writeVersion };
                    if (args[0] === 'finish_chat_commit' && nativeCommitVersion?.key === writeKey) writeVersion = nativeCommitVersion.version;
                    if (writesChat) trace.chatProtection.pendingWrites++;
                    try {
                        const result = await (core.__ptChildInvoke ? core.__ptChildInvoke(...args) : core.invoke(...args));
                        if (writesChat && /^(?:finish_chat_commit|(?:save|write|commit)_(?:character_|group_)?chat(?:_|$))/.test(args[0])) {
                            if ((writeVersions.get(writeKey) || 0) === writeVersion) failedWrites.delete(writeKey);
                            trace.chatProtection.writeFailed = failedWrites.size > 0;
                            if (args[0] === 'finish_chat_commit') nativeCommitVersion = null;
                        }
                        return localizeBinary(result);
                    } catch (error) {
                        if (writesChat) { failedWrites.add(writeKey); trace.chatProtection.writeFailed = true; }
                        throw error;
                    } finally { if (writesChat) trace.chatProtection.pendingWrites--; }
                }, configurable: true });
                Object.defineProperty(childApi, 'core', { value: childCore, configurable: true });
                window.__TAURI__ = childApi;
            } else window.__TAURI__ = api;
        }
        if (parentHost.__TAURI_INTERNALS__) window.__TAURI_INTERNALS__ = parentHost.__TAURI_INTERNALS__;
        // 新版 TT 的宿主身份只注入顶层页面（window === window.top），副窗口拿不到会在启动时报错卡住。
        // 沿用主页面那份只读对象。
        if (parentHost.__TAURITAVERN_HOST__ && !window.__TAURITAVERN_HOST__) {
            try { Object.defineProperty(window, '__TAURITAVERN_HOST__', { value: parentHost.__TAURITAVERN_HOST__ }); } catch {}
        }
        const originalFetch = window.fetch.bind(window);
        const isTT = !!parentHost.__TAURITAVERN__ || !!parentHost.__TAURI_RUNNING__;
        let localRevision = null;
        // A host extension may wrap our fetch then assign it back. Mark the
        // options (not HTTP headers) so nested wrappers parse settings only once.
        const fetchPass = Symbol('parallel-tavern-fetch-pass');
        const wrapFetch = next => async (input, init = {}) => {
            if (init?.[fetchPass]) return next(input, init);
            init = { ...init, [fetchPass]: true };
            const url = new URL(typeof input === 'string' || input instanceof URL ? String(input) : input.url, baseURL);
            const method = String(init.method || input?.method || 'GET').toUpperCase();
            if (url.origin === new URL(baseURL).origin && method !== 'GET' && /\/api\/chats\/(save|save-metadata|rename|delete)$/.test(url.pathname)) guardChatWrite();
            const chatWrite = url.origin === new URL(baseURL).origin && method !== 'GET' && /\/api\/chats\/(save|save-metadata|rename|delete)$/.test(url.pathname);
            if (chatWrite) init.__ptChildWrite = true;
            let writeKey = chatWrite ? currentChatKey() : null;
            if (chatWrite && typeof init.body === 'string') {
                let payload; try { payload = JSON.parse(init.body); } catch {}
                if (payload?.file_name) writeKey = JSON.stringify([payload.avatar_url || avatar, String(payload.file_name).replace(/\.jsonl$/i, '')]);
                if (payload?.file_name && !parentHost.__PARALLEL_TAVERN_V2__?.ownsChat?.(window, id, payload.avatar_url, payload.file_name)) {
                    trace.chatProtection.blockedWrites++;
                    failedWrites.add(writeKey); trace.chatProtection.writeFailed = true;
                    throw blockedWrite('同一角色的这份聊天已在另一个窗口打开，已阻止重复写入。请保留此窗口的回复，关闭冲突窗口后重试保存。');
                }
            }
            if (url.origin === new URL(baseURL).origin && url.pathname.endsWith('/csrf-token')) {
                const headers = parentHost.SillyTavern?.getContext()?.getRequestHeaders?.();
                const token = headers && new Headers(headers).get('x-csrf-token');
                if (token) return new Response(JSON.stringify({ token }), { headers: { 'Content-Type': 'application/json' } });
            }
            if (url.origin === new URL(baseURL).origin && /\/api\/settings\/(save|patch)$/.test(url.pathname) && method === 'POST') {
                return new Response(JSON.stringify({ result: 'ok', ...(localRevision || {}) }), { headers: { 'Content-Type': 'application/json' } });
            }
            // Only route names and status/timing are retained: never bodies, query
            // strings, headers, API addresses or user filenames.
            let request = null;
            if (!window.__PT_BOOT_DONE__ && url.origin === new URL(baseURL).origin) {
                const match = url.pathname.match(/^\/api\/(settings|secrets|extensions|presets|characters|backgrounds|avatars|tokenizers|worldinfo|chats|users)\/([a-z-]+)$/);
                const route = match ? `/api/${match[1]}/${match[2]}` : ['/version','/csrf-token'].includes(url.pathname) ? url.pathname : '(other local resource)';
                if (route !== '(other local resource)' && trace.requests.length >= 80) { const i = trace.requests.findIndex(r => r.state !== 'pending'); if (i >= 0) trace.requests.splice(i, 1); }
                if (route !== '(other local resource)' && trace.requests.length < 80) { request = { route, state: 'pending', started: Date.now() }; trace.requests.push(request); }
            }
            let response;
            const writeVersion = writeVersions.get(writeKey) || 0;
            if (chatWrite) trace.chatProtection.pendingWrites++;
            try {
                response = await next(input, init);
                if (chatWrite) {
                    if (!response.ok) failedWrites.add(writeKey);
                    else if (/\/api\/chats\/save$/.test(url.pathname) && (writeVersions.get(writeKey) || 0) === writeVersion) failedWrites.delete(writeKey);
                    trace.chatProtection.writeFailed = failedWrites.size > 0;
                }
                if (request) { request.state = 'responded'; request.status = response.status; request.elapsedMs = Date.now() - request.started; }
            }
            catch (error) { if (chatWrite) { failedWrites.add(writeKey); trace.chatProtection.writeFailed = true; } if (request) { request.state = 'rejected'; request.elapsedMs = Date.now() - request.started; } throw error; }
            finally { if (chatWrite) trace.chatProtection.pendingWrites--; }
            if (url.origin === new URL(baseURL).origin && url.pathname.endsWith('/api/settings/get') && response.ok) {
                const payload = await response.clone().json();
                if (payload.hash_algorithm && payload.settings_hash) localRevision = { hash_algorithm: payload.hash_algorithm, settings_hash: payload.settings_hash };
                else if (payload.tauritavern_settings_revision) localRevision = payload.tauritavern_settings_revision;
                if (typeof payload.settings === 'string') {
                    const settings = JSON.parse(payload.settings);
                    // Open the verified target explicitly after APP_READY, rather
                    // than letting startup silently load/create a stale chat.
                    settings.active_character = null; settings.active_group = null;
                    payload.settings = JSON.stringify(settings);
                    return new Response(JSON.stringify(payload), { status: response.status, headers: { 'Content-Type': 'application/json' } });
                }
            }
            return response;
        };
        // Keep settings isolation when the host installs its supported fetch patch.
        let settingsFetch = wrapFetch(isTT ? parentHost.fetch.bind(parentHost) : originalFetch);
        Object.defineProperty(window, 'fetch', { configurable: true, get: () => settingsFetch, set: next => { if (next !== settingsFetch) settingsFetch = wrapFetch(next); } });
        const timer = setInterval(() => {
            if (!window.SillyTavern?.getContext) return;
            if (parentHost.__PARALLEL_TAVERN_V2__?.attachChild(window, id)) clearInterval(timer);
        }, 50);
        window.addEventListener('pagehide', () => clearInterval(timer), { once: true });
    }

    async function openCharacter(avatar, chatName = null) {
        if (!enabled || disposed) return;
        const character = ctx(host).characters.find(c => c?.avatar === avatar);
        if (!character) return notify('主页面没有找到这个角色，请先刷新角色列表。');
        const targetChat = chatFile(chatName);
        for (const s of sessions.values()) {
            identity(s);
            if ((s.avatar || s.targetAvatar) === avatar && (!targetChat || (s.chatId || s.targetChat || null) === targetChat)) { setActive(s.id); return; }
        }
        if (sessions.size >= MAX_SESSIONS) {
            panelOpen = true; pickerOpen = false; render();
            return notify('最多保留 3 个会话。请先关闭一个已结束的子会话，再打开其他角色。');
        }
        // 允许连续添加：新卡先占位，等前一个副窗口启动完再开始启动（避免同时启动导致内存峰值和弹窗冲突）。
        const queued = [...sessions.values()].some(s => s.id !== 'main' && !s.ready && !s.error);
        const id = `session-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
        if (bookIsolation) requestedSession = id;
        const s = { id, win: null, frame: null, ready: false, busy: false, status: '正在载入…', title: character.name, avatar: null, targetAvatar: avatar, targetChat, cleanups: [] };
        // Reserve before awaiting, so fast double clicks cannot create duplicates.
        sessions.set(id, s); panelOpen = true; pickerOpen = false; render();
        if (queued) notify(`卡${[...sessions.keys()].indexOf(id) + 1}「${character.name}」已加入，前一个窗口启动完会自动开始加载。`);
        recordPageStage('开始打开副窗口');
        try {
            s.phase = '确认已有聊天记录';
            const historyResponse = await host.fetch(new URL('api/characters/chats', host.location.href).href, {
                method: 'POST', headers: ctx(host).getRequestHeaders(), body: JSON.stringify({ avatar_url: avatar, ch_name: character.name }),
            });
            if (disposed || sessions.get(id) !== s) return;
            if (!historyResponse.ok) throw new Error('无法确认历史聊天，已停止打开副窗口，以免误建新档。');
            const history = await historyResponse.json();
            if (disposed || sessions.get(id) !== s) return;
            // 角色还没有任何聊天文件时，酒馆返回 { error: true }（原生前端按空列表处理）。
            // 用宿主统计的聊天大小和最后聊天时间核对，确实没有聊天才按新聊天打开；否则仍停止，以免误建新档。
            const noChats = isEmptyHistory(history, character);
            if (!noChats && (!history || typeof history !== 'object' || history.error)) throw new Error('聊天列表读取失败（该角色已有聊天记录），已停止打开副窗口，以免误建新档。请稍后重试。');
            const entries = noChats ? [] : Object.values(history);
            const chats = entries.filter(c => c && typeof c.file_name === 'string');
            if (entries.length !== chats.length) throw new Error('无法识别聊天列表，已停止打开，未创建新档。');
            const fileName = c => c.file_name.replace(/\.jsonl$/i, '');
            if (targetChat && !chats.some(c => fileName(c) === targetChat)) throw new Error('指定聊天已不在历史列表中，已停止打开，未创建新档。');
            const times = new Map(chats.map(c => [c, historyTime(c)]));
            const latest = [...chats].sort((a, b) => times.get(b) - times.get(a));
            // “最近聊天”优先用宿主记录的当前聊天（文件名只是创建时间），找不到再按时间。
            const preferred = String(character.chat || '').replace(/\.jsonl$/i, '');
            const chosen = targetChat ? chats.find(c => fileName(c) === targetChat)
                : (preferred && chats.find(c => fileName(c) === preferred)) || latest[0];
            s.targetChat = chosen ? fileName(chosen) : null;
            s.existingHistory = !!chosen;
            s.expectedMessages = Number(chosen?.chat_items) || 0;
            // 前面还有副窗口在启动时排队等待（加载失败或被关闭的不算）。
            const booting = () => [...sessions.values()].some(o => o !== s && o.id !== 'main' && o.frame && !o.ready && !o.error);
            if (booting()) {
                s.phase = '排队等待前一个窗口启动'; s.status = '排队中…'; queueRender();
                while (booting()) {
                    await new Promise(r => host.setTimeout(r, 300));
                    if (disposed || sessions.get(id) !== s) return;
                }
                s.status = '正在载入…'; queueRender();
            }
            s.phase = '读取宿主 HTML';
            recordPageStage('读取副窗口页面');
            const html = await loadHTML();
            s.phase = 'HTML 已读取，准备子页面';
            if (!sessions.has(id) || disposed) return;
            const parsed = new host.DOMParser().parseFromString(html, 'text/html');
            s.sourceInput = { count: parsed.querySelectorAll('#send_textarea').length,
                tag: parsed.querySelector('#send_textarea')?.tagName || null };
            if (s.sourceInput.count !== 1 || s.sourceInput.tag !== 'TEXTAREA') {
                appHTML = null;
                throw new Error('读取的宿主页面缺少唯一的聊天输入框，已停止启动副窗口。请复制诊断。');
            }
            parsed.querySelectorAll('base').forEach(n => n.remove());
            const base = parsed.createElement('base'); base.href = host.location.href;
            const bootstrap = parsed.createElement('script');
            bootstrap.textContent = `(${childPrelude.toString()})(${JSON.stringify(id)},${JSON.stringify(avatar)},${JSON.stringify(host.location.href)},${s.existingHistory},${bookIsolation || host.__PT_EXTENSION_CONFIG__?.isolateChildParent !== false});`.replace(/<\/script/gi, '<\\/script');
            parsed.head.prepend(bootstrap); parsed.head.prepend(base);
            const frame = element('iframe', 'pt-frame pt-hidden'); frame.title = `并行角色：${character.name}`;
            frame.name = `pt-${id}`; frame.id = `pt-frame-${id}`;
            frame.dataset.ttMobileSurface = 'viewport-host'; frame.setAttribute('aria-hidden', 'true');
            s.frame = frame;
            s.cleanups.push(() => frame.contentWindow?.__PT_SETTINGS_DISPOSE__?.());
            shell.append(frame);
            recordPageStage('初始化副窗口');
            layoutSessions(); sessionSizer?.observe(frame);
            // Unlike srcdoc, document.open() from the host realm gives this
            // document the actual app URL. TT and ST use location.origin/href.
            // Only the HTML fetched from this user's own host is evaluated.
            const writer = doc.createElement('script');
            const pageHTML = '<!DOCTYPE html>\n' + parsed.documentElement.outerHTML;
            // Only the child document boot requires a script in the host realm.
            // The launcher and script button no longer depend on inline injection.
            writer.textContent = `{
                const f = document.getElementById(${JSON.stringify(frame.id)});
                f.contentDocument.open();
                f.contentDocument.write(${JSON.stringify(pageHTML)});
                f.contentDocument.close();
                f.dataset.ptBootWritten = 'yes';
            }`;
            doc.head.append(writer); writer.remove();
            recordPageStage('副窗口页面已写入');
            if (frame.dataset.ptBootWritten !== 'yes') throw new Error('宿主阻止了子会话启动脚本。并行面板可用，但此环境暂不能打开并行会话。');
            // 副窗口自行重载后是没有引导脚本保护的原生页面：标记失败并释放。
            // iframe 的 WindowProxy 跨导航保持不变，因此以引导标记判断，而非比较 contentWindow。
            const reloaded = () => {
                if (disposed || sessions.get(id) !== s || s.released) return;
                let marked = false;
                try { marked = frame.contentWindow?.__PT_CHILD_ID__ === id && (!s.win || frame.contentWindow === s.win); } catch {}
                if (!marked) markReloaded(s);
            };
            frame.addEventListener('load', reloaded);
            s.cleanups.push(() => frame.removeEventListener('load', reloaded));
            // 更早的信号：旧文档 pagehide 时新页面尚未执行脚本，立即释放可阻止原生页面启动。
            // 关闭/释放/卸载时 frame 已断开或已标记，不会误判。
            const childWin = frame.contentWindow;
            const leaving = () => host.setTimeout(() => { if (frame.isConnected) reloaded(); }, 0);
            try { childWin.addEventListener('pagehide', leaving); } catch {}
            s.cleanups.push(() => { try { childWin.removeEventListener('pagehide', leaving); } catch {} });
            const watch = host.setInterval(() => {
                if (s.ready || s.released || !sessions.has(id) || disposed) { host.clearInterval(watch); return; }
                try { attachChild(frame.contentWindow, id); revealStartupPopup(s); } catch {}
            }, 250);
            s.cleanups.push(() => host.clearInterval(watch));
            armLoadWarning(s);
        } catch (error) {
            if (disposed || sessions.get(id) !== s) return;
            recordPageStage('副窗口加载失败');
            failSession(s, shortError(error));
        }
    }

    // 失败的副窗口：卡片保留（显示错误，可关闭），释放 iframe 腾出名额和内存，不再视为可写。
    // 仍有未保存/保存中的写入时保留窗口，以免丢失回复。
    function failSession(s, message, status = '加载失败') {
        if (disposed || sessions.get(s.id) !== s) return;
        host.clearTimeout(s.timeout);
        s.ready = false; s.opening = false; s.needsConfirmation = false; s.lastStartupPopup = null; s.busy = false;
        s.status = status; s.error = message;
        const protection = saveProtection(s);
        if (s.frame && !(protection?.writeFailed || protection?.pendingWrites > 0)) {
            s.released = true;
            // 延后移除：失败可能在子页面自己的调用栈里上报。
            host.setTimeout(() => releaseFrame(s), 0);
        }
        if (activeId === s.id) setActive('main');
        queueRender(); notify(message);
    }
    function releaseFrame(s) {
        for (const clean of s.cleanups.splice(0)) { try { clean(); } catch {} }
        const frame = s.frame; s.frame = null; s.win = null;
        if (frame) { sessionSizer?.unobserve(frame); frame.remove(); }
        if (!disposed) queueRender();
    }
    function markReloaded(s) {
        s.phase = '副窗口被重载';
        failSession(s, '窗口已重载，请关闭后重新打开', '窗口已重载');
    }
    function armLoadWarning(s) {
        host.clearTimeout(s.timeout);
        const pending = () => !disposed && sessions.get(s.id) === s && !s.ready && !s.error && !s.needsConfirmation;
        s.timeout = host.setTimeout(() => {
            if (!pending()) return;
            s.status = '加载较慢，仍在等待'; queueRender();
            // 超过 120 秒仍未就绪：判定失败并释放窗口，让排队的卡继续加载。
            s.timeout = host.setTimeout(() => {
                if (pending()) { s.phase = '加载超时'; failSession(s, '加载超时（超过 120 秒），已释放此窗口。请关闭此卡后重新打开。', '加载超时'); }
            }, 60000);
        }, 60000);
    }
    function revealStartupPopup(s) {
        if (s.ready || s.error) return;
        const w = s.frame?.contentWindow;
        if (!w) return;
        // Display native dialogs for the user to decide; never click approval.
        const popup = w.document.querySelector('dialog[open]');
        if (popup) {
            if (!s.needsConfirmation) s.beforePopupPhase = s.phase;
            s.needsConfirmation = true; s.win = w;
            s.phase = '等待用户处理宿主弹窗'; s.status = '等待确认';
            host.clearTimeout(s.timeout);
            if (s.lastStartupPopup !== popup) {
                s.lastStartupPopup = popup;
                setActive(s.id);
            }
        } else if (s.needsConfirmation) {
            s.needsConfirmation = false; s.lastStartupPopup = null;
            s.phase = s.beforePopupPhase || '继续加载角色'; s.status = '正在载入…';
            armLoadWarning(s); queueRender();
        }
    }

    function attachChild(w, id) {
        const s = sessions.get(id);
        if (!s || s.frame?.contentWindow !== w) return false;
        if (s.attached) return true;
        if (!w.SillyTavern?.getContext) return false;
        try {
            const c = ctx(w), events = c.eventTypes || c.event_types;
            if (!c.eventSource?.on || !events || typeof c.selectCharacterById !== 'function') return false;
            s.win = w; s.phase = '已找到聊天上下文，等待 APP_READY';
            const ready = () => {
                if (s.opening || s.ready || disposed || sessions.get(id) !== s) return;
                s.opening = true;
                s.appReadyReceived = true;
                if (!s.error) s.status = '正在打开角色…';
                // Keep request diagnostics running through target chat loading.
                s.phase = 'APP_READY 已触发，正在打开目标角色';
                // Don't block native APP_READY dispatch with character navigation.
                host.setTimeout(async () => {
                    if (!sessions.has(id) || disposed || s.ready) return;
                    try {
                        const latest = ctx(w);
                        if (bookIsolation && !independentBook(s)) throw new Error('此页面未载入独立的柏宝书，原聊天仍在运行。请检查柏宝书是否允许在副窗口加载。');
                        if (typeof latest.selectCharacterById !== 'function') throw new Error('当前版本缺少 selectCharacterById 接口');
                        const index = latest.characters.findIndex(c => c?.avatar === s.targetAvatar);
                        if (index < 0) throw new Error('子会话未找到目标角色');
                        // Older hosts ignore the chatFile option and read this
                        // field before loading the character's full card.
                        if (s.targetChat) latest.characters[index].chat = s.targetChat;
                        await latest.selectCharacterById(index, s.targetChat ? { chatFile: s.targetChat } : {});
                        if (disposed || sessions.get(id) !== s) return;
                        const loaded = ctx(w);
                        if (loaded.characters[loaded.characterId]?.avatar !== s.targetAvatar) throw new Error('目标角色未成功打开，已保留原会话');
                        if (s.targetChat) {
                            const current = chatFile(loaded.chatId || loaded.getCurrentChatId?.());
                            if (current !== s.targetChat) {
                                if (typeof loaded.openCharacterChat !== 'function') throw new Error('宿主缺少打开指定聊天记录的接口');
                                await loaded.openCharacterChat(s.targetChat);
                            }
                            const verified = ctx(w);
                            if (chatFile(verified.chatId || verified.getCurrentChatId?.()) !== s.targetChat) throw new Error('目标聊天记录未成功打开，请重试');
                        }
                        if (!sessions.has(id) || disposed) return;
                        if (s.existingHistory) {
                            const verified = ctx(w);
                            // 加载期间其他扩展（如在 CHAT_CHANGED 里存元数据）的写入已被拦下，没写进文件；
                            // 只要目标聊天完整载入就继续，内存里的改动会随下一次正常保存写入。
                            s.blockedBootWrites = w.__PT_BOOT_TRACE__?.chatProtection?.blockedWrites || 0;
                            if (!Array.isArray(verified.chat) || verified.chat.length === 0 || (s.expectedMessages > 2 && verified.chat.length < 2)) {
                                throw new Error('已有聊天未完整载入，已保持写入保护，未允许空白对话覆盖历史。请复制诊断。');
                            }
                        }
                        w.__PT_CHAT_WRITE_READY__ = true;
                        if (w.__PT_BOOT_TRACE__?.chatProtection) w.__PT_BOOT_TRACE__.chatProtection.verified = true;
                        w.__PT_BOOT_DONE__ = true;
                        s.needsConfirmation = false; s.lastStartupPopup = null;
                        s.ready = true; s.phase = '就绪'; s.status = '待命'; s.error = null;
                        host.clearTimeout(s.timeout); attachSession(s);
                        await s.profile?.ready;
                        if (!sessions.has(id) || disposed) return;
                        identity(s);
                        // 隔离模式打开新聊天后自动切入；加载期间另选了聊天就不抢回焦点。
                        if (activeId === id || (bookIsolation && requestedSession === id)) setActive(id);
                        else { queueRender(); notify(`卡${[...sessions.keys()].indexOf(id) + 1}「${s.title}」已就绪，点卡片即可切换。`); }
                        recordPageStage('副窗口就绪');
                    } catch (error) { if (disposed || sessions.get(id) !== s) return; s.phase = '目标聊天读取失败'; failSession(s, shortError(error)); }
                }, 0);
            };
            on(c.eventSource, events.APP_INITIALIZED || 'app_initialized', () => { s.appInitializedReceived = true; s.phase = 'APP_INITIALIZED 已触发，等待启动收尾'; }, s);
            on(c.eventSource, events.APP_READY || 'app_ready', ready, s);
            s.attached = true; return true;
        } catch { s.phase = '聊天上下文尚未可用，等待重试'; return false; }
    }

    function reportChild(w, id, phase, issue) {
        const s = sessions.get(id);
        if (!s || s.frame?.contentWindow !== w) return;
        if (!issue) s.phase = String(phase).slice(0, 100);
        else {
            s.lastErrorPhase = String(phase).slice(0, 100);
            s.issues ||= [];
            if (s.issues.length < 15) s.issues.push(typeof issue === 'object' ? JSON.parse(JSON.stringify(issue)) : String(issue).slice(0, 100));
            if (!s.ready && !s.error && issue?.kind === 'CHAT_INPUT_MISSING') {
                s.phase = '输入框初始化失败';
                failSession(s, 'TT 初始化时未找到有效聊天输入框。请复制诊断，无需再等 60 秒。');
            }
        }
    }
    function childState(s) {
        try {
            const w = s.frame?.contentWindow;
            if (!w) return null;
            const rect = s.frame.getBoundingClientRect();
            const computed = host.getComputedStyle(s.frame);
            return { documentReady: w.document.readyState, prelude: !!w.__PT_CHILD_ID__, tauriBridge: !!w.__TAURI__?.core?.invoke,
                hostABI: !!w.__TAURITAVERN__, sillyTavern: !!w.SillyTavern?.getContext,
                scriptCount: w.document.scripts.length, originMatches: w.location.origin === host.location.origin,
                input: w.__PT_INPUT_STATE__?.() || null,
                boot: w.__PT_BOOT_TRACE__ ? { parentIsolated: w.__PT_BOOT_TRACE__.parentIsolated ?? null, resourceErrors: w.__PT_BOOT_TRACE__.resourceErrors,
                    bridgeBytes: w.__PT_BOOT_TRACE__.bridgeBytes || null,
                    chatProtection: w.__PT_BOOT_TRACE__.chatProtection || null,
                    inputCompat: w.__PT_BOOT_TRACE__.inputCompat || null,
                    inputAtDOMContentLoaded: w.__PT_BOOT_TRACE__.inputAtDOMContentLoaded || null,
                    inputAtError: w.__PT_BOOT_TRACE__.inputAtError || null,
                    requests: w.__PT_BOOT_TRACE__.requests.map(r => ({ route: r.route, state: r.state, status: r.status ?? null, elapsedMs: r.elapsedMs ?? Date.now() - r.started })) } : null,
                view: { width: Math.round(rect.width), height: Math.round(rect.height), display: computed.display,
                    visibility: computed.visibility, hiddenClass: s.frame.classList.contains('pt-hidden'), inert: s.frame.inert,
                    containerWidth: Math.round(shell.getBoundingClientRect().width), containerHeight: Math.round(shell.getBoundingClientRect().height),
                    viewportWidth: Math.round(host.visualViewport?.width || host.innerWidth), viewportHeight: Math.round(host.visualViewport?.height || host.innerHeight) } };
        } catch { return { accessible: false }; }
    }
    function diagnostics() {
        return {
            script: 'Parallel Tavern', version: VERSION,
            host: host.__TAURITAVERN__ || host.__TAURI_RUNNING__ ? 'TauriTavern' : 'SillyTavern / browser',
            platformABI: host.__TAURITAVERN__?.abiVersion ?? null,
            startupTiming: { ...startupTiming },
            iosFixedLayer: iosBrowser, previousPageStage,
            launcherVisible, enabled, appReady, activeSession: activeId, lastAction, bookIsolation,
            sessions: [...sessions.values()].map(s => ({ id: s.id, ready: s.ready, busy: isBusy(s), generating: isGenerating(s), saving: isSaving(s), generationEventActive: !!s.busy, nativeGenerating: s.win?.__PT_CORE__?.is_send_press === true, status: s.status, error: s.error || null, hasCore: !!s.win?.__PT_CORE__, needsConfirmation: !!s.needsConfirmation, attached: !!s.attached, appInitializedReceived: !!s.appInitializedReceived, appReadyReceived: !!s.appReadyReceived, phase: s.phase || null, lastErrorPhase: s.lastErrorPhase || null, blockedBootWrites: s.blockedBootWrites || 0,sourceInput: s.sourceInput || null, issues: s.issues || [], child: childState(s) })),
            // Deliberately exclude prompts, messages, names, URLs and credentials.
            userAgent: host.navigator.userAgent,
        };
    }
    async function exportDiagnostics() {
        const text = JSON.stringify(diagnostics(), null, 2);
        pickerOpen = true; panelOpen = true; picker.replaceChildren();
        const row = element('div', 'pt-row');
        row.append(element('span', 'pt-heading', '诊断信息'), button('返回', () => { pickerOpen = false; render(); }));
        const status = element('p', 'pt-muted', '正在复制到剪贴板…');
        const area = element('textarea'); area.id = 'pt-diagnostic-text'; area.readOnly = true; area.value = text;
        area.setAttribute('aria-label', '可手动复制的诊断信息');
        area.style.cssText = 'box-sizing:border-box;width:calc(100% - 40px);height:220px;background:#f5f0ee;color:#61505a;border:1px solid #e0d4d8;border-radius:12px;padding:10px;font:12px/1.5 monospace;user-select:text';
        const copy = async () => {
            try {
                if (!host.navigator.clipboard?.writeText) throw new Error('clipboard unavailable');
                await host.navigator.clipboard.writeText(text);
                status.textContent = '已复制到剪贴板，可以直接粘贴发给我。';
            } catch {
                area.focus(); area.select();
                let ok = false; try { ok = doc.execCommand('copy'); } catch {}
                status.textContent = ok ? '已复制到剪贴板，可以直接粘贴发给我。' : '自动复制未成功。请在下方长按全选复制，或按 Ctrl+C。';
            }
        };
        picker.append(row, status, area, button('再次复制', copy));
        render(); await copy();
    }
    function dispose() {
        if ([...sessions.values()].some(isBusy)) { notify('会话仍在生成、保存或保存失败，请完成保存后再卸载。'); return false; }
        disposed = true;
        for (const s of sessions.values()) { host.clearTimeout(s.timeout); for (const clean of s.cleanups) clean(); s.frame?.remove(); }
        for (const clean of teardown) clean();
        host.clearTimeout(toastTimer);
        for (const e of [style, shell, launcher, panel, picker, toast, completionBadge]) e.remove();
        delete host[KEY]; return true;
    }
    host[KEY] = {
        version: VERSION, owner, claim: token => { host[KEY].owner = token; disposeRequested = false; },
        show: () => {
            recordPageStage('打开悬浮面板');
            expandLauncher();
            // QR is also a recovery entrance for stale/offscreen mobile coordinates.
            for (const node of [launcher, panel]) {
                delete node.dataset.ptDragged;
                for (const property of ['top', 'left', 'right', 'bottom', 'max-height', 'max-width']) node.style.removeProperty(property);
            }
            panelOpen = true; render(); keepFloatingVisible();
            host.requestAnimationFrame(() => {
                if (disposed || !panelOpen) return;
                if (panel.getBoundingClientRect().height < 20 || launcher.getBoundingClientRect().width < 20) {
                    for (const node of [launcher, panel]) { node.dataset.ptFixedFallback = 'true'; node.removeAttribute('popover'); setFloating(node, true); }
                    keepFloatingVisible();
                    if (panel.getBoundingClientRect().height < 20) host.alert(`并行对话 v${VERSION}：脚本已启动，但手机界面被隐藏。请反馈 TT 版本和手机系统。\n${host.navigator.userAgent}`);
                }
            });
        }, attachChild, reportChild, diagnostics, dispose,
        mode: 'multi-window',
        blockedWrite: (w, id, message) => {
            const s = sessions.get(id);
            if (disposed || !s || s.released || s.win !== w || !s.ready) return;
            identity(s);
            const other = chatConflict(s);
            s.blockedWrite = `保存被拦下：${other ? `这份聊天同时在${sessionName(other)}中打开` : String(message).slice(0, 120)}。不要刷新页面，回复仍在此窗口里；${other ? `请让${sessionName(other)}切到别的聊天或关闭它，` : ''}然后在会话操作中点「重试原生保存」。`;
            queueRender();
            // 一次回复会连续触发几次保存，提示只弹一次。
            if (Date.now() - (s.blockedWriteNotified || 0) > 15000) { s.blockedWriteNotified = Date.now(); notify(`${sessionName(s)}：${s.blockedWrite}`); }
        },
        ownsChild: (w, id) => !disposed && !sessions.get(id)?.released && sessions.get(id)?.win === w && sessions.get(id)?.frame?.contentWindow === w,
        ownsChat: (w, id, avatar, chat) => {
            const session = sessions.get(id);
            if (disposed || session?.released || session?.win !== w) return false;
            const ownerAvatar = avatar || session.avatar || session.targetAvatar;
            return ![...sessions.values()].some(other => {
                if (other === session || other.released) return false;
                identity(other);
                return (other.avatar || other.targetAvatar) === ownerAvatar && (other.chatId || other.targetChat) === String(chat).replace(/\.jsonl$/i, '');
            });
        },
        canReload: () => [...sessions.values()].every(s => {
            // 已失败且没有待保存内容的卡不再阻止刷新。
            if (s.error && !s.ready && !isBusy(s)) return true;
            if (!s.ready || isBusy(s) || s.profile?.blocked) return false;
            try { return !s.win?.document.querySelector('#send_textarea')?.value; } catch { return false; }
        }),
        setNightMode,
        getActiveWindow: () => sessions.get(activeId)?.win || host,
        setLauncherVisible: value => {
            launcherVisible = value !== false;
            if (!launcherVisible) { panelOpen = false; pickerOpen = false; }
            render();
        },
        requestDispose: () => {
            disposeRequested = true;
            if (![...sessions.values()].some(isBusy)) dispose();
            else notify('脚本已停用，将在现有生成结束后移除并行界面。');
        },
    };
    // Observe the main native page too: saveChat may swallow transport errors.
    // Child-bridged requests are explicitly tagged and remain child-owned.
    const mainWriteState = main.writeProtection = { pendingWrites: 0, writeFailed: false };
    const mainFailedWrites = new Set(), mainWriteVersions = new Map();
    const mainChatKey = () => {
        const c = ctx(host);
        return JSON.stringify([c.characters[c.characterId]?.avatar, String(c.chatId || c.getCurrentChatId?.() || '').replace(/\.jsonl$/i, '')]);
    };
    const oldDirtyMarker = host.__PT_MARK_CHAT_DIRTY__;
    host.__PT_MARK_CHAT_DIRTY__ = () => {
        const key = mainChatKey(); mainWriteVersions.set(key, (mainWriteVersions.get(key) || 0) + 1);
        mainFailedWrites.add(key); mainWriteState.writeFailed = true;
    };
    // 保存若走了未被观察的路径，保护可能一直不解除：由用户确认后手动解除，仅针对当前回复版本。
    function releaseMainProtection() {
        if (!mainWriteState.writeFailed || mainWriteState.pendingWrites) return;
        const snapshot = JSON.stringify([...mainWriteVersions]);
        if (!host.confirm('只有在你已确认主页面聊天已经保存（例如刷新聊天后最新回复仍在）时才解除。\n解除后可以退出并行或刷新页面；若实际未保存，最新回复可能丢失。\n之后的新回复仍会重新受保护。确定解除？')) return;
        if (mainWriteState.pendingWrites || JSON.stringify([...mainWriteVersions]) !== snapshot) return notify('期间又有新的回复或保存，请稍后再确认。');
        mainFailedWrites.clear(); mainWriteState.writeFailed = false;
        notify('已解除主页面的保存保护。'); render();
    }
    const originalMainFetch = host.fetch;
    const observedMainFetch = async (input, init = {}) => {
        const url = new URL(typeof input === 'string' || input instanceof host.URL ? String(input) : input.url, host.location.href);
        const method = String(init.method || input?.method || 'GET').toUpperCase();
        const chatWrite = !disposed && !init.__ptChildWrite && url.origin === host.location.origin && method !== 'GET' && /\/api\/chats\/(save|save-metadata|rename|delete)$/.test(url.pathname);
        if (!chatWrite) return originalMainFetch.call(host, input, init);
        let key = mainChatKey();
        if (typeof init.body === 'string') {
            let payload; try { payload = JSON.parse(init.body); } catch {}
            if (payload?.file_name) key = JSON.stringify([payload.avatar_url || ctx(host).characters[ctx(host).characterId]?.avatar, String(payload.file_name).replace(/\.jsonl$/i, '')]);
            // 主页面重命名/删除的聊天正被某个副窗口使用时阻止；主页面自己的保存不受影响。
            if (/\/(rename|delete)$/.test(url.pathname) && payload) {
                const strip = name => String(name || '').replace(/\.jsonl$/i, '');
                const avatar = payload.avatar_url || ctx(host).characters[ctx(host).characterId]?.avatar;
                const target = strip(payload.original_file || payload.chatfile || payload.file_name);
                const mainOwn = JSON.parse(mainChatKey());
                const inChild = target && avatar && !(mainOwn[0] === avatar && mainOwn[1] === target) && [...sessions.values()].some(other => {
                    if (other === main || other.released) return false;
                    identity(other);
                    return (other.avatar || other.targetAvatar) === avatar && (other.chatId || other.targetChat) === target;
                });
                if (inChild) {
                    const message = '这份聊天正在并行副窗口中打开，已阻止重命名/删除。请先关闭那个副窗口。';
                    notify(message); throw new Error(message);
                }
            }
        }
        const version = mainWriteVersions.get(key) || 0;
        mainWriteState.pendingWrites++;
        try {
            const response = await originalMainFetch.call(host, input, init);
            if (!response.ok) mainFailedWrites.add(key);
            else if (/\/api\/chats\/save$/.test(url.pathname) && (mainWriteVersions.get(key) || 0) === version) mainFailedWrites.delete(key);
            mainWriteState.writeFailed = mainFailedWrites.size > 0;
            return response;
        } catch (error) { mainFailedWrites.add(key); mainWriteState.writeFailed = true; throw error; }
        finally { mainWriteState.pendingWrites--; }
    };
    host.fetch = observedMainFetch;
    const originalMainApi = host.__TAURI__;
    let observedMainApi;
    if (typeof originalMainApi?.core?.invoke === 'function') {
        const originalCore = originalMainApi.core;
        const originalInvoke = (...args) => originalCore.invoke(...args);
        const observedCore = Object.create(originalCore);
        let commitVersion;
        Object.defineProperty(observedCore, '__ptChildInvoke', { value: originalInvoke });
        Object.defineProperty(observedCore, 'invoke', { value: async (...args) => {
            const write = !disposed && /^(?:(?:begin|append|finish)_chat_commit|(?:save|write|append|truncate|delete|rename|commit)_(?:character_|group_)?chat(?:_|$))/.test(args[0]);
            if (!write) return originalInvoke(...args);
            const key = mainChatKey();
            let version = mainWriteVersions.get(key) || 0;
            if (args[0] === 'begin_chat_commit') commitVersion = { key, version };
            if (args[0] === 'finish_chat_commit' && commitVersion?.key === key) version = commitVersion.version;
            mainWriteState.pendingWrites++;
            try {
                const result = await originalInvoke(...args);
                if (/^(?:finish_chat_commit|(?:save|write|commit)_(?:character_|group_)?chat(?:_|$))/.test(args[0])) {
                    if ((mainWriteVersions.get(key) || 0) === version) mainFailedWrites.delete(key);
                    if (args[0] === 'finish_chat_commit') commitVersion = null;
                }
                mainWriteState.writeFailed = mainFailedWrites.size > 0;
                return result;
            } catch (error) { mainFailedWrites.add(key); mainWriteState.writeFailed = true; throw error; }
            finally { mainWriteState.pendingWrites--; }
        } });
        observedMainApi = Object.create(originalMainApi);
        Object.defineProperty(observedMainApi, 'core', { value: observedCore });
        host.__TAURI__ = observedMainApi;
    }
    teardown.push(() => {
        if (host.fetch === observedMainFetch) host.fetch = originalMainFetch;
        if (observedMainApi && host.__TAURI__ === observedMainApi) host.__TAURI__ = originalMainApi;
        if (oldDirtyMarker === undefined) delete host.__PT_MARK_CHAT_DIRTY__;
        else host.__PT_MARK_CHAT_DIRTY__ = oldDirtyMarker;
    });
    attachSession(main);
    const events = ctx(host).eventTypes || ctx(host).event_types;
    on(ctx(host).eventSource, events.APP_READY || 'app_ready', () => { appReady = true; queueRender(); }, main);
    // 脚本可能在 APP_READY 之后才启动：角色已载入（或已打开聊天）即视为就绪。
    // 只看 #send_textarea 不够——它在静态 HTML 里就存在。
    try {
        const c = ctx(host);
        if ((Array.isArray(c.characters) && c.characters.length > 0) || (doc.getElementById('send_textarea') && (c.chatId || c.getCurrentChatId?.()))) appReady = true;
    } catch {}
    const refresh = host.setInterval(() => {
        if (disposeRequested && ![...sessions.values()].some(isBusy)) { dispose(); return; }
        refreshLiveStatus();
    }, 1000);
    teardown.push(() => host.clearInterval(refresh));
    const unload = event => {
        if (!host[KEY]?.canReload?.()) { event.preventDefault(); event.returnValue = ''; }
    };
    host.addEventListener('beforeunload', unload);
    const leaving = () => { try { host.sessionStorage.setItem('parallel-tavern.last-stage', JSON.stringify({ ...currentPageStage, pageExitObserved: true })); } catch {} };
    host.addEventListener('pagehide', leaving, true);
    teardown.push(() => host.removeEventListener('pagehide', leaving, true));
    teardown.push(() => host.removeEventListener('beforeunload', unload));
    render();
    }
})();
