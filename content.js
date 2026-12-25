'use strict';

(() => {
  if (window.__X_POWER_TOOLS_LOADED__) return;
  window.__X_POWER_TOOLS_LOADED__ = true;

  const STORE = { archive: 'xpt_archive', accounts: 'xpt_accounts', downloadHistory: 'xpt_download_history_v220' };
  const pageVideoCache = new Map();
  const pendingPageVideoRequests = new Map();
  const pageProfileCache = new Map();
  const pendingPageProfileRequests = new Map();
  let pendingVideoContext = null;
  let downloadRefreshTimer = null;
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

  let overlayHost = null;
  let overlayRoot = null;
  let popover = null;
  let popoverBody = null;
  let toastNode = null;
  let toastTimer = null;
  let activePanelTab = 'tools';
  let lastSearchResults = [];
  let editingHandle = null;
  let activeTranslationToken = 0;
  let mediaHoverHost = null;
  let mediaHoverButton = null;
  let hoveredMediaInfo = null;
  let mediaHoverHideTimer = null;

  const ICONS = {
    save: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3.8h12a1 1 0 0 1 1 1v15.4l-7-4.1-7 4.1V4.8a1 1 0 0 1 1-1Z"/></svg>',
    copy: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="11" height="12" rx="2"/><path d="M16 8V5.8A1.8 1.8 0 0 0 14.2 4H6.8A1.8 1.8 0 0 0 5 5.8v10.4A1.8 1.8 0 0 0 6.8 18H8"/></svg>',
    translate: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h10M9 3v2m4 0c-.6 4.2-3.1 7.5-7 9.5M6 8c1.1 2.3 3.1 4.4 5.7 5.8M13 20l4.2-10 4.1 10M14.5 17h5.4"/></svg>',
    download: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.5v11m-4-4 4 4 4-4M4.5 16.5v3h15v-3"/></svg>',
    more: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="19" cy="12" r="1.4"/></svg>',
    close: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg>',
    search: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.8" cy="10.8" r="6.8"/><path d="m16 16 4.5 4.5"/></svg>',
    archive: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16v13H4zM3 4h18v3H3zM9 11h6"/></svg>',
    users: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="8" r="3.2"/><path d="M3.5 19a5.5 5.5 0 0 1 11 0M16 7h5m-2.5-2.5v5"/></svg>',
    export: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V3m-4 4 4-4 4 4M4 14v6h16v-6"/></svg>',
    refresh: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 7v5h-5M4 17v-5h5M5.5 9A7 7 0 0 1 18 6l2 2M4 16l2 2a7 7 0 0 0 12.5-3"/></svg>'
  };

  const TOOLBAR_CSS = `
    :host{display:block;clear:both;width:100%;max-width:100%;min-width:0;margin:3px 0 0;padding:0;direction:ltr;contain:layout style;}
    *{box-sizing:border-box}
    .bar{display:flex;align-items:center;justify-content:flex-start;gap:3px;min-height:26px;max-width:100%;padding:1px 0 1px 7px;font-family:Arial,"Segoe UI",sans-serif;direction:ltr;color:#536471;}
    button{appearance:none;-webkit-appearance:none;font-family:inherit;cursor:pointer}
    .tool{display:inline-flex;align-items:center;justify-content:center;width:25px;height:25px;min-width:25px;padding:0;border:0;border-radius:7px;background:transparent;color:inherit;opacity:.84;transition:background .14s ease,color .14s ease,opacity .14s ease;}
    .tool[hidden]{display:none}
    .tool:hover{opacity:1;color:#1d9bf0;background:rgba(29,155,240,.09)}
    .tool:focus-visible{opacity:1;color:#1d9bf0;background:rgba(29,155,240,.09);outline:2px solid rgba(29,155,240,.45);outline-offset:1px}
    .tool svg{width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round}
    .tool.more{font-size:17px;font-weight:700;line-height:1}
    @media(prefers-color-scheme:dark){.bar{color:#8b98a5}}
    @media(hover:none){.tool{opacity:.92}}
  `;

  const MEDIA_HOVER_CSS = `
    :host{position:fixed;inset:0;z-index:2147483645;pointer-events:none;direction:ltr;}
    *{box-sizing:border-box}
    button{position:fixed;display:flex;align-items:center;justify-content:center;width:31px;height:31px;padding:0;border:1px solid rgba(255,255,255,.78);border-radius:9px;background:rgba(20,25,30,.88);color:#fff;box-shadow:0 2px 9px rgba(0,0,0,.28);pointer-events:auto;cursor:pointer;opacity:0;transform:scale(.94);transition:opacity .12s ease,transform .12s ease;}
    button.visible{opacity:1;transform:scale(1)}
    button:hover{background:#1d9bf0}
    button svg{width:17px;height:17px;fill:none;stroke:currentColor;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round}
    button:focus-visible{outline:2px solid #1d9bf0;outline-offset:2px}
  `;

  const OVERLAY_CSS = `
    :host{position:fixed;inset:0;z-index:2147483646;pointer-events:none;direction:rtl;color-scheme:light dark;font-family:Arial,"Segoe UI",sans-serif;}
    *{box-sizing:border-box}
    button,input,textarea,select{font:inherit}
    button{cursor:pointer}
    .panel[hidden]{display:none}
    .panel{position:fixed;pointer-events:auto;width:min(352px,calc(100vw - 20px));max-height:min(560px,calc(100vh - 20px));display:flex;flex-direction:column;overflow:hidden;border:1px solid rgba(120,135,145,.35);border-radius:13px;background:#fff;color:#17202a;box-shadow:0 12px 44px rgba(0,0,0,.23);direction:rtl;text-align:right;}
    @media(prefers-color-scheme:dark){.panel{background:#15202b;color:#e7e9ea;border-color:#34434f;box-shadow:0 12px 44px rgba(0,0,0,.52)}}
    .head{display:flex;align-items:center;gap:8px;padding:10px 12px;border-bottom:1px solid rgba(120,135,145,.2);min-height:43px;}
    .head strong{font-size:12px;font-weight:750;}
    .head .sub{font-size:10px;opacity:.65;margin-inline-start:2px;}
    .head .spacer{flex:1}
    .close{display:inline-flex;align-items:center;justify-content:center;width:25px;height:25px;border:0;border-radius:7px;background:transparent;color:inherit;opacity:.65;padding:0;}
    .close:hover{background:rgba(120,135,145,.16);opacity:1}
    .close svg{width:15px;height:15px;stroke:currentColor;stroke-width:1.8;fill:none}
    .tabs{display:flex;gap:3px;padding:7px 8px;border-bottom:1px solid rgba(120,135,145,.18);overflow:auto;scrollbar-width:none;}
    .tabs button{border:0;background:transparent;color:inherit;opacity:.64;border-radius:7px;padding:6px 9px;font-size:10px;white-space:nowrap;}
    .tabs button[aria-selected="true"]{background:rgba(29,155,240,.14);color:#1685cc;opacity:1;font-weight:700;}
    .body{padding:11px;overflow:auto;overscroll-behavior:contain;}
    .body h3{font-size:12px;margin:0 0 8px;font-weight:750;}
    .muted{font-size:10px;line-height:1.65;opacity:.68;margin:6px 0;}
    .grid{display:grid;grid-template-columns:1fr 1fr;gap:7px;}
    .action-card{min-height:55px;padding:9px;text-align:right;border:1px solid rgba(120,135,145,.24);border-radius:9px;background:rgba(120,135,145,.055);color:inherit;}
    .action-card:hover{background:rgba(29,155,240,.09);border-color:rgba(29,155,240,.38)}
    .action-card b{display:block;font-size:11px;margin-bottom:4px;}
    .action-card span{display:block;font-size:9px;line-height:1.5;opacity:.65;}
    .field{display:flex;flex-direction:column;gap:4px;margin:7px 0;}
    .field label{font-size:10px;opacity:.72;}
    .field input,.field textarea,.field select{width:100%;min-width:0;background:rgba(120,135,145,.07);border:1px solid rgba(120,135,145,.3);border-radius:7px;color:inherit;padding:8px 9px;font-size:11px;outline:none;}
    .field input:focus,.field textarea:focus,.field select:focus{border-color:#1d9bf0;box-shadow:0 0 0 2px rgba(29,155,240,.12)}
    .field textarea{min-height:55px;resize:vertical;}
    .row{display:flex;gap:7px;align-items:flex-end;}
    .row>.field{flex:1;min-width:0;}
    .checks{display:flex;gap:12px;flex-wrap:wrap;margin:7px 0;}
    .check{display:flex;gap:5px;align-items:center;font-size:10px;opacity:.82;}
    .check input{accent-color:#1d9bf0;margin:0;}
    .primary,.secondary,.danger{border:0;border-radius:7px;padding:8px 10px;font-size:10px;font-weight:700;}
    .primary{background:#1d9bf0;color:#fff;}
    .secondary{background:rgba(120,135,145,.16);color:inherit;}
    .danger{background:rgba(220,70,80,.13);color:#d74752;}
    .primary:hover{background:#1688d3}.secondary:hover{background:rgba(120,135,145,.25)}
    .actions{display:flex;gap:6px;flex-wrap:wrap;margin-top:8px;}
    .list{display:flex;flex-direction:column;gap:7px;}
    .item{padding:9px;border:1px solid rgba(120,135,145,.22);border-radius:9px;background:rgba(120,135,145,.045);}
    .item-top{display:flex;gap:7px;align-items:center;justify-content:space-between;font-size:10px;}
    .item-top strong{overflow-wrap:anywhere;}
    .item p{font-size:10px;line-height:1.6;white-space:pre-wrap;overflow-wrap:anywhere;margin:6px 0;opacity:.84;}
    .item-actions{display:flex;gap:5px;flex-wrap:wrap;margin-top:6px;}
    .item-actions button{padding:5px 7px;border-radius:6px;border:1px solid rgba(120,135,145,.25);background:transparent;color:inherit;font-size:9px;}
    .item-actions button:hover{background:rgba(120,135,145,.12)}
    .statusline{font-size:10px;line-height:1.6;min-height:14px;color:#1685cc;margin:7px 0 0;}
    .note{font-size:9px;line-height:1.6;opacity:.6;margin-top:8px;}
    .translation{font-size:12px;line-height:1.8;white-space:pre-wrap;overflow-wrap:anywhere;padding:9px;border-radius:8px;background:rgba(120,135,145,.08);max-height:260px;overflow:auto;}
    .original{font-size:10px;line-height:1.6;opacity:.62;max-height:85px;overflow:auto;white-space:pre-wrap;overflow-wrap:anywhere;margin:5px 0 9px;}
    .download-summary{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin:8px 0;}
    .download-stat{padding:8px 6px;border:1px solid rgba(120,135,145,.22);border-radius:8px;text-align:center;background:rgba(120,135,145,.05);}
    .download-stat b{display:block;font-size:14px;font-weight:800;}
    .download-stat span{display:block;font-size:9px;opacity:.65;margin-top:3px;}
    .download-row{padding:9px;border:1px solid rgba(120,135,145,.22);border-radius:9px;background:rgba(120,135,145,.04);}
    .download-row-top{display:flex;align-items:center;gap:6px;justify-content:space-between;font-size:10px;}
    .download-name{font-weight:700;overflow-wrap:anywhere;min-width:0;}
    .download-meta{font-size:9px;opacity:.66;margin-top:4px;line-height:1.5;}
    .download-track{height:5px;border-radius:20px;background:rgba(120,135,145,.22);overflow:hidden;margin-top:7px;}
    .download-track i{display:block;height:100%;background:#1d9bf0;width:0%;}
    .quality-option{display:flex;justify-content:space-between;align-items:center;gap:8px;width:100%;padding:9px 10px;margin:5px 0;border:1px solid rgba(120,135,145,.25);border-radius:8px;background:rgba(120,135,145,.05);color:inherit;text-align:right;font-size:11px;}
    .quality-option:hover{border-color:#1d9bf0;background:rgba(29,155,240,.08)}
    .media-preview{margin-top:9px;padding:8px;border:1px solid rgba(120,135,145,.2);border-radius:9px;}
    .media-preview img,.media-preview video{display:block;width:100%;max-height:240px;object-fit:contain;border-radius:6px;background:#111;}
    .toast{position:fixed;pointer-events:none;right:18px;bottom:16px;max-width:min(360px,calc(100vw - 36px));padding:9px 12px;border-radius:8px;background:#15202b;color:#fff;box-shadow:0 5px 22px rgba(0,0,0,.24);font-size:11px;line-height:1.5;opacity:0;transform:translateY(5px);transition:opacity .15s ease,transform .15s ease;}
    .toast.show{opacity:1;transform:translateY(0)}
    @media(max-width:420px){.panel{width:calc(100vw - 16px)}.toast{right:8px;bottom:8px;max-width:calc(100vw - 16px)}}
  `;

  window.addEventListener('message', event => {
    if (event.source !== window || event.origin !== location.origin) return;
    const message = event.data;
    if (!message || message.source !== 'xpt-page-hook-v221') return;
    if (message.type === 'MEDIA_CACHED' && /^\d{5,25}$/.test(String(message.tweetId || ''))) {
      pageVideoCache.set(String(message.tweetId), Array.isArray(message.videos) ? message.videos : []);
      while (pageVideoCache.size > 180) pageVideoCache.delete(pageVideoCache.keys().next().value);
      const pending = pendingPageVideoRequests.get(String(message.tweetId));
      if (pending) { clearTimeout(pending.timer); pending.resolve(pageVideoCache.get(String(message.tweetId))); pendingPageVideoRequests.delete(String(message.tweetId)); }
    }
    if (message.type === 'MEDIA_RESPONSE') {
      const pending = pendingPageVideoRequests.get(String(message.requestId || ''));
      if (pending) { clearTimeout(pending.timer); pending.resolve(Array.isArray(message.videos) ? message.videos : []); pendingPageVideoRequests.delete(String(message.requestId || '')); }
    }
    if (message.type === 'PROFILE_CACHED' && message.profile?.handle) {
      const handle = normalizeHandle(message.profile.handle).toLowerCase();
      if (/^[a-z0-9_]{1,15}$/.test(handle)) {
        pageProfileCache.set(handle, message.profile);
        for (const [requestId, pending] of pendingPageProfileRequests) {
          if (pending.handle === handle) {
            clearTimeout(pending.timer);
            pending.resolve(message.profile);
            pendingPageProfileRequests.delete(requestId);
          }
        }
      }
    }
    if (message.type === 'PROFILE_RESPONSE') {
      const requestId = String(message.requestId || '');
      const pending = pendingPageProfileRequests.get(requestId);
      if (pending && message.profile && (message.profile.avatar || message.profile.banner)) {
        clearTimeout(pending.timer);
        pending.resolve(message.profile);
        pendingPageProfileRequests.delete(requestId);
      }
      // A null response is not final: the profile GraphQL request may still be
      // loading. Wait briefly for PROFILE_CACHED before falling back to the DOM.
    }
  });

  function requestPageVideoData(tweetId, timeoutMs = 1200) {
    const id = String(tweetId || '').match(/^\d{5,25}$/)?.[0];
    if (!id) return Promise.resolve([]);
    if (pageVideoCache.has(id) && pageVideoCache.get(id)?.length) return Promise.resolve(pageVideoCache.get(id));
    const requestId = `xpt-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    return new Promise(resolve => {
      const timer = setTimeout(() => {
        pendingPageVideoRequests.delete(requestId);
        resolve(pageVideoCache.get(id) || []);
      }, timeoutMs);
      pendingPageVideoRequests.set(requestId, { resolve, timer });
      window.postMessage({ source: 'xpt-content-v220', type: 'GET_TWEET_MEDIA', tweetId: id, requestId }, location.origin);
    });
  }

  function requestPageProfileAssets(handle, timeoutMs = 1800) {
    const normalized = normalizeHandle(handle).toLowerCase();
    if (!/^[a-z0-9_]{1,15}$/.test(normalized)) return Promise.resolve(null);
    const cached = pageProfileCache.get(normalized);
    if (cached?.avatar || cached?.banner) return Promise.resolve(cached);
    const requestId = `xpt-profile-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    return new Promise(resolve => {
      const timer = setTimeout(() => {
        pendingPageProfileRequests.delete(requestId);
        resolve(pageProfileCache.get(normalized) || null);
      }, timeoutMs);
      pendingPageProfileRequests.set(requestId, { handle: normalized, resolve, timer });
      window.postMessage({ source: 'xpt-content-v220', type: 'GET_PROFILE_ASSETS', handle: normalized, requestId }, location.origin);
    });
  }

  function safeText(value) {
    return String(value ?? '').replace(/[\t\u00a0 ]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
  }

  function normalizeHandle(value) {
    return String(value || '').replace(/^@+/, '').trim();
  }

  function parseCount(value) {
    if (!value) return null;
    const text = String(value).replace(/[٠-٩]/g, digit => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit))).replace(/,/g, '').trim();
    const match = text.match(/(\d+(?:\.\d+)?)\s*([KMB]|ألف|مليون|مليار)?/i);
    if (!match) return null;
    let number = Number(match[1]);
    const suffix = (match[2] || '').toLowerCase();
    if (suffix === 'k' || suffix === 'ألف') number *= 1_000;
    if (suffix === 'm' || suffix === 'مليون') number *= 1_000_000;
    if (suffix === 'b' || suffix === 'مليار') number *= 1_000_000_000;
    return Number.isFinite(number) ? Math.round(number) : null;
  }

  function getLikeCount(article) {
    const button = $('[data-testid="like"], [data-testid="unlike"]', article);
    const label = button?.getAttribute('aria-label') || button?.innerText || '';
    return parseCount(label);
  }

  function getProfileHandle(article) {
    const userNode = $('[data-testid="User-Name"]', article);
    if (userNode) {
      const anchors = $$('a[href^="/"]', userNode);
      for (const anchor of anchors) {
        const path = (anchor.getAttribute('href') || '').split('?')[0];
        if (/^\/[A-Za-z0-9_]{1,15}\/?$/.test(path) && !/^\/(home|explore|search|notifications|messages|i|settings)$/i.test(path)) {
          return `@${path.replace(/^\//, '').replace(/\/$/, '')}`;
        }
      }
      const text = safeText(userNode.innerText || userNode.textContent || '');
      const match = text.match(/@[A-Za-z0-9_]{1,15}/);
      if (match) return match[0];
    }
    return '';
  }

  function isXImageUrl(value) {
    try {
      const url = new URL(value, location.href);
      return url.protocol === 'https:' && url.hostname === 'pbs.twimg.com' && url.pathname.startsWith('/media/');
    } catch { return false; }
  }

  function isXDownloadImageUrl(value) {
    try {
      const url = new URL(value, location.href);
      if (url.protocol !== 'https:' || url.hostname !== 'pbs.twimg.com') return false;
      return /^\/(?:media|profile_images|profile_banners|tweet_video_thumb|amplify_video_thumb|ext_tw_video_thumb|card_img)\//i.test(url.pathname);
    } catch { return false; }
  }

  function isDirectMp4(value) {
    try {
      const url = new URL(value, location.href);
      return url.protocol === 'https:' && url.hostname === 'video.twimg.com' && /\.mp4$/i.test(url.pathname);
    } catch { return false; }
  }

  function isHlsPlaylistUrl(value) {
    try {
      const url = new URL(value, location.href);
      return url.protocol === 'https:' && url.hostname === 'video.twimg.com' && /\.m3u8$/i.test(url.pathname);
    } catch { return false; }
  }

  function getRecentHlsPlaylists(limit = 12, maxAgeMs = 120_000) {
    try {
      const now = performance.now();
      const entries = performance.getEntriesByType('resource');
      const seen = new Set();
      return entries
        .filter(entry => isHlsPlaylistUrl(entry.name) && now - (entry.startTime || 0) <= maxAgeMs)
        .sort((a, b) => (b.startTime || 0) - (a.startTime || 0))
        .map(entry => entry.name)
        .filter(url => !seen.has(url) && seen.add(url))
        .slice(0, limit);
    } catch { return []; }
  }

  function getImageDownloadUrl(raw) {
    const url = new URL(raw, location.href);
    if (!isXDownloadImageUrl(url.href)) throw new Error('رابط صورة غير مدعوم.');
    if (url.pathname.startsWith('/media/')) {
      url.searchParams.delete('name');
      url.searchParams.set('name', 'orig');
    } else if (url.pathname.startsWith('/profile_images/')) {
      // X avatar URLs commonly end in _normal, _bigger, or _mini. Request the
      // largest generally available profile rendition without altering the ID.
      const replaced = url.pathname.replace(/_(?:normal|bigger|mini|reasonably_small|200x200|400x400)(?=\.(?:jpe?g|png|webp|gif)$)/i, '_400x400');
      url.pathname = replaced;
      url.searchParams.delete('name');
    } else if (url.pathname.startsWith('/profile_banners/')) {
      // Banner URLs are commonly .../<size> with no file extension.
      if (/\/\d{3,4}x\d{3,4}$/i.test(url.pathname)) {
        url.pathname = url.pathname.replace(/\/\d{3,4}x\d{3,4}$/i, '/1500x500');
      } else if (!/\/1500x500$/i.test(url.pathname)) {
        url.pathname = `${url.pathname.replace(/\/$/, '')}/1500x500`;
      }
      if (!url.searchParams.has('format')) url.searchParams.set('format', 'jpg');
    }
    return url.href;
  }

  function mediaKindFromUrl(value) {
    try {
      const path = new URL(value, location.href).pathname;
      if (path.startsWith('/profile_images/')) return 'avatar';
      if (path.startsWith('/profile_banners/')) return 'banner';
      if (path.startsWith('/tweet_video_thumb/') || path.startsWith('/amplify_video_thumb/')) return 'thumbnail';
      return 'image';
    } catch { return 'image'; }
  }

  function imageExtension(value) {
    try {
      const url = new URL(value, location.href);
      const fmt = (url.searchParams.get('format') || '').toLowerCase();
      if (/^(jpg|jpeg|png|webp|gif|avif)$/.test(fmt)) return fmt === 'jpeg' ? 'jpg' : fmt;
      const ext = (url.pathname.match(/\.([a-z0-9]+)$/i) || [])[1]?.toLowerCase();
      return /^(jpg|jpeg|png|webp|gif|avif)$/.test(ext || '') ? (ext === 'jpeg' ? 'jpg' : ext) : 'jpg';
    } catch { return 'jpg'; }
  }

  function getTweetIdFromArticle(article) {
    if (!article) return '';
    const timeAnchor = $('time', article)?.closest('a[href*="/status/"]');
    const anchors = [timeAnchor, ...$$('a[href*="/status/"]', article)].filter(Boolean);
    for (const anchor of anchors) {
      const match = (anchor.getAttribute('href') || '').match(/\/status\/(\d{5,25})/);
      if (match) return match[1];
    }
    return '';
  }

  function getImageInfoFromNode(node) {
    if (!(node instanceof Element)) return null;
    if (node.matches('img')) {
      const raw = node.currentSrc || node.src || node.getAttribute('src') || '';
      if (isXDownloadImageUrl(raw)) return { node, url: getImageDownloadUrl(raw), kind: mediaKindFromUrl(raw), alt: safeText(node.alt || '') };
    }
    if (node.matches('video')) {
      const direct = [node.currentSrc, node.src, ...$$('source', node).map(source => source.src)].find(isDirectMp4);
      const article = node.closest('article[data-testid="tweet"]');
      const tweetId = getTweetIdFromArticle(article);
      const videoIndex = article ? $$('video', article).indexOf(node) : 0;
      const poster = node.poster || node.getAttribute('poster') || '';
      if (direct) return { node, url: direct, kind: 'video', tweetId, poster, videoIndex };
      const playlist = article && $$('video', article).length === 1 ? getRecentHlsPlaylists(1)[0] : '';
      // X normally exposes a blob: URL backed by Media Source Extensions.
      // Resolve the tweet metadata first; retain HLS only as a fallback.
      return { node, url: '', kind: 'video-resolve', tweetId, poster, videoIndex, hlsUrl: playlist };
    }
    const bg = getComputedStyle(node).backgroundImage || '';
    const match = bg.match(/url\(["']?(https:\/\/pbs\.twimg\.com\/[^"')]+)["']?\)/i);
    if (match && isXDownloadImageUrl(match[1])) {
      return { node, url: getImageDownloadUrl(match[1]), kind: mediaKindFromUrl(match[1]), alt: '' };
    }
    return null;
  }

  function findMediaInfo(target) {
    if (!(target instanceof Element)) return null;
    if (target.closest?.('[data-xpt-owned="true"]')) return null;
    let node = target;
    for (let depth = 0; node && depth < 8; depth++, node = node.parentElement) {
      if (node.matches?.('img,video')) {
        const info = getImageInfoFromNode(node);
        if (info) return info;
      }
      if (node instanceof HTMLElement) {
        const bg = getComputedStyle(node).backgroundImage || '';
        if (bg && bg !== 'none') {
          const info = getImageInfoFromNode(node);
          if (info) return info;
        }
      }
    }
    return null;
  }

  function tweetData(article) {
    const textNode = $('[data-testid="tweetText"]', article);
    const text = safeText(textNode?.innerText || textNode?.textContent || '');
    const userNode = $('[data-testid="User-Name"]', article);
    const userText = safeText(userNode?.innerText || userNode?.textContent || '');
    const handle = getProfileHandle(article);
    const name = handle ? userText.split(handle)[0].trim() : userText;
    const time = $('time', article);
    const timestamp = time?.getAttribute('datetime') || '';
    const timeAnchor = time?.closest('a[href*="/status/"]');
    const statusAnchor = timeAnchor || $$('a[href*="/status/"]', article).find(anchor => /\/status\/\d+/.test(anchor.getAttribute('href') || ''));
    const href = statusAnchor?.getAttribute('href') || '';
    const url = href ? new URL(href, location.origin).href : location.href;

    const imageUrls = [...new Set($$('img', article)
      .map(img => img.currentSrc || img.src)
      .filter(isXImageUrl))];
    const videoNodes = $$('video', article);
    const videoUrls = [...new Set(videoNodes
      .flatMap(video => [video.currentSrc, video.src, ...$$('source', video).map(source => source.src)])
      .filter(isDirectMp4))];
    const videoPlaylistUrls = videoNodes.length && !videoUrls.length ? getRecentHlsPlaylists(1) : [];

    return {
      text, handle, name, url, timestamp, imageUrls, videoUrls, videoPlaylistUrls,
      likeCount: getLikeCount(article),
      hasVideoElement: videoNodes.length > 0
    };
  }

  async function getData(key, fallback) {
    try {
      const data = await chrome.storage.local.get(key);
      return data[key] ?? fallback;
    } catch (error) {
      console.error('[X Power Tools] storage read failed:', error);
      return fallback;
    }
  }

  async function setData(key, value) {
    await chrome.storage.local.set({ [key]: value });
  }

  function ensureOverlay() {
    if (overlayHost?.isConnected) return;
    overlayHost = document.createElement('div');
    overlayHost.id = 'xpt-overlay-root';
    overlayRoot = overlayHost.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = OVERLAY_CSS;
    const wrapper = document.createElement('div');
    wrapper.innerHTML = '<aside class="panel" id="xpt-panel" hidden role="dialog" aria-label="X Power Tools"></aside><div class="toast" id="xpt-toast" role="status" aria-live="polite"></div>';
    overlayRoot.append(style, wrapper);
    document.documentElement.appendChild(overlayHost);
    popover = $('#xpt-panel', overlayRoot);
    toastNode = $('#xpt-toast', overlayRoot);
    overlayRoot.addEventListener('click', onOverlayClick);
    overlayRoot.addEventListener('submit', onOverlaySubmit);
    document.addEventListener('pointerdown', onDocumentPointerDown, true);
    document.addEventListener('keydown', onDocumentKeyDown, true);
    window.addEventListener('scroll', onWindowScroll, true);
  }

  function notify(message) {
    ensureOverlay();
    toastNode.textContent = message;
    toastNode.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastNode?.classList.remove('show'), 3200);
  }

  function closePanel() {
    if (popover) popover.hidden = true;
    activeTranslationToken++;
    stopDownloadRefresh();
  }

  function onDocumentPointerDown(event) {
    if (!popover || popover.hidden || !overlayHost) return;
    const path = event.composedPath?.() || [];
    if (path.includes(overlayHost)) return;
    if (path.some(node => node instanceof HTMLElement && node.matches?.('.xpt-tweet-tools-host'))) return;
    closePanel();
  }

  function onDocumentKeyDown(event) {
    if (event.key === 'Escape' && popover && !popover.hidden) closePanel();
  }

  function onWindowScroll(event) {
    const path = event?.composedPath?.() || [];
    if (overlayHost && path.includes(overlayHost)) return;
    if (popover && !popover.hidden) closePanel();
  }

  function positionPanel(anchor) {
    const rect = anchor?.getBoundingClientRect?.();
    const width = Math.min(352, window.innerWidth - 20);
    const estimatedHeight = Math.min(560, window.innerHeight - 20);
    let left = rect ? rect.right - width : window.innerWidth - width - 10;
    let top = rect ? rect.bottom + 6 : 10;
    left = Math.max(10, Math.min(left, window.innerWidth - width - 10));
    if (top + Math.min(estimatedHeight, 360) > window.innerHeight - 10) {
      top = rect ? rect.top - Math.min(estimatedHeight, 360) - 6 : 10;
    }
    top = Math.max(10, Math.min(top, window.innerHeight - 80));
    popover.style.left = `${left}px`;
    popover.style.top = `${top}px`;
  }

  function setPanelFrame(title, subtitle = '') {
    ensureOverlay();
    popover.innerHTML = `
      <header class="head"><strong>${title}</strong>${subtitle ? `<span class="sub">${subtitle}</span>` : ''}<span class="spacer"></span><button class="close" type="button" data-action="close" aria-label="إغلاق">${ICONS.close}</button></header>
      <nav class="tabs" aria-label="أدوات الإضافة">
        <button type="button" data-tab="tools" aria-selected="${activePanelTab === 'tools'}">الرئيسية</button>
        <button type="button" data-tab="archive" aria-selected="${activePanelTab === 'archive'}">الأرشيف</button>
        <button type="button" data-tab="search" aria-selected="${activePanelTab === 'search'}">البحث</button>
        <button type="button" data-tab="accounts" aria-selected="${activePanelTab === 'accounts'}">الحسابات</button>
        <button type="button" data-tab="export" aria-selected="${activePanelTab === 'export'}">التصدير</button>
        <button type="button" data-tab="downloads" aria-selected="${activePanelTab === 'downloads'}">التنزيلات</button>
      </nav>
      <main class="body" id="xpt-panel-body"></main>`;
    popoverBody = $('#xpt-panel-body', popover);
  }

  async function openToolsPanel(anchor) {
    ensureOverlay();
    activeTranslationToken++;
    activePanelTab = 'tools';
    setPanelFrame('X Power Tools', 'أدوات داخل الصفحة');
    popover.hidden = false;
    positionPanel(anchor);
    await renderPanelTab();
  }

  async function selectPanelTab(tab) {
    activePanelTab = tab;
    if (tab !== 'downloads') stopDownloadRefresh();
    $$('.tabs button', popover).forEach(button => button.setAttribute('aria-selected', String(button.dataset.tab === tab)));
    await renderPanelTab();
  }

  async function renderPanelTab() {
    if (!popoverBody) return;
    if (activePanelTab === 'tools') {
      popoverBody.innerHTML = `
        <h3>اختصارات سريعة</h3>
        <div class="grid">
          <button type="button" class="action-card" data-action="go-archive"><b>الأرشيف</b><span>التغريدات التي حفظتها محلياً</span></button>
          <button type="button" class="action-card" data-action="go-search"><b>البحث المحلي</b><span>فلترة المنشورات المحمّلة في الصفحة</span></button>
          <button type="button" class="action-card" data-action="go-accounts"><b>الحسابات والملاحظات</b><span>قائمة خاصة بك داخل المتصفح</span></button>
          <button type="button" class="action-card" data-action="go-export"><b>تصدير الظاهر</b><span>حفظ TXT وHTML لما تم تحميله</span></button>
          <button type="button" class="action-card" data-action="go-downloads"><b>مركز التنزيلات</b><span>الجودة والانتظار والسجل وإعادة المحاولة</span></button>
        </div>
        <p class="note">تظهر هذه الأدوات فوق الصفحة عند الطلب فقط. لا يوجد شريط عائم أو لوحة جانبية ثابتة.</p>`;
      return;
    }
    if (activePanelTab === 'archive') {
      popoverBody.innerHTML = `<h3>أرشيف التغريدات</h3><div class="field"><input id="xpt-archive-filter" type="search" placeholder="ابحث في النص أو الحساب..."></div><div class="list" id="xpt-archive-list"></div><p class="note">الأرشيف محفوظ محلياً في هذا المتصفح.</p>`;
      const archive = await getData(STORE.archive, []);
      renderArchiveItems(archive);
      $('#xpt-archive-filter', popoverBody)?.addEventListener('input', async event => {
        renderArchiveItems(await getData(STORE.archive, []), event.target.value);
      });
      return;
    }
    if (activePanelTab === 'search') {
      popoverBody.innerHTML = `
        <h3>البحث داخل المنشورات المحمّلة</h3>
        <form id="xpt-search-form">
          <div class="field"><label for="xpt-search-query">كلمة أو عبارة</label><input id="xpt-search-query" name="query" placeholder="اكتب كلمة تبحث عنها"></div>
          <div class="field"><label for="xpt-search-account">الحساب (اختياري)</label><input id="xpt-search-account" name="account" placeholder="@username"></div>
          <div class="row">
            <div class="field"><label for="xpt-search-since">من تاريخ</label><input id="xpt-search-since" name="since" type="date"></div>
            <div class="field"><label for="xpt-search-until">إلى تاريخ</label><input id="xpt-search-until" name="until" type="date"></div>
          </div>
          <div class="row">
            <div class="field"><label for="xpt-search-likes">أقل عدد إعجابات</label><input id="xpt-search-likes" name="likes" inputmode="numeric" placeholder="اختياري"></div>
            <div class="field"><label>&nbsp;</label><label class="check"><input type="checkbox" name="media"> يحتوي وسائط</label></div>
          </div>
          <div class="actions"><button class="primary" type="submit">بحث في الصفحة</button><button class="secondary" type="button" data-action="copy-search-query">نسخ صيغة بحث X</button></div>
        </form>
        <div class="statusline" id="xpt-search-status"></div>
        <div class="list" id="xpt-search-results"></div>
        <p class="note">البحث المحلي يقتصر على المنشورات التي حمّلها X حالياً. لا يغيّر مسار الصفحة ولا يفتح تبويباً آخر.</p>`;
      return;
    }
    if (activePanelTab === 'accounts') {
      const accounts = await getData(STORE.accounts, []);
      popoverBody.innerHTML = `
        <h3>إدارة الحسابات والملاحظات</h3>
        <form id="xpt-account-form">
          <div class="field"><label for="xpt-account-handle">اسم الحساب</label><input id="xpt-account-handle" name="handle" placeholder="@username" required maxlength="16"></div>
          <div class="field"><label for="xpt-account-note">ملاحظتك</label><textarea id="xpt-account-note" name="note" placeholder="أضف ملاحظة خاصة بك"></textarea></div>
          <button class="primary" type="submit">حفظ الحساب</button>
        </form>
        <div class="list" id="xpt-accounts-list" style="margin-top:10px"></div>
        <p class="note">هذه قائمة تنظيم شخصية؛ لا تتابع الحسابات ولا تفتح صفحاتها تلقائياً.</p>`;
      renderAccountItems(accounts);
      return;
    }
    if (activePanelTab === 'downloads') {
      popoverBody.innerHTML = `
        <h3>مركز التنزيلات</h3>
        <div class="download-summary" id="xpt-download-stats"><div class="download-stat"><b>—</b><span>قيد الانتظار</span></div><div class="download-stat"><b>—</b><span>قيد التنزيل</span></div><div class="download-stat"><b>—</b><span>مكتملة</span></div></div>
        <div class="actions"><button type="button" class="primary" data-action="refresh-downloads">تحديث الحالة</button><button type="button" class="secondary" data-action="download-visible-media">تنزيل وسائط المنشورات الظاهرة</button></div>
        <div class="actions"><button type="button" class="secondary" data-action="download-profile-assets">تنزيل صورة الحساب والبنر</button><button type="button" class="secondary" data-action="backup-profile">نسخة بيانات الحساب</button></div>
        <div class="actions"><button type="button" class="secondary" data-action="download-profile-media">وسائط الحساب الظاهرة</button><button type="button" class="secondary" data-action="download-thread-media">وسائط الثريد الظاهر</button></div>
        <div class="statusline" id="xpt-download-status"></div>
        <div class="list" id="xpt-download-list"></div>
        <p class="note">يعرض المركز التنزيلات التي تديرها الإضافة فقط. تنزيل وسائط الحساب يقتصر على المنشورات التي حمّلها X بالفعل في الصفحة الحالية.</p>`;
      await refreshDownloadCenter();
      startDownloadRefresh();
      return;
    }
    if (activePanelTab === 'export') {
      const count = $$('article[data-testid="tweet"]', document).length;
      popoverBody.innerHTML = `
        <h3>تصدير المنشورات الظاهرة</h3>
        <p class="muted">تم العثور على ${count} منشوراً في الصفحة. سيُصدّر المحتوى الذي حمّله X حالياً فقط.</p>
        <div class="grid">
          <button type="button" class="action-card" data-action="export-txt"><b>تنزيل TXT</b><span>نصوص وروابط وتواريخ</span></button>
          <button type="button" class="action-card" data-action="export-html"><b>تنزيل HTML</b><span>ملف منسق مع الصور المتاحة</span></button>
        </div>
        <div class="actions"><button type="button" class="primary" data-action="export-both">تنزيل الملفين معاً</button></div>
        <p class="note">لن يتم فتح صفحة أو نافذة جديدة. سيبدأ تنزيل الملفات مباشرة.</p>`;
    }
  }

  function renderArchiveItems(items, filter = '') {
    const list = $('#xpt-archive-list', popoverBody);
    if (!list) return;
    const needle = safeText(filter).toLocaleLowerCase();
    const filtered = items.filter(item => `${item.text || ''} ${item.handle || ''} ${item.name || ''}`.toLocaleLowerCase().includes(needle));
    list.replaceChildren();
    if (!filtered.length) {
      const empty = document.createElement('p');
      empty.className = 'muted';
      empty.textContent = items.length ? 'لا توجد نتائج مطابقة.' : 'الأرشيف فارغ. استخدم أيقونة الحفظ أسفل التغريدة.';
      list.appendChild(empty);
      return;
    }
    filtered.slice(0, 120).forEach(item => {
      const card = document.createElement('article');
      card.className = 'item';
      const top = document.createElement('div');
      top.className = 'item-top';
      const author = document.createElement('strong');
      author.textContent = [item.name, item.handle].filter(Boolean).join(' ') || 'حساب غير معروف';
      const date = document.createElement('span');
      date.textContent = item.timestamp ? new Date(item.timestamp).toLocaleDateString('ar') : '';
      top.append(author, date);
      const text = document.createElement('p');
      text.textContent = item.text || 'منشور محفوظ يحتوي وسائط.';
      const actions = document.createElement('div');
      actions.className = 'item-actions';
      const copy = document.createElement('button');
      copy.textContent = 'نسخ النص'; copy.dataset.action = 'copy-archive'; copy.dataset.id = item.id;
      const link = document.createElement('button');
      link.textContent = 'نسخ الرابط'; link.dataset.action = 'copy-archive-url'; link.dataset.id = item.id;
      const remove = document.createElement('button');
      remove.textContent = 'حذف'; remove.dataset.action = 'delete-archive'; remove.dataset.id = item.id;
      actions.append(copy, link, remove);
      card.append(top, text, actions);
      list.appendChild(card);
    });
  }

  function renderAccountItems(accounts) {
    const list = $('#xpt-accounts-list', popoverBody);
    if (!list) return;
    list.replaceChildren();
    if (!accounts.length) {
      const empty = document.createElement('p');
      empty.className = 'muted';
      empty.textContent = 'لم تضف حسابات بعد.';
      list.appendChild(empty);
      return;
    }
    accounts.forEach(account => {
      const card = document.createElement('article');
      card.className = 'item';
      const title = document.createElement('div');
      title.className = 'item-top';
      const handle = document.createElement('strong');
      handle.textContent = account.handle;
      title.appendChild(handle);
      card.appendChild(title);

      if (editingHandle === account.handle) {
        const form = document.createElement('form');
        form.dataset.form = 'edit-account';
        form.dataset.handle = account.handle;
        const field = document.createElement('div');
        field.className = 'field';
        const textarea = document.createElement('textarea');
        textarea.name = 'note'; textarea.value = account.note || ''; textarea.setAttribute('aria-label', 'تعديل الملاحظة');
        field.appendChild(textarea);
        const actions = document.createElement('div');
        actions.className = 'item-actions';
        const save = document.createElement('button'); save.className = 'primary'; save.type = 'submit'; save.textContent = 'حفظ التعديل';
        const cancel = document.createElement('button'); cancel.type = 'button'; cancel.dataset.action = 'cancel-edit-account'; cancel.textContent = 'إلغاء';
        actions.append(save, cancel);
        form.append(field, actions);
        card.appendChild(form);
      } else {
        const note = document.createElement('p');
        note.textContent = account.note || 'بدون ملاحظة';
        const actions = document.createElement('div');
        actions.className = 'item-actions';
        const edit = document.createElement('button'); edit.dataset.action = 'edit-account'; edit.dataset.handle = account.handle; edit.textContent = 'تعديل الملاحظة';
        const copy = document.createElement('button'); copy.dataset.action = 'copy-account'; copy.dataset.handle = account.handle; copy.textContent = 'نسخ الاسم';
        const remove = document.createElement('button'); remove.dataset.action = 'delete-account'; remove.dataset.handle = account.handle; remove.textContent = 'إزالة';
        actions.append(edit, copy, remove);
        card.append(note, actions);
      }
      list.appendChild(card);
    });
  }

  function getVisibleTweetEntries() {
    const seen = new Set();
    const entries = [];
    $$('article[data-testid="tweet"]').forEach(article => {
      const data = tweetData(article);
      if (!data.text && !data.imageUrls.length && !data.videoUrls.length) return;
      const key = `${data.url}|${data.text}`;
      if (seen.has(key)) return;
      seen.add(key);
      entries.push({ data, article });
    });
    return entries;
  }

  function searchVisibleTweets(form) {
    const query = safeText(form.elements.query.value).toLocaleLowerCase();
    const account = normalizeHandle(form.elements.account.value).toLocaleLowerCase();
    const since = form.elements.since.value ? new Date(`${form.elements.since.value}T00:00:00`).getTime() : null;
    const until = form.elements.until.value ? new Date(`${form.elements.until.value}T23:59:59`).getTime() : null;
    const minLikesText = safeText(form.elements.likes.value);
    const minLikes = minLikesText && /^\d+$/.test(minLikesText) ? Number(minLikesText) : null;
    const requireMedia = form.elements.media.checked;
    return getVisibleTweetEntries().filter(({ data }) => {
      if (query && !data.text.toLocaleLowerCase().includes(query)) return false;
      if (account && !normalizeHandle(data.handle).toLocaleLowerCase().includes(account)) return false;
      const time = data.timestamp ? new Date(data.timestamp).getTime() : null;
      if (since !== null && (!time || time < since)) return false;
      if (until !== null && (!time || time > until)) return false;
      if (requireMedia && !data.imageUrls.length && !data.videoUrls.length) return false;
      if (minLikes !== null && (data.likeCount === null || data.likeCount < minLikes)) return false;
      return true;
    });
  }

  function renderSearchResults(results) {
    lastSearchResults = results;
    const list = $('#xpt-search-results', popoverBody);
    const status = $('#xpt-search-status', popoverBody);
    if (!list || !status) return;
    list.replaceChildren();
    status.textContent = `النتائج: ${results.length} من المنشورات المحمّلة`;
    if (!results.length) {
      const empty = document.createElement('p'); empty.className = 'muted'; empty.textContent = 'لا توجد منشورات مطابقة ضمن المحتوى المحمّل حالياً.'; list.appendChild(empty); return;
    }
    results.slice(0, 60).forEach((entry, index) => {
      const card = document.createElement('article'); card.className = 'item';
      const top = document.createElement('div'); top.className = 'item-top';
      const author = document.createElement('strong'); author.textContent = entry.data.handle || entry.data.name || 'منشور';
      const date = document.createElement('span'); date.textContent = entry.data.timestamp ? new Date(entry.data.timestamp).toLocaleDateString('ar') : '';
      top.append(author, date);
      const body = document.createElement('p'); body.textContent = entry.data.text.slice(0, 240) || 'منشور يحتوي وسائط';
      const actions = document.createElement('div'); actions.className = 'item-actions';
      const focus = document.createElement('button'); focus.textContent = 'إظهار في الصفحة'; focus.dataset.action = 'focus-search-result'; focus.dataset.index = String(index);
      const copy = document.createElement('button'); copy.textContent = 'نسخ النص'; copy.dataset.action = 'copy-search-result'; copy.dataset.index = String(index);
      actions.append(focus, copy);
      card.append(top, body, actions); list.appendChild(card);
    });
    if (results.length > 60) {
      const more = document.createElement('p'); more.className = 'muted'; more.textContent = `يتم عرض أول 60 نتيجة من أصل ${results.length}.`; list.appendChild(more);
    }
  }

  function buildSearchQuery(form) {
    const parts = [];
    const query = safeText(form.elements.query.value);
    const account = normalizeHandle(form.elements.account.value);
    const since = form.elements.since.value;
    const until = form.elements.until.value;
    const likes = safeText(form.elements.likes.value);
    if (query) parts.push(query);
    if (account) parts.push(`from:${account}`);
    if (since) parts.push(`since:${since}`);
    if (until) parts.push(`until:${until}`);
    if (likes && /^\d+$/.test(likes)) parts.push(`min_faves:${likes}`);
    if (form.elements.media.checked) parts.push('has:media');
    return parts.join(' ');
  }

  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
  }

  function createDownload(filename, content, mime) {
    const blob = new Blob([content], { type: mime });
    const objectUrl = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = objectUrl;
    anchor.download = filename;
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(objectUrl), 45_000);
  }

  function exportVisibleTweets(kind = 'both') {
    const tweets = getVisibleTweetEntries().map(entry => entry.data);
    if (!tweets.length) { notify('لم أجد منشورات محمّلة للتصدير.'); return; }
    const stamp = new Date().toISOString().slice(0, 10);
    const txt = tweets.map((tweet, index) => [
      `منشور ${index + 1}`,
      [tweet.name, tweet.handle].filter(Boolean).join(' '),
      tweet.timestamp,
      tweet.text,
      tweet.url,
      tweet.imageUrls.length ? `الصور: ${tweet.imageUrls.join(' | ')}` : '',
      tweet.videoUrls.length ? `الفيديو: ${tweet.videoUrls.join(' | ')}` : ''
    ].filter(Boolean).join('\n')).join('\n\n------------------------------\n\n');
    const htmlItems = tweets.map((tweet, index) => `<article><h2>منشور ${index + 1} — ${escapeHtml([tweet.name, tweet.handle].filter(Boolean).join(' '))}</h2><small>${escapeHtml(tweet.timestamp)} · <a href="${escapeHtml(tweet.url)}">رابط المنشور</a></small><p>${escapeHtml(tweet.text).replace(/\n/g, '<br>')}</p>${tweet.imageUrls.map(url => `<p><a href="${escapeHtml(url)}"><img src="${escapeHtml(url)}" alt="صورة من المنشور" style="max-width:100%;height:auto;border-radius:8px"></a></p>`).join('')}${tweet.videoUrls.map(url => `<p><a href="${escapeHtml(url)}">رابط فيديو MP4</a></p>`).join('')}</article>`).join('\n');
    const html = `<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>تصدير منشورات X</title><style>body{font-family:Arial,sans-serif;max-width:850px;margin:30px auto;padding:0 18px;line-height:1.8;color:#17212a}article{border-bottom:1px solid #ccd4da;padding:18px 0}small{color:#61717c}a{color:#1769aa}</style><h1>تصدير المنشورات الظاهرة من X</h1><p>عدد المنشورات: ${tweets.length} · ${new Date().toLocaleString('ar')}</p>${htmlItems}</html>`;
    if (kind === 'txt' || kind === 'both') createDownload(`x-visible-posts-${stamp}.txt`, txt, 'text/plain;charset=utf-8');
    if (kind === 'html' || kind === 'both') createDownload(`x-visible-posts-${stamp}.html`, html, 'text/html;charset=utf-8');
    notify(`تم تجهيز ${tweets.length} منشوراً${kind === 'both' ? ' في ملفي TXT وHTML' : kind === 'txt' ? ' في ملف TXT' : ' في ملف HTML'}.`);
  }

  function safeFilePart(value) {
    return String(value || 'tweet').replace(/^@/, '').replace(/[^a-z0-9_-]/gi, '').slice(0, 22) || 'tweet';
  }

  function downloadItemsForTweet(data) {
    const items = [];
    const id = (data.url.match(/status\/(\d+)/) || [])[1] || Date.now();
    const base = `X-Power-Tools/${safeFilePart(data.handle)}-${id}`;
    data.imageUrls.forEach((raw, index) => {
      try {
        const url = getImageDownloadUrl(raw);
        items.push({ url, filename: `${base}-image-${index + 1}.${imageExtension(url)}`, mediaType: 'image' });
      } catch { /* Ignore malformed media URLs. */ }
    });
    // Videos are queued from their actual <video> elements so their poster can
    // be matched to the right variant; do not enqueue direct src URLs twice.
    return items;
  }

  function downloadFilenameForMedia(info) {
    const article = info.node.closest('article[data-testid="tweet"]');
    const handle = safeFilePart((article ? getProfileHandle(article) : '') || location.pathname.split('/').filter(Boolean)[0] || 'X');
    const stamp = Date.now();
    if (info.kind === 'avatar') return `X-Power-Tools/avatars/${handle}-avatar-${stamp}.${imageExtension(info.url)}`;
    if (info.kind === 'banner') return `X-Power-Tools/banners/${handle}-banner-${stamp}.${imageExtension(info.url)}`;
    if (String(info.kind || '').startsWith('video')) return `X-Power-Tools/videos/${handle}-video-${stamp}.mp4`;
    return `X-Power-Tools/images/${handle}-${info.kind || 'image'}-${stamp}.${imageExtension(info.url)}`;
  }

  async function resolveVideoChoices(tweetId, poster = '', videoIndex = 0) {
    const pageVideos = await requestPageVideoData(tweetId, 900);
    const response = await chrome.runtime.sendMessage({
      type: 'XPT_RESOLVE_TWEET_VIDEO', tweetId, poster, videoIndex, pageVideos
    });
    if (!response?.ok) throw new Error(response?.error || 'تعذر استخراج مصادر الفيديو من X.');
    return response;
  }

  function qualityLabel(variant) {
    const dims = variant.width && variant.height ? `${variant.height}p · ${variant.width}×${variant.height}` : variant.label || 'جودة متاحة';
    const kbps = variant.bitrate ? ` · ${(variant.bitrate / 1000).toFixed(0)} kbps` : '';
    return `${dims}${kbps}`;
  }

  async function openVideoQualityPicker(info, anchor = null) {
    if (!info?.tweetId) {
      const directUrl = info?.url && isDirectMp4(info.url) ? info.url : '';
      const hlsUrl = info?.hlsUrl && isHlsPlaylistUrl(info.hlsUrl) ? info.hlsUrl : '';
      if (directUrl || hlsUrl) {
        const queued = await chrome.runtime.sendMessage({ type: 'XPT_ENQUEUE_DOWNLOADS', items: [{ url: directUrl || hlsUrl, filename: downloadFilenameForMedia(info), mediaType: directUrl ? 'video' : 'hls', quality: directUrl ? 'MP4 مباشر' : 'HLS من مشغّل X' }] });
        notify(queued?.ok ? 'أُضيف الفيديو إلى قائمة التنزيل.' : (queued?.error || 'تعذر تنزيل الفيديو.'));
        return;
      }
      notify('لم أتمكن من تحديد رقم التغريدة أو مصدر الفيديو. شغّل الفيديو داخل X ثم أعد المحاولة.'); return;
    }
    try {
      notify('جارٍ فحص نسخ الفيديو المتاحة…');
      const resolved = await resolveVideoChoices(info.tweetId, info.poster, info.videoIndex || 0);
      const variants = (resolved.mp4Variants || []).slice().sort((a, b) => (b.bitrate || 0) - (a.bitrate || 0));
      if (!variants.length) {
        const hls = resolved.hlsVariants?.[0];
        if (hls?.url) {
          const fallback = await chrome.runtime.sendMessage({ type: 'XPT_ENQUEUE_DOWNLOADS', items: [{ url: hls.url, filename: downloadFilenameForMedia(info).replace(/\.mp4$/i, '.mp4'), mediaType: 'hls', quality: 'بث HLS' }] });
          notify(fallback?.ok ? 'أُضيف بث HLS إلى قائمة التنزيل.' : (fallback?.error || 'تعذر إضافة بث HLS.'));
          return;
        }
        throw new Error('لم يعثر X على نسخة MP4 مباشرة لهذا الفيديو.');
      }
      pendingVideoContext = { ...info, tweetId: info.tweetId, variants, resolved, filename: downloadFilenameForMedia(info) };
      ensureOverlay();
      setPanelFrame('تنزيل الفيديو', `${variants.length} جودة متاحة`);
      popover.hidden = false;
      popover.querySelector('.tabs')?.remove();
      positionPanel(anchor || info.node);
      popoverBody = $('#xpt-panel-body', popover);
      popoverBody.innerHTML = `<h3>اختر جودة الفيديو</h3><p class="muted">يتم اختيار النسخة الأعلى المتاحة من X. حجم الملف لا يظهر إلا إذا أتاحه المصدر.</p><div id="xpt-quality-options"></div><div class="actions"><button class="secondary" type="button" data-action="download-all-variants">تنزيل أفضل نسخة</button><button class="secondary" type="button" data-action="close">إغلاق</button></div>`;
      const list = $('#xpt-quality-options', popoverBody);
      variants.forEach((variant, index) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'quality-option';
        button.dataset.action = 'choose-video-quality';
        button.dataset.variantIndex = String(index);
        const label = document.createElement('strong'); label.textContent = qualityLabel(variant);
        const kind = document.createElement('span'); kind.textContent = index === 0 ? 'الأفضل' : 'تنزيل'; kind.style.opacity = '.7'; kind.style.fontSize = '10px';
        button.append(label, kind);
        list.appendChild(button);
      });
    } catch (error) {
      console.error('[X Power Tools] video resolve failed:', error);
      const fallbackUrl = info?.url && isDirectMp4(info.url) ? info.url : info?.hlsUrl && isHlsPlaylistUrl(info.hlsUrl) ? info.hlsUrl : '';
      if (fallbackUrl) {
        const isHls = isHlsPlaylistUrl(fallbackUrl);
        const queued = await chrome.runtime.sendMessage({ type: 'XPT_ENQUEUE_DOWNLOADS', items: [{ url: fallbackUrl, filename: downloadFilenameForMedia(info), mediaType: isHls ? 'hls' : 'video', quality: isHls ? 'HLS من مشغّل X' : 'MP4 مباشر' }] });
        notify(queued?.ok ? (isHls ? 'لم تتوفر بيانات الجودة؛ أُضيف بث الفيديو الذي حمّله مشغّل X.' : 'تعذر تحميل قائمة الجودة؛ أُضيف رابط الفيديو المباشر.') : (queued?.error || error?.message || 'تعذر تنزيل الفيديو.'));
      } else notify(error?.message || 'تعذر الوصول إلى نسخة الفيديو. شغّل الفيديو داخل X ثم أعد المحاولة.');
    }
  }

  async function queueChosenVideo(button) {
    const index = Number(button.dataset.variantIndex);
    const variant = pendingVideoContext?.variants?.[index];
    if (!variant || !isDirectMp4(variant.url)) { notify('رابط نسخة الفيديو غير صالح.'); return; }
    const result = await chrome.runtime.sendMessage({
      type: 'XPT_ENQUEUE_DOWNLOADS',
      items: [{ url: variant.url, filename: pendingVideoContext.filename, mediaType: 'video', quality: qualityLabel(variant) }]
    });
    if (!result?.ok) { notify(result?.error || 'تعذرت إضافة الفيديو إلى قائمة التنزيل.'); return; }
    closePanel();
    notify(`أُضيف الفيديو إلى قائمة التنزيل${result.duplicates ? '؛ تم تجاهل نسخة مكررة' : ''}.`);
  }

  async function queueAllTweetMedia(context) {
    if (!context) return;
    const best = context.variants?.[0];
    if (!best || !isDirectMp4(best.url)) { notify('لا توجد نسخة MP4 جاهزة.'); return; }
    await queueChosenVideo({ dataset: { variantIndex: '0' } });
  }

  async function downloadSingleMedia(info) {
    if (!info) return;
    if (String(info.kind).startsWith('video')) {
      await openVideoQualityPicker(info, info.node);
      return;
    }
    if (!info.url) { notify('لم أجد رابط وسائط صالحاً.'); return; }
    const filename = downloadFilenameForMedia(info);
    const response = await chrome.runtime.sendMessage({
      type: 'XPT_ENQUEUE_DOWNLOADS',
      items: [{ url: info.url, filename, mediaType: info.kind === 'video' ? 'video' : 'image' }]
    });
    if (response?.ok) notify(response.duplicates ? 'الملف موجود في سجل التنزيلات مسبقاً.' : 'أُضيف الملف إلى قائمة التنزيل.');
    else notify(response?.error || 'تعذر إضافة الوسائط إلى قائمة التنزيل.');
  }

  async function downloadTweetMedia(data, article = null) {
    const items = downloadItemsForTweet(data);
    const sourceArticle = article || $$('article[data-testid="tweet"]').find(node => tweetData(node).url === data.url);
    const videoNodes = sourceArticle ? $$('video', sourceArticle) : [];
    const tweetId = getTweetIdFromArticle(sourceArticle) || ((data.url || '').match(/\/status\/(\d{5,25})/) || [])[1] || '';
    if (!items.length && !videoNodes.length && !tweetId) { notify('لم أجد وسائط في هذا المنشور.'); return; }
    try {
      const errors = [];
      for (let index = 0; index < videoNodes.length; index++) {
        const video = videoNodes[index];
        const direct = [video.currentSrc, video.src, ...$$('source', video).map(source => source.src)].find(isDirectMp4);
        if (direct) {
          items.push({ url: direct, filename: `X-Power-Tools/videos/${safeFilePart(data.handle)}-${tweetId}-${index + 1}.mp4`, mediaType: 'video', quality: 'MP4 مباشر' });
          continue;
        }
        try {
          const resolved = await resolveVideoChoices(tweetId, video.poster || video.getAttribute('poster') || '', index);
          const best = resolved.mp4Variants?.[0];
          if (best) items.push({ url: best.url, filename: `X-Power-Tools/videos/${safeFilePart(data.handle)}-${tweetId}${videoNodes.length > 1 ? `-${index + 1}` : ''}.mp4`, mediaType: 'video', quality: qualityLabel(best) });
          else if (resolved.hlsVariants?.[0]) {
            items.push({ url: resolved.hlsVariants[0].url, filename: `X-Power-Tools/videos/${safeFilePart(data.handle)}-${tweetId}-${index + 1}.mp4`, mediaType: 'hls', quality: 'بث HLS' });
          } else errors.push('لم يتوفر MP4 لهذا الفيديو.');
        } catch (error) {
          const fallbackPlaylist = videoNodes.length === 1 ? getRecentHlsPlaylists(1)[0] : '';
          if (fallbackPlaylist && isHlsPlaylistUrl(fallbackPlaylist)) {
            items.push({ url: fallbackPlaylist, filename: `X-Power-Tools/videos/${safeFilePart(data.handle)}-${tweetId}-1.mp4`, mediaType: 'hls', quality: 'HLS من مشغّل X' });
          } else errors.push(error?.message || 'تعذر استخراج الفيديو.');
        }
      }
      if (!items.length && !videoNodes.length) { notify(errors[0] || 'لم أجد وسائط قابلة للتنزيل.'); return; }
      if (items.length) {
        const response = await chrome.runtime.sendMessage({ type: 'XPT_ENQUEUE_DOWNLOADS', items });
        if (!response?.ok) throw new Error(response?.error || 'تعذر إنشاء قائمة التنزيل.');
        const parts = [`أُضيف ${response.queued || 0} ملف إلى قائمة التنزيل`];
        if (response.duplicates) parts.push(`تم تجاهل ${response.duplicates} مكرر`);
        if (errors.length) parts.push(`تعذر استخراج ${errors.length} فيديو`);
        notify(parts.join('؛ ') + '.');
      } else notify(errors[0] || 'بدأ تنزيل بث الفيديو.');
    } catch (error) {
      console.error('[X Power Tools] download failed:', error);
      notify(error?.message || 'تعذر بدء التنزيل.');
    }
  }

  function startDownloadRefresh() {
    stopDownloadRefresh();
    if (activePanelTab !== 'downloads' || popover?.hidden) return;
    downloadRefreshTimer = setInterval(() => {
      if (activePanelTab === 'downloads' && popover && !popover.hidden) refreshDownloadCenter();
      else stopDownloadRefresh();
    }, 1800);
  }

  function stopDownloadRefresh() {
    if (downloadRefreshTimer) clearInterval(downloadRefreshTimer);
    downloadRefreshTimer = null;
  }

  function formatBytes(value) {
    const bytes = Number(value) || 0;
    if (!bytes) return 'الحجم غير متاح';
    const units = ['B', 'KB', 'MB', 'GB'];
    let amount = bytes, unit = 0;
    while (amount >= 1024 && unit < units.length - 1) { amount /= 1024; unit++; }
    return `${amount.toFixed(unit ? 1 : 0)} ${units[unit]}`;
  }

  function downloadStatusLabel(status) {
    return ({ queued: 'في الانتظار', starting: 'جارٍ البدء', in_progress: 'قيد التنزيل', paused: 'متوقف مؤقتاً', complete: 'مكتمل', failed: 'فشل', cancelled: 'أُلغي' })[status] || status || 'غير معروف';
  }

  async function refreshDownloadCenter() {
    if (!popoverBody || !$('#xpt-download-list', popoverBody)) return;
    const response = await chrome.runtime.sendMessage({ type: 'XPT_GET_DOWNLOADS' });
    if (!response?.ok) { $('#xpt-download-status', popoverBody).textContent = response?.error || 'تعذر قراءة سجل التنزيلات.'; return; }
    const rows = response.history || [];
    const queued = rows.filter(item => item.status === 'queued' || item.status === 'starting').length;
    const active = rows.filter(item => item.status === 'in_progress').length;
    const completed = rows.filter(item => item.status === 'complete').length;
    const stats = $('#xpt-download-stats', popoverBody);
    if (stats) stats.innerHTML = `<div class="download-stat"><b>${queued}</b><span>قيد الانتظار</span></div><div class="download-stat"><b>${active}</b><span>قيد التنزيل</span></div><div class="download-stat"><b>${completed}</b><span>مكتملة</span></div>`;
    const list = $('#xpt-download-list', popoverBody);
    if (!list) return;
    list.replaceChildren();
    if (!rows.length) { const empty = document.createElement('p'); empty.className = 'muted'; empty.textContent = 'لا توجد تنزيلات بعد. استخدم زر التنزيل أسفل المنشور.'; list.appendChild(empty); }
    rows.slice(0, 60).forEach(item => {
      const card = document.createElement('div'); card.className = 'download-row';
      const top = document.createElement('div'); top.className = 'download-row-top';
      const name = document.createElement('span'); name.className = 'download-name'; name.textContent = (item.filename || 'وسيط X').split('/').pop();
      const status = document.createElement('strong'); status.textContent = downloadStatusLabel(item.status); top.append(name, status);
      const meta = document.createElement('div'); meta.className = 'download-meta';
      const total = Number(item.totalBytes) || 0, received = Number(item.bytesReceived) || 0;
      const pct = total > 0 ? Math.max(0, Math.min(100, Math.round(received / total * 100))) : (item.status === 'complete' ? 100 : 0);
      meta.textContent = `${item.quality ? item.quality + ' · ' : ''}${formatBytes(received)}${total ? ' / ' + formatBytes(total) : ''}${item.error ? ' · ' + item.error : ''}`;
      const track = document.createElement('div'); track.className = 'download-track';
      const fill = document.createElement('i'); fill.style.width = `${pct}%`; track.appendChild(fill);
      const actions = document.createElement('div'); actions.className = 'item-actions';
      if (item.status === 'failed' || item.status === 'cancelled') {
        const retry = document.createElement('button'); retry.type = 'button'; retry.textContent = 'إعادة المحاولة'; retry.dataset.action = 'retry-download'; retry.dataset.jobId = item.jobId; actions.appendChild(retry);
      }
      if (item.status === 'in_progress') {
        const pause = document.createElement('button'); pause.type = 'button'; pause.textContent = 'إيقاف مؤقت'; pause.dataset.action = 'pause-download'; pause.dataset.jobId = item.jobId; actions.appendChild(pause);
      }
      if (item.status === 'paused') {
        const resume = document.createElement('button'); resume.type = 'button'; resume.textContent = 'استئناف'; resume.dataset.action = 'resume-download'; resume.dataset.jobId = item.jobId; actions.appendChild(resume);
      }
      if (['queued', 'starting', 'in_progress', 'paused'].includes(item.status)) {
        const cancel = document.createElement('button'); cancel.type = 'button'; cancel.textContent = 'إلغاء'; cancel.dataset.action = 'cancel-download'; cancel.dataset.jobId = item.jobId; actions.appendChild(cancel);
      }
      if (allowedPreviewUrl(item.url)) {
        const preview = document.createElement('button'); preview.type = 'button'; preview.textContent = 'معاينة'; preview.dataset.action = 'preview-media'; preview.dataset.url = item.url; preview.dataset.kind = item.mediaType || 'image'; actions.appendChild(preview);
      }
      card.append(top, meta, track, actions);
      list.appendChild(card);
    });
  }

  function allowedPreviewUrl(value) {
    try { const u = new URL(value); return u.protocol === 'https:' && (u.hostname === 'pbs.twimg.com' || u.hostname === 'video.twimg.com'); } catch { return false; }
  }

  function showMediaPreview(url, kind = 'image') {
    if (!allowedPreviewUrl(url)) { notify('مصدر المعاينة غير مسموح.'); return; }
    let preview = $('#xpt-media-preview', popoverBody);
    if (!preview) { preview = document.createElement('div'); preview.id = 'xpt-media-preview'; preview.className = 'media-preview'; popoverBody.appendChild(preview); }
    preview.replaceChildren();
    if (kind === 'video' || new URL(url).hostname === 'video.twimg.com') {
      const video = document.createElement('video'); video.src = url; video.controls = true; video.playsInline = true; video.preload = 'metadata'; preview.appendChild(video);
    } else {
      const image = document.createElement('img'); image.src = url; image.alt = 'معاينة الوسائط'; preview.appendChild(image);
    }
  }

  async function retryDownloadJob(jobId) {
    const result = await chrome.runtime.sendMessage({ type: 'XPT_RETRY_DOWNLOAD', jobId });
    if (!result?.ok) notify(result?.error || 'تعذرت إعادة المحاولة.');
    else { notify('أُعيدت إضافة الملف إلى قائمة التنزيل.'); await refreshDownloadCenter(); }
  }

  async function cancelDownloadJob(jobId) {
    const result = await chrome.runtime.sendMessage({ type: 'XPT_CANCEL_DOWNLOAD', jobId });
    notify(result?.ok ? 'تم طلب إلغاء التنزيل.' : (result?.error || 'تعذر إلغاء التنزيل.'));
    await refreshDownloadCenter();
  }

  function getCurrentProfileHandle() {
    const first = location.pathname.split('/').filter(Boolean)[0] || '';
    const handle = normalizeHandle(first);
    const reserved = new Set(['home','explore','search','notifications','messages','i','settings','compose','hashtag','login','logout','premium','jobs','bookmarks','lists']);
    if (!/^[A-Za-z0-9_]{1,15}$/.test(handle) || reserved.has(handle.toLowerCase()) || /\/status\//i.test(location.pathname)) return '';
    return handle;
  }

  function collectProfileDomAssets(handle) {
    const root = $('[data-testid="primaryColumn"]') || $('main') || document;
    const assets = { avatar: '', banner: '' };
    const firstTweet = $('article[data-testid="tweet"]', root);
    const firstTweetTop = firstTweet?.getBoundingClientRect?.().top ?? Number.POSITIVE_INFINITY;
    const seenAvatar = [];
    const seenBanner = [];
    const cleanUrl = raw => {
      try { return getImageDownloadUrl(new URL(raw, location.href).href); } catch { return ''; }
    };
    const consider = (raw, node = null, semantic = '') => {
      if (!isXDownloadImageUrl(raw)) return;
      let path = '';
      try { path = new URL(raw, location.href).pathname; } catch { return; }
      if (node?.closest?.('article[data-testid="tweet"]')) return;
      if (node?.getBoundingClientRect) {
        const rect = node.getBoundingClientRect();
        // Avoid account cards or unrelated media that appear below the profile header.
        if (rect.top > firstTweetTop + 12) return;
      }
      const url = cleanUrl(raw);
      if (!url) return;
      const candidate = { url, semantic, area: node?.getBoundingClientRect ? Math.max(0, node.getBoundingClientRect().width * node.getBoundingClientRect().height) : 0,
        top: node?.getBoundingClientRect ? node.getBoundingClientRect().top : 0 };
      if (path.startsWith('/profile_images/')) seenAvatar.push(candidate);
      if (path.startsWith('/profile_banners/')) seenBanner.push(candidate);
    };

    const handlePath = `/${handle}`;
    for (const anchor of $$('a[href]', root)) {
      const href = (anchor.getAttribute('href') || '').split('?')[0];
      if (!href.startsWith(handlePath + '/') || !/(?:photo|header_photo)/i.test(href)) continue;
      const semantic = /header_photo/i.test(href) ? 'banner' : 'avatar';
      $$('img', anchor).forEach(image => consider(image.currentSrc || image.src || image.getAttribute('src') || '', image, semantic));
      $$('*', anchor).forEach(node => {
        const background = getComputedStyle(node).backgroundImage || '';
        const match = background.match(/url\(["']?(https:\/\/pbs\.twimg\.com\/[^"')]+)["']?\)/i);
        if (match) consider(match[1], node, semantic);
      });
    }

    // Profile avatar/header DOM can change between X releases, so inspect
    // semantic profile containers and loaded images in the profile header.
    const selectors = [
      '[data-testid^="UserAvatar-Container"]',
      '[data-testid*="UserProfileHeader"]',
      '[data-testid*="CoverPhoto"]',
      '[aria-label*="header photo" i]',
      '[aria-label*="صورة الغلاف"]',
      '[data-testid="primaryColumn"] header'
    ];
    const semanticNodes = new Set();
    for (const selector of selectors) {
      try { $$(selector, root).forEach(node => semanticNodes.add(node)); } catch {}
    }
    for (const node of semanticNodes) {
      if (node.matches?.('img')) consider(node.currentSrc || node.src || '', node, node.closest('[data-testid*="CoverPhoto"],[data-testid*="UserProfileHeader"]') ? 'banner' : 'avatar');
      $$('img', node).forEach(image => consider(image.currentSrc || image.src || '', image, node.closest?.('[data-testid*="CoverPhoto"],[aria-label*="header photo" i]') ? 'banner' : 'avatar'));
      const bg = getComputedStyle(node).backgroundImage || '';
      const match = bg.match(/url\(["']?(https:\/\/pbs\.twimg\.com\/[^"')]+)["']?\)/i);
      if (match) consider(match[1], node, /CoverPhoto|header photo/i.test(`${node.getAttribute('data-testid') || ''} ${node.getAttribute('aria-label') || ''}`) ? 'banner' : '');
    }

    // Last DOM fallback: elements above the first post, excluding tweet authors.
    for (const image of $$('img', root)) {
      if (image.closest('article[data-testid="tweet"]')) continue;
      consider(image.currentSrc || image.src || image.getAttribute('src') || '', image, '');
    }
    for (const node of $$('[style*="background-image"]', root)) {
      if (node.closest('article[data-testid="tweet"]')) continue;
      const match = (getComputedStyle(node).backgroundImage || '').match(/url\(["']?(https:\/\/pbs\.twimg\.com\/[^"')]+)["']?\)/i);
      if (match) consider(match[1], node, '');
    }

    const best = list => list.sort((a, b) => {
      const semanticBoostA = a.semantic ? 1 : 0;
      const semanticBoostB = b.semantic ? 1 : 0;
      return semanticBoostB - semanticBoostA || b.area - a.area || a.top - b.top;
    })[0]?.url || '';
    assets.avatar = best(seenAvatar);
    assets.banner = best(seenBanner);

    // Prefer URLs tied to the current profile's own DOM or GraphQL result.
    // Do not take the last banner from the global resource list: on SPA profile
    // changes that can belong to the profile visited just before this one.
    return assets;
  }

  async function collectProfileImageUrls() {
    const handle = getCurrentProfileHandle();
    if (!handle) return { handle: 'X', avatar: '', banner: '', urls: [] };
    const cached = await requestPageProfileAssets(handle, 1400);
    const dom = collectProfileDomAssets(handle);
    const avatar = cached?.avatar ? getImageDownloadUrl(cached.avatar) : dom.avatar;
    const banner = cached?.banner ? getImageDownloadUrl(cached.banner) : dom.banner;
    const urls = [...new Set([avatar, banner].filter(Boolean))];
    return { handle, avatar, banner, urls };
  }

  async function downloadProfileAssets() {
    const profile = await collectProfileImageUrls();
    const { handle, avatar, banner, urls } = profile;
    if (!urls.length) {
      notify('لم أستطع تحديد صور الحساب. افتح صفحة الحساب نفسها وانتظر اكتمال تحميل رأس الملف الشخصي، ثم جرّب مجدداً.');
      return;
    }
    const items = [];
    if (avatar) items.push({
      url: avatar,
      filename: `X-Power-Tools/avatars/${safeFilePart(handle)}-avatar.${imageExtension(avatar)}`,
      mediaType: 'image'
    });
    if (banner) items.push({
      url: banner,
      filename: `X-Power-Tools/banners/${safeFilePart(handle)}-banner.${imageExtension(banner)}`,
      mediaType: 'image'
    });
    const result = await chrome.runtime.sendMessage({ type: 'XPT_ENQUEUE_DOWNLOADS', items });
    if (!result?.ok) { notify(result?.error || 'تعذر إضافة صور الحساب إلى التنزيلات.'); return; }
    const detail = [avatar ? 'الصورة الشخصية' : '', banner ? 'البنر' : ''].filter(Boolean).join(' و');
    notify(`أُضيف ${detail} إلى قائمة التنزيل (${result.queued} ملف).`);
  }

  async function backupCurrentProfile() {
    const handle = getCurrentProfileHandle();
    if (!handle) { notify('افتح صفحة الحساب المراد حفظ بياناته أولاً.'); return; }
    const profileAssets = await collectProfileImageUrls();
    const nameNode = $('[data-testid="UserName"]') || $('[data-testid="User-Name"]');
    const bioNode = $('[data-testid="UserDescription"]');
    const profile = {
      handle: `@${handle}`,
      name: safeText(nameNode?.innerText || ''),
      bio: safeText(bioNode?.innerText || ''),
      capturedAt: new Date().toISOString(),
      profileUrl: `https://x.com/${handle}`,
      avatarUrl: profileAssets.avatar,
      bannerUrl: profileAssets.banner,
      imageUrls: profileAssets.urls
    };
    createDownload(`x-power-tools-profile-${handle}-${new Date().toISOString().slice(0,10)}.json`, JSON.stringify(profile, null, 2), 'application/json;charset=utf-8');
    await downloadProfileAssets();
  }

  async function downloadVisiblePageMedia(mode = 'profile') {
    const pageRoot = $('[data-testid="primaryColumn"]') || $('main') || document;
    const articles = $$('article[data-testid="tweet"]', pageRoot);
    if (!articles.length) { notify('لا توجد منشورات محمّلة في الصفحة.'); return; }
    const firstPath = location.pathname.split('/').filter(Boolean)[0] || '';
    const reserved = new Set(['home','explore','search','notifications','messages','i','settings','compose','hashtag']);
    const currentProfile = mode === 'profile' && !reserved.has(firstPath.toLowerCase()) && !/status/.test(location.pathname) ? firstPath.replace(/^@/, '') : '';
    if (mode === 'profile' && !currentProfile) { notify('افتح صفحة الحساب أولاً لعرض وسائطه.'); return; }
    if (mode === 'thread' && !/\/status\/\d+/.test(location.pathname)) { notify('افتح صفحة تغريدة أو ثريد أولاً.'); return; }
    const items = [];
    const errors = [];
    for (const article of articles) {
      const data = tweetData(article);
      if (currentProfile && data.handle.toLowerCase() !== `@${currentProfile}`.toLowerCase()) continue;
      items.push(...downloadItemsForTweet(data));
      const videos = $$('video', article);
      const id = getTweetIdFromArticle(article);
      const mediaFolder = mode === 'thread' ? 'threads' : mode === 'profile' ? 'profile-media' : 'visible-media';
      for (let index = 0; index < videos.length; index++) {
        const node = videos[index];
        const direct = [node.currentSrc, node.src, ...$$('source', node).map(source => source.src)].find(isDirectMp4);
        if (direct) { items.push({ url: direct, filename: `X-Power-Tools/${mediaFolder}/${safeFilePart(data.handle)}-${id}-${index+1}.mp4`, mediaType: 'video' }); continue; }
        try {
          const resolved = await resolveVideoChoices(id, node.poster || '', index);
          const best = resolved.mp4Variants?.[0];
          if (best) items.push({ url: best.url, filename: `X-Power-Tools/${mediaFolder}/${safeFilePart(data.handle)}-${id}-${index+1}.mp4`, mediaType: 'video', quality: qualityLabel(best) });
          else if (resolved.hlsVariants?.[0]) items.push({ url: resolved.hlsVariants[0].url, filename: `X-Power-Tools/${mediaFolder}/${safeFilePart(data.handle)}-${id}-${index+1}.mp4`, mediaType: 'hls', quality: 'بث HLS' });
          else errors.push(`${id || 'منشور'}: لا توجد نسخة فيديو متاحة.`);
        } catch (error) {
          const fallbackPlaylist = videos.length === 1 ? getRecentHlsPlaylists(1)[0] : '';
          if (fallbackPlaylist && isHlsPlaylistUrl(fallbackPlaylist)) {
            items.push({ url: fallbackPlaylist, filename: `X-Power-Tools/${mediaFolder}/${safeFilePart(data.handle)}-${id}-1.mp4`, mediaType: 'hls', quality: 'HLS من مشغّل X' });
          } else errors.push(error?.message || 'تعذر استخراج فيديو.');
        }
      }
    }
    if (!items.length) { notify(errors[0] || (mode === 'thread' ? 'لم أجد وسائط في منشورات الثريد المحمّلة.' : 'لم أجد وسائط في منشورات الحساب المحمّلة.')); return; }
    const result = await chrome.runtime.sendMessage({ type: 'XPT_ENQUEUE_DOWNLOADS', items });
    if (result?.ok) notify(`أُضيف ${result.queued} ملف إلى قائمة التنزيل${result.duplicates ? `؛ تم تجاهل ${result.duplicates} مكرر` : ''}${errors.length ? `؛ تعذر استخراج ${errors.length} فيديو` : ''}.`);
    else notify(result?.error || 'تعذر إنشاء قائمة التنزيل.');
  }

  async function downloadThreadMedia() { await downloadVisiblePageMedia('thread'); }
  async function downloadProfileMedia() { await downloadVisiblePageMedia('profile'); }

  function ensureMediaHoverButton() {
    if (mediaHoverHost?.isConnected) return;
    mediaHoverHost = document.createElement('div');
    mediaHoverHost.id = 'xpt-media-hover-root';
    mediaHoverHost.dataset.xptOwned = 'true';
    const shadow = mediaHoverHost.attachShadow({ mode: 'open' });
    const style = document.createElement('style'); style.textContent = MEDIA_HOVER_CSS;
    mediaHoverButton = document.createElement('button');
    mediaHoverButton.type = 'button';
    mediaHoverButton.title = 'تنزيل هذه الوسائط';
    mediaHoverButton.setAttribute('aria-label', 'تنزيل هذه الوسائط');
    mediaHoverButton.innerHTML = ICONS.download;
    shadow.append(style, mediaHoverButton);
    mediaHoverButton.addEventListener('click', event => {
      event.preventDefault(); event.stopPropagation();
      if (hoveredMediaInfo) downloadSingleMedia(hoveredMediaInfo);
    });
    document.documentElement.appendChild(mediaHoverHost);
  }

  function hideMediaHoverButton() {
    if (mediaHoverButton) mediaHoverButton.classList.remove('visible');
    hoveredMediaInfo = null;
  }

  function showMediaHoverButton(info) {
    if (!info?.node?.isConnected || !mediaHoverHost) return;
    const rect = info.node.getBoundingClientRect();
    if (rect.width < 18 || rect.height < 18 || rect.bottom < 0 || rect.top > innerHeight || rect.right < 0 || rect.left > innerWidth) {
      hideMediaHoverButton(); return;
    }
    hoveredMediaInfo = info;
    const left = Math.max(5, Math.min(innerWidth - 36, rect.left + rect.width - 37));
    const top = Math.max(5, Math.min(innerHeight - 36, rect.top + 6));
    mediaHoverButton.style.left = `${left}px`;
    mediaHoverButton.style.top = `${top}px`;
    mediaHoverButton.classList.add('visible');
    mediaHoverButton.title = info.kind === 'avatar' ? 'تنزيل الصورة الشخصية' : info.kind === 'banner' ? 'تنزيل البنر' : info.kind.startsWith('video') ? 'تنزيل الفيديو' : 'تنزيل الصورة';
  }

  function onMediaPointerOver(event) {
    if (mediaHoverHost?.contains(event.target)) return;
    const info = findMediaInfo(event.target);
    if (!info) return;
    clearTimeout(mediaHoverHideTimer);
    ensureMediaHoverButton();
    showMediaHoverButton(info);
  }

  function onMediaPointerOut(event) {
    if (mediaHoverHost?.contains(event.relatedTarget)) return;
    const next = event.relatedTarget instanceof Element ? findMediaInfo(event.relatedTarget) : null;
    if (next) { showMediaHoverButton(next); return; }
    clearTimeout(mediaHoverHideTimer);
    mediaHoverHideTimer = setTimeout(hideMediaHoverButton, 160);
  }

  function onMediaScroll() {
    if (!hoveredMediaInfo?.node?.isConnected) { hideMediaHoverButton(); return; }
    showMediaHoverButton(hoveredMediaInfo);
  }

  async function saveTweet(data) {
    if (!data.text && !data.imageUrls.length && !data.videoUrls.length && !data.hasVideoElement) { notify('لم أستطع قراءة محتوى هذا المنشور.'); return; }
    const archive = await getData(STORE.archive, []);
    const key = /\/status\/\d+/.test(data.url) ? data.url : `${data.handle}|${data.text}`;
    if (archive.some(item => {
      const existingKey = /\/status\/\d+/.test(item.url || '') ? item.url : `${item.handle}|${item.text}`;
      return existingKey === key;
    })) { notify('هذا المنشور محفوظ مسبقاً.'); return; }
    archive.unshift({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      text: data.text.slice(0, 12_000), handle: data.handle, name: data.name,
      url: data.url, timestamp: data.timestamp,
      imageUrls: data.imageUrls, videoUrls: data.videoUrls, videoPlaylistUrls: data.videoPlaylistUrls || [],
      savedAt: new Date().toISOString()
    });
    try {
      await setData(STORE.archive, archive.slice(0, 400));
      notify('تم حفظ المنشور في الأرشيف المحلي.');
    } catch (error) {
      console.error('[X Power Tools] archive write failed:', error);
      notify('تعذر الحفظ؛ قد تكون مساحة التخزين ممتلئة.');
    }
  }

  async function copyText(value) {
    const text = String(value || '');
    if (!text) { notify('لا يوجد نص لنسخه.'); return; }
    try {
      await navigator.clipboard.writeText(text);
      notify('تم النسخ.');
    } catch {
      const area = document.createElement('textarea');
      area.value = text;
      area.style.position = 'fixed'; area.style.opacity = '0'; area.style.pointerEvents = 'none';
      document.body.appendChild(area); area.select();
      let copied = false;
      try { copied = document.execCommand('copy'); } catch { copied = false; }
      area.remove();
      notify(copied ? 'تم النسخ.' : 'تعذر النسخ؛ تحقق من إذن الحافظة.');
    }
  }

  async function openTranslation(data, anchor) {
    ensureOverlay();
    const token = ++activeTranslationToken;
    activePanelTab = 'tools';
    setPanelFrame('ترجمة التغريدة', 'داخل X');
    popover.hidden = false;
    positionPanel(anchor);
    popover.querySelector('.tabs')?.remove();
    popoverBody = $('#xpt-panel-body', popover);
    popoverBody.innerHTML = `<h3>النص الأصلي</h3><p class="original" id="xpt-translation-source"></p><p class="muted">عند المتابعة، يُرسل نص التغريدة إلى خدمة ترجمة Google لترجمته إلى العربية. لن يتم فتح موقع آخر.</p><div class="statusline" id="xpt-translation-status">جارٍ الترجمة…</div><div class="translation" id="xpt-translation-result" hidden></div><div class="actions"><button type="button" class="secondary" data-action="copy-translation-source">نسخ النص الأصلي</button><button type="button" class="primary" data-action="copy-translation-result" disabled>نسخ الترجمة</button></div>`;
    $('#xpt-translation-source', popoverBody).textContent = data.text || 'لا يوجد نص في هذا المنشور.';
    if (!data.text) { $('#xpt-translation-status', popoverBody).textContent = 'لا يوجد نص لترجمته.'; return; }
    try {
      const response = await chrome.runtime.sendMessage({ type: 'XPT_TRANSLATE_TEXT', text: data.text.slice(0, 6000) });
      if (token !== activeTranslationToken || popover.hidden) return;
      if (!response?.ok || !response.translation) throw new Error(response?.error || 'translation unavailable');
      $('#xpt-translation-status', popoverBody).textContent = 'اكتملت الترجمة';
      const result = $('#xpt-translation-result', popoverBody);
      result.hidden = false; result.textContent = response.translation;
      const copyButton = $('[data-action="copy-translation-result"]', popoverBody);
      copyButton.disabled = false;
      copyButton.dataset.text = response.translation;
    } catch (error) {
      console.warn('[X Power Tools] translation unavailable:', error);
      if (token !== activeTranslationToken || popover.hidden) return;
      $('#xpt-translation-status', popoverBody).textContent = 'تعذرت الترجمة حالياً. جرّب مرة أخرى لاحقاً.';
    }
  }

  function refreshTweetToolbar(article) {
    if (!article?.isConnected) return;
    const host = $('.xpt-tweet-tools-host', article);
    if (!host?.shadowRoot) return;
    const data = tweetData(article);
    const downloadButton = $('[data-action="download"]', host.shadowRoot);
    if (downloadButton) {
      const hasMedia = Boolean(data.imageUrls.length || data.videoUrls.length || data.hasVideoElement);
      downloadButton.hidden = !hasMedia;
      downloadButton.title = data.videoUrls.length || data.imageUrls.length || data.hasVideoElement
        ? 'تنزيل الصور والفيديوهات؛ يشمل بث HLS عند توفره'
        : 'تنزيل وسائط المنشور';
      downloadButton.setAttribute('aria-label', downloadButton.title);
    }
  }

  function findTweetActionAnchor(article) {
    const groups = $$('[role="group"]', article);
    let best = null;
    let bestScore = 0;
    const actionWords = /reply|repost|retweet|like|view|share|bookmark|رد|إعادة|إعجاب|مشاهدة|مشاركة|حفظ|تعليق/i;
    for (const group of groups) {
      const controls = $$('button', group);
      if (!controls.length) continue;
      const labels = [group.getAttribute('aria-label') || '', ...controls.map(button => button.getAttribute('aria-label') || button.innerText || '')].join(' ');
      let score = controls.length;
      if (actionWords.test(labels)) score += 5;
      if (controls.some(button => /reply|retweet|like|share|رد|إعجاب|إعادة|مشاركة/i.test(button.getAttribute('data-testid') || ''))) score += 5;
      if (score > bestScore) { best = group; bestScore = score; }
    }
    if (!best) return null;
    // X nests its engagement row in one or more wrappers. Place our bar after
    // the immediate wrapper (or after the group when it is directly in article)
    // so it follows native actions instead of joining the tweet header row.
    let anchor = best;
    let wrapper = best.parentElement;
    // Keep climbing through horizontal wrappers until the next parent is a
    // vertical tweet-content stack. This avoids placing the tools beside the
    // native action buttons in X's nested flex rows.
    for (let depth = 0; wrapper && wrapper !== article && depth < 4; depth++) {
      const parent = wrapper.parentElement;
      if (!parent || parent === article) return wrapper;
      const layout = getComputedStyle(parent);
      if ((layout.display === 'flex' && layout.flexDirection === 'column') || layout.display === 'grid') {
        return wrapper;
      }
      anchor = wrapper;
      wrapper = parent;
    }
    return anchor !== best ? anchor : (best.parentElement && best.parentElement !== article ? best.parentElement : best);
  }

  function mountTweetToolbar(article, host) {
    const anchor = findTweetActionAnchor(article);
    if (!anchor || anchor === article || !anchor.parentElement) {
      if (host.parentElement !== article || host !== article.lastElementChild) article.appendChild(host);
      return;
    }
    if (host.parentElement !== anchor.parentElement || host.previousElementSibling !== anchor) {
      anchor.insertAdjacentElement('afterend', host);
    }
  }

  function createTweetToolbar(article) {
    if (!article?.isConnected) return;
    const existing = $('.xpt-tweet-tools-host', article);
    if (article.dataset.xptToolbar === '1' && existing) {
      mountTweetToolbar(article, existing);
      refreshTweetToolbar(article);
      return;
    }
    if (existing) existing.remove();
    delete article.dataset.xptToolbar;

    const data = tweetData(article);
    if (!data.text && !data.imageUrls.length && !data.videoUrls.length && !data.hasVideoElement) return;

    const host = document.createElement('div');
    host.className = 'xpt-tweet-tools-host';
    host.setAttribute('data-xpt-owned', 'true');
    const shadow = host.attachShadow({ mode: 'open' });
    const style = document.createElement('style'); style.textContent = TOOLBAR_CSS;
    const bar = document.createElement('div'); bar.className = 'bar'; bar.setAttribute('role', 'toolbar'); bar.setAttribute('aria-label', 'أدوات التغريدة');

    const actions = [
      { action: 'save', title: 'حفظ التغريدة', icon: ICONS.save },
      { action: 'copy', title: 'نسخ نص التغريدة', icon: ICONS.copy },
      { action: 'translate', title: 'ترجمة إلى العربية', icon: ICONS.translate },
      { action: 'download', title: 'تنزيل الصور والفيديو المباشر', icon: ICONS.download },
      { action: 'more', title: 'المزيد من الأدوات', icon: ICONS.more }
    ];

    actions.forEach(item => {
      const button = document.createElement('button');
      button.type = 'button'; button.className = `tool ${item.action === 'more' ? 'more' : ''}`;
      button.dataset.action = item.action; button.title = item.title; button.setAttribute('aria-label', item.title);
      if (item.action === 'download' && !(data.imageUrls.length || data.videoUrls.length || data.hasVideoElement)) button.hidden = true;
      button.innerHTML = item.icon;
      bar.appendChild(button);
    });

    shadow.append(style, bar);
    host.addEventListener('click', event => {
      const button = event.composedPath().find(node => node instanceof HTMLButtonElement && node.dataset?.action);
      if (!button) return;
      event.preventDefault(); event.stopPropagation();
      const current = tweetData(article);
      const action = button.dataset.action;
      if (action === 'save') saveTweet(current);
      else if (action === 'copy') copyText(current.text);
      else if (action === 'translate') openTranslation(current, button);
      else if (action === 'download') downloadTweetMedia(current, article);
      else if (action === 'more') openToolsPanel(button);
    });

    mountTweetToolbar(article, host);
    article.dataset.xptToolbar = '1';
  }

  function processTweets(root = document) {
    if (!root || (root.nodeType !== Node.ELEMENT_NODE && root !== document)) return;
    if (root instanceof Element) {
      const parentTweet = root.matches('article[data-testid="tweet"]')
        ? root
        : root.closest('article[data-testid="tweet"]');
      if (parentTweet) createTweetToolbar(parentTweet);
      if (root.matches('.xpt-tweet-tools-host')) return;
    }
    if (root.querySelectorAll) $$('article[data-testid="tweet"]', root).forEach(createTweetToolbar);
  }

  async function handleAccountSubmit(form) {
    const handle = normalizeHandle(form.elements.handle.value);
    const note = safeText(form.elements.note.value);
    if (!/^[A-Za-z0-9_]{1,15}$/.test(handle)) { notify('اكتب اسم حساب صحيحاً (حتى 15 حرفاً أو رقماً أو _).'); return; }
    const accounts = await getData(STORE.accounts, []);
    if (accounts.some(item => item.handle.toLowerCase() === `@${handle}`.toLowerCase())) { notify('هذا الحساب موجود في قائمتك.'); return; }
    accounts.unshift({ handle: `@${handle}`, note, addedAt: new Date().toISOString() });
    try {
      await setData(STORE.accounts, accounts.slice(0, 250));
      form.reset(); renderAccountItems(accounts); notify('تم حفظ الحساب وملاحظته.');
    } catch (error) { console.error(error); notify('تعذر حفظ الحساب.'); }
  }

  async function handleAccountEditSubmit(form) {
    const handle = form.dataset.handle;
    const note = safeText(form.elements.note.value);
    const accounts = await getData(STORE.accounts, []);
    const updated = accounts.map(item => item.handle === handle ? { ...item, note, updatedAt: new Date().toISOString() } : item);
    await setData(STORE.accounts, updated);
    editingHandle = null;
    renderAccountItems(updated);
    notify('تم تحديث الملاحظة.');
  }

  async function onOverlaySubmit(event) {
    const form = event.target;
    if (form.id === 'xpt-search-form') {
      event.preventDefault();
      renderSearchResults(searchVisibleTweets(form));
      return;
    }
    if (form.id === 'xpt-account-form') { event.preventDefault(); await handleAccountSubmit(form); return; }
    if (form.dataset.form === 'edit-account') { event.preventDefault(); await handleAccountEditSubmit(form); }
  }

  async function onOverlayClick(event) {
    const tab = event.target.closest('[data-tab]');
    if (tab) { await selectPanelTab(tab.dataset.tab); return; }
    const button = event.target.closest('[data-action]');
    if (!button) return;
    const action = button.dataset.action;

    if (action === 'close') { closePanel(); return; }
    if (action === 'go-archive') { await selectPanelTab('archive'); return; }
    if (action === 'go-search') { await selectPanelTab('search'); return; }
    if (action === 'go-accounts') { await selectPanelTab('accounts'); return; }
    if (action === 'go-export') { await selectPanelTab('export'); return; }
    if (action === 'go-downloads') { await selectPanelTab('downloads'); return; }
    if (action === 'refresh-downloads') { await refreshDownloadCenter(); return; }
    if (action === 'download-visible-media') { await downloadVisiblePageMedia('visible'); return; }
    if (action === 'download-profile-media') { await downloadProfileMedia(); return; }
    if (action === 'download-thread-media') { await downloadThreadMedia(); return; }
    if (action === 'pause-download') { const result = await chrome.runtime.sendMessage({ type: 'XPT_PAUSE_DOWNLOAD', jobId: button.dataset.jobId }); notify(result?.ok ? 'تم إيقاف التنزيل مؤقتاً.' : (result?.error || 'تعذر الإيقاف المؤقت.')); await refreshDownloadCenter(); return; }
    if (action === 'resume-download') { const result = await chrome.runtime.sendMessage({ type: 'XPT_RESUME_DOWNLOAD', jobId: button.dataset.jobId }); notify(result?.ok ? 'تم استئناف التنزيل.' : (result?.error || 'تعذر الاستئناف.')); await refreshDownloadCenter(); return; }
    if (action === 'download-profile-assets') { await downloadProfileAssets(); return; }
    if (action === 'backup-profile') { backupCurrentProfile(); return; }
    if (action === 'retry-download') { await retryDownloadJob(button.dataset.jobId); return; }
    if (action === 'cancel-download') { await cancelDownloadJob(button.dataset.jobId); return; }
    if (action === 'choose-video-quality') { await queueChosenVideo(button); return; }
    if (action === 'preview-media') { showMediaPreview(button.dataset.url, button.dataset.kind); return; }
    if (action === 'download-all-variants') { await queueAllTweetMedia(pendingVideoContext); return; }
    if (action === 'export-txt') { exportVisibleTweets('txt'); return; }
    if (action === 'export-html') { exportVisibleTweets('html'); return; }
    if (action === 'export-both') { exportVisibleTweets('both'); return; }
    if (action === 'copy-search-query') {
      const form = $('#xpt-search-form', popoverBody);
      const query = form ? buildSearchQuery(form) : '';
      if (!query) { notify('أدخل معياراً واحداً على الأقل أولاً.'); return; }
      await copyText(query);
      return;
    }
    if (action === 'focus-search-result' || action === 'copy-search-result') {
      const entry = lastSearchResults[Number(button.dataset.index)];
      if (!entry) return;
      if (action === 'copy-search-result') await copyText(entry.data.text);
      else {
        closePanel();
        entry.article.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      return;
    }
    if (action === 'copy-archive' || action === 'copy-archive-url' || action === 'delete-archive') {
      const archive = await getData(STORE.archive, []);
      const item = archive.find(entry => entry.id === button.dataset.id);
      if (!item) return;
      if (action === 'copy-archive') await copyText(item.text);
      if (action === 'copy-archive-url') await copyText(item.url);
      if (action === 'delete-archive') {
        const updated = archive.filter(entry => entry.id !== item.id);
        await setData(STORE.archive, updated);
        renderArchiveItems(updated, $('#xpt-archive-filter', popoverBody)?.value || '');
        notify('تم حذف المنشور من الأرشيف.');
      }
      return;
    }
    if (action === 'edit-account') {
      editingHandle = button.dataset.handle;
      renderAccountItems(await getData(STORE.accounts, []));
      return;
    }
    if (action === 'cancel-edit-account') {
      editingHandle = null;
      renderAccountItems(await getData(STORE.accounts, []));
      return;
    }
    if (action === 'copy-account') { await copyText(button.dataset.handle); return; }
    if (action === 'delete-account') {
      const accounts = (await getData(STORE.accounts, [])).filter(item => item.handle !== button.dataset.handle);
      await setData(STORE.accounts, accounts);
      renderAccountItems(accounts); notify('تمت إزالة الحساب من قائمتك.');
      return;
    }
    if (action === 'copy-translation-source') {
      const value = $('#xpt-translation-source', popoverBody)?.textContent || '';
      await copyText(value); return;
    }
    if (action === 'copy-translation-result') {
      const value = button.dataset.text || $('#xpt-translation-result', popoverBody)?.textContent || '';
      await copyText(value); return;
    }
  }

  function boot() {
    processTweets();
    document.addEventListener('pointerover', onMediaPointerOver, true);
    document.addEventListener('pointerout', onMediaPointerOut, true);
    window.addEventListener('scroll', onMediaScroll, true);
    window.addEventListener('resize', onMediaScroll, { passive: true });
    let scheduled = false;
    const pendingTweets = new Set();
    const observer = new MutationObserver(mutations => {
      for (const mutation of mutations) {
        const target = mutation.target instanceof Element ? mutation.target : mutation.target.parentElement;
        const parentTweet = target?.closest?.('article[data-testid="tweet"]');
        if (parentTweet) pendingTweets.add(parentTweet);
        for (const node of mutation.addedNodes) {
          if (node.nodeType !== Node.ELEMENT_NODE || node.hasAttribute('data-xpt-owned')) continue;
          if (node.matches?.('article[data-testid="tweet"]')) pendingTweets.add(node);
          const nested = node.querySelectorAll?.('article[data-testid="tweet"]');
          if (nested) nested.forEach(article => pendingTweets.add(article));
          const ancestor = node.closest?.('article[data-testid="tweet"]');
          if (ancestor) pendingTweets.add(ancestor);
        }
      }
      if (scheduled || !pendingTweets.size) return;
      scheduled = true;
      requestAnimationFrame(() => {
        scheduled = false;
        const batch = [...pendingTweets];
        pendingTweets.clear();
        batch.forEach(createTweetToolbar);
      });
    });
    observer.observe(document.body, { childList: true, subtree: true });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true });
  else boot();
})();
