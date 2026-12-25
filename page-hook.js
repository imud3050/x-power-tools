(() => {
  'use strict';
  if (window.__XPT_PAGE_HOOK_V221__) return;
  window.__XPT_PAGE_HOOK_V221__ = true;

  const SOURCE = 'xpt-page-hook-v221';
  const CACHE_KEY = '__XPT_MEDIA_CACHE_V221__';
  const PROFILE_CACHE_KEY = '__XPT_PROFILE_CACHE_V221__';
  const cache = window[CACHE_KEY] || (window[CACHE_KEY] = Object.create(null));
  const profileCache = window[PROFILE_CACHE_KEY] || (window[PROFILE_CACHE_KEY] = Object.create(null));
  const MAX_CACHE = 180;
  const MAX_PROFILE_CACHE = 80;
  const MAX_SCAN_NODES = 55000;

  const safeUrl = (value, kind) => {
    try {
      const url = new URL(value);
      if (url.protocol !== 'https:') return false;
      if (kind === 'mp4') return url.hostname === 'video.twimg.com' && /\.mp4$/i.test(url.pathname);
      if (kind === 'hls') return url.hostname === 'video.twimg.com' && /\.m3u8$/i.test(url.pathname);
      if (kind === 'poster') return url.hostname === 'pbs.twimg.com';
    } catch {}
    return false;
  };

  function getMediaArray(obj) {
    const candidates = [
      obj?.legacy?.extended_entities?.media,
      obj?.legacy?.entities?.media,
      obj?.extended_entities?.media,
      obj?.entities?.media,
      obj?.mediaDetails,
      obj?.extendedEntities?.media,
      obj?.legacy?.extendedEntities?.media
    ];
    for (const list of candidates) if (Array.isArray(list) && list.length) return list;
    return [];
  }

  function variantsFor(media) {
    const variants = media?.video_info?.variants || media?.videoInfo?.variants || [];
    return variants.filter(v => safeUrl(v?.url, 'mp4') || safeUrl(v?.url, 'hls'))
      .map(v => {
        let path = '';
        try { path = new URL(v.url).pathname; } catch {}
        const dims = path.match(/(?:^|\/)(\d{3,4})x(\d{3,4})(?:\/|$)/);
        // Prefer per-variant dimensions. original_info describes the source asset,
        // not necessarily the rendition currently offered by this variant.
        return {
          url: String(v.url),
          type: safeUrl(v.url, 'mp4') ? 'mp4' : 'hls',
          bitrate: Number(v.bitrate) || 0,
          contentType: String(v.content_type || v.contentType || ''),
          width: Number(dims?.[1]) || Number(media?.original_info?.width || media?.originalInfo?.width) || 0,
          height: Number(dims?.[2]) || Number(media?.original_info?.height || media?.originalInfo?.height) || 0
        };
      });
  }

  function tweetIdOf(obj) {
    const candidates = [obj?.rest_id, obj?.id_str, obj?.legacy?.id_str, obj?.id, obj?.tweet_id];
    for (const value of candidates) {
      const match = String(value ?? '').match(/^\d{5,25}$/);
      if (match) return match[0];
    }
    return '';
  }

  function posterOf(media) {
    const value = media?.media_url_https || media?.media_url || media?.thumbnail_url || media?.poster;
    return safeUrl(value, 'poster') ? String(value) : '';
  }

  function storeTweet(id, mediaList) {
    if (!id || !Array.isArray(mediaList)) return;
    const videos = [];
    for (const media of mediaList) {
      const variants = variantsFor(media);
      if (!variants.some(v => v.type === 'mp4' || v.type === 'hls')) continue;
      videos.push({
        poster: posterOf(media),
        mediaId: String(media?.id_str || media?.id || ''),
        type: String(media?.type || 'video'),
        variants
      });
    }
    if (!videos.length) return;
    cache[id] = { updatedAt: Date.now(), videos };
    const keys = Object.keys(cache);
    if (keys.length > MAX_CACHE) {
      keys.sort((a, b) => (cache[a]?.updatedAt || 0) - (cache[b]?.updatedAt || 0));
      for (const key of keys.slice(0, keys.length - MAX_CACHE)) delete cache[key];
    }
    window.postMessage({ source: SOURCE, type: 'MEDIA_CACHED', tweetId: id, videos }, location.origin);
  }

  function normalizeHandle(value) {
    return String(value || '').replace(/^@+/, '').trim().toLowerCase();
  }

  function safeProfileAsset(value, type) {
    try {
      const url = new URL(String(value || ''));
      if (url.protocol !== 'https:' || url.hostname !== 'pbs.twimg.com') return '';
      const expected = type === 'banner' ? '/profile_banners/' : '/profile_images/';
      return url.pathname.startsWith(expected) ? url.href : '';
    } catch { return ''; }
  }

  function storeProfile(current) {
    const legacy = current?.legacy && typeof current.legacy === 'object' ? current.legacy : current;
    const handle = normalizeHandle(
      legacy?.screen_name || legacy?.screenName || current?.screen_name || current?.screenName ||
      current?.user?.screen_name || current?.user?.legacy?.screen_name
    );
    if (!/^[a-z0-9_]{1,15}$/.test(handle)) return;

    const avatar = safeProfileAsset(
      legacy?.profile_image_url_https || legacy?.profile_image_url || current?.profile_image_url_https ||
      current?.profile_image_url || current?.user?.legacy?.profile_image_url_https,
      'avatar'
    );
    const banner = safeProfileAsset(
      legacy?.profile_banner_url || legacy?.profile_banner_url_https || current?.profile_banner_url ||
      current?.profile_banner_url_https || current?.user?.legacy?.profile_banner_url,
      'banner'
    );
    if (!avatar && !banner) return;

    const previous = profileCache[handle] || {};
    const value = {
      handle,
      avatar: avatar || previous.avatar || '',
      banner: banner || previous.banner || '',
      updatedAt: Date.now()
    };
    profileCache[handle] = value;
    const keys = Object.keys(profileCache);
    if (keys.length > MAX_PROFILE_CACHE) {
      keys.sort((a, b) => (profileCache[a]?.updatedAt || 0) - (profileCache[b]?.updatedAt || 0));
      for (const key of keys.slice(0, keys.length - MAX_PROFILE_CACHE)) delete profileCache[key];
    }
    window.postMessage({ source: SOURCE, type: 'PROFILE_CACHED', profile: value }, location.origin);
  }

  function inspect(data) {
    if (!data || typeof data !== 'object') return;
    const stack = [data];
    const seen = new WeakSet();
    let scanned = 0;
    while (stack.length && scanned++ < MAX_SCAN_NODES) {
      const current = stack.pop();
      if (!current || typeof current !== 'object' || seen.has(current)) continue;
      seen.add(current);
      storeProfile(current);
      const mediaList = getMediaArray(current);
      if (mediaList.length) {
        const id = tweetIdOf(current) || tweetIdOf(current?.legacy) || tweetIdOf(current?.tweet);
        if (id) storeTweet(id, mediaList);
      }
      if (Array.isArray(current)) {
        for (let i = 0; i < current.length; i++) {
          const item = current[i];
          if (item && typeof item === 'object') stack.push(item);
        }
      } else {
        const values = Object.values(current);
        for (let i = 0; i < values.length; i++) {
          const item = values[i];
          if (item && typeof item === 'object') stack.push(item);
        }
      }
    }
  }

  function isRelevant(value) {
    if (!value) return false;
    try {
      const url = new URL(String(value), location.href);
      const host = url.hostname.toLowerCase();
      const xHost = host === 'x.com' || host.endsWith('.x.com') || host === 'twitter.com' || host.endsWith('.twitter.com');
      return (xHost && (url.pathname.includes('/graphql/') || url.pathname.startsWith('/i/api/1.1/'))) ||
        host === 'cdn.syndication.twimg.com' || host === 'api.x.com' || host === 'api.twitter.com';
    } catch { return false; }
  }

  function inspectText(text) {
    if (typeof text !== 'string' || text.length < 10 || text.length > 25_000_000) return;
    if (!text.includes('video_info') && !text.includes('mediaDetails') && !text.includes('extended_entities') &&
        !text.includes('profile_image_url') && !text.includes('profile_banner_url')) return;
    try { inspect(JSON.parse(text)); } catch {}
  }

  function patchFetchResponses() {
    if (typeof window.fetch === 'function' && !window.fetch.__xptWrapped) {
      const originalFetch = window.fetch;
      const wrappedFetch = function (...args) {
        let requestUrl = '';
        try {
          const input = args[0];
          requestUrl = typeof input === 'string' || input instanceof URL ? String(input) : String(input?.url || '');
        } catch {}
        return originalFetch.apply(this, args).then(response => {
          const targetUrl = response?.url || requestUrl;
          if (isRelevant(targetUrl) && response?.ok) {
            // Inspect a clone so the site's own response body remains untouched.
            try { response.clone().json().then(inspect).catch(() => {}); } catch {}
          }
          return response;
        });
      };
      Object.defineProperty(wrappedFetch, '__xptWrapped', { value: true });
      window.fetch = wrappedFetch;
    }
    if (typeof Response === 'undefined') return;
    const originalJson = Response.prototype.json;
    if (originalJson && !originalJson.__xptWrapped) {
      const wrapped = async function (...args) {
        const data = await originalJson.apply(this, args);
        if (isRelevant(this.url)) queueMicrotask(() => inspect(data));
        return data;
      };
      Object.defineProperty(wrapped, '__xptWrapped', { value: true });
      Response.prototype.json = wrapped;
    }
    const originalText = Response.prototype.text;
    if (originalText && !originalText.__xptWrapped) {
      const wrapped = async function (...args) {
        const text = await originalText.apply(this, args);
        if (isRelevant(this.url)) queueMicrotask(() => inspectText(text));
        return text;
      };
      Object.defineProperty(wrapped, '__xptWrapped', { value: true });
      Response.prototype.text = wrapped;
    }
  }

  function patchXhr() {
    if (typeof XMLHttpRequest === 'undefined') return;
    const proto = XMLHttpRequest.prototype;
    if (proto.send?.__xptWrapped) return;
    const originalOpen = proto.open;
    const originalSend = proto.send;
    proto.open = function (method, url, ...rest) {
      this.__xptUrl = String(url || '');
      return originalOpen.call(this, method, url, ...rest);
    };
    const wrappedSend = function (...args) {
      if (!this.__xptInspectAttached && isRelevant(this.__xptUrl)) {
        this.__xptInspectAttached = true;
        this.addEventListener('loadend', () => {
          try {
            if (this.responseType === 'json' && this.response) inspect(this.response);
            else if (!this.responseType || this.responseType === 'text') inspectText(this.responseText);
          } catch {}
        });
      }
      return originalSend.apply(this, args);
    };
    Object.defineProperty(wrappedSend, '__xptWrapped', { value: true });
    proto.send = wrappedSend;
  }

  function inspectScript(script) {
    if (!(script instanceof HTMLScriptElement)) return;
    if (script.type !== 'application/json' && script.id !== '__NEXT_DATA__') return;
    const text = script.textContent || '';
    if (text.length <= 20_000_000) inspectText(text);
  }

  function scanEmbeddedJson() {
    const scripts = document.querySelectorAll('script[type="application/json"],script#__NEXT_DATA__');
    let scanned = 0;
    for (const script of scripts) {
      const text = script.textContent || '';
      scanned += text.length;
      if (scanned > 20_000_000) break;
      inspectText(text);
    }
  }

  window.addEventListener('message', event => {
    if (event.source !== window || event.origin !== location.origin) return;
    const message = event.data;
    if (!message || message.source !== 'xpt-content-v220') return;
    if (message.type === 'GET_PROFILE_ASSETS') {
      const handle = normalizeHandle(message.handle);
      if (!/^[a-z0-9_]{1,15}$/.test(handle)) return;
      window.postMessage({ source: SOURCE, type: 'PROFILE_RESPONSE', requestId: String(message.requestId || ''), profile: profileCache[handle] || null }, location.origin);
      return;
    }
    if (message.type !== 'GET_TWEET_MEDIA') return;
    const tweetId = String(message.tweetId || '').match(/^\d{5,25}$/)?.[0];
    if (!tweetId) return;
    const entry = cache[tweetId];
    window.postMessage({
      source: SOURCE,
      type: 'MEDIA_RESPONSE',
      requestId: String(message.requestId || ''),
      tweetId,
      videos: entry?.videos || []
    }, location.origin);
  });

  patchFetchResponses();
  patchXhr();
  scanEmbeddedJson();
  new MutationObserver(records => {
    // Inspect only newly-added script elements. Re-scanning every JSON script on
    // each timeline DOM update is unnecessarily expensive on X's virtualized feed.
    for (const record of records) {
      for (const node of record.addedNodes || []) {
        if (!(node instanceof Element)) continue;
        inspectScript(node);
        node.querySelectorAll?.('script[type="application/json"],script#__NEXT_DATA__').forEach(inspectScript);
      }
    }
  }).observe(document.documentElement || document, { childList: true, subtree: true });
})();
