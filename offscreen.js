'use strict';

const MAX_VIDEO_BYTES = 350 * 1024 * 1024;
const activeBlobUrls = new Set();

function allowedVideoAsset(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.hostname === 'video.twimg.com';
  } catch { return false; }
}

function parseAttribute(line, name) {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = line.match(new RegExp(`(?:^|,)${escaped}=(?:"([^"]*)"|([^,]*))`));
  return match ? (match[1] ?? match[2] ?? '').trim() : '';
}

async function fetchText(url) {
  if (!allowedVideoAsset(url) || !/\.m3u8(?:$|\?)/i.test(new URL(url).pathname + new URL(url).search)) {
    throw new Error('رابط قائمة الفيديو غير صالح.');
  }
  const response = await fetch(url, { credentials: 'omit', cache: 'no-store' });
  if (!response.ok) throw new Error(`تعذر جلب قائمة الفيديو (${response.status}).`);
  return response.text();
}

function chooseVariant(text, baseUrl) {
  const lines = text.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  const variants = [];
  for (let i = 0; i < lines.length; i++) {
    if (!lines[i].startsWith('#EXT-X-STREAM-INF:')) continue;
    const attrs = lines[i];
    const next = lines.slice(i + 1).find(line => !line.startsWith('#'));
    if (!next) continue;
    const bandwidth = Number(parseAttribute(attrs, 'BANDWIDTH') || 0);
    variants.push({ url: new URL(next, baseUrl).href, bandwidth });
  }
  variants.sort((a, b) => b.bandwidth - a.bandwidth);
  return variants[0]?.url || '';
}

function parseMediaPlaylist(text, playlistUrl) {
  const lines = text.split(/\r?\n/).map(line => line.trim());
  const segments = [];
  let initUrl = '';
  let pendingByteRange = '';
  let encrypted = false;
  let hasEndList = false;
  const lastRangeEndByUrl = new Map();
  for (const line of lines) {
    if (!line) continue;
    if (line.startsWith('#EXT-X-KEY:')) {
      const method = parseAttribute(line.slice('#EXT-X-KEY:'.length), 'METHOD');
      if (method && method !== 'NONE') encrypted = true;
    } else if (line.startsWith('#EXT-X-MAP:')) {
      const uri = parseAttribute(line.slice('#EXT-X-MAP:'.length), 'URI');
      if (uri) initUrl = new URL(uri, playlistUrl).href;
    } else if (line.startsWith('#EXT-X-BYTERANGE:')) {
      pendingByteRange = line.slice('#EXT-X-BYTERANGE:'.length).trim();
    } else if (line === '#EXT-X-ENDLIST') {
      hasEndList = true;
    } else if (!line.startsWith('#')) {
      const segmentUrl = new URL(line, playlistUrl).href;
      let range = '';
      if (pendingByteRange) {
        const match = pendingByteRange.match(/^(\d+)(?:@(\d+))?$/);
        if (!match) throw new Error('تنسيق نطاق جزء الفيديو غير مدعوم.');
        const length = Number(match[1]);
        const start = match[2] !== undefined ? Number(match[2]) : (lastRangeEndByUrl.get(segmentUrl) || 0);
        range = `${length}@${start}`;
        lastRangeEndByUrl.set(segmentUrl, start + length);
      }
      segments.push({ url: segmentUrl, range });
      pendingByteRange = '';
    }
  }
  return { segments, initUrl, encrypted, incomplete: !hasEndList };
}

async function fetchBinary(item) {
  const url = typeof item === 'string' ? item : item.url;
  if (!allowedVideoAsset(url)) throw new Error('تحتوي قائمة الفيديو على مصدر خارجي غير مدعوم.');
  const headers = {};
  if (item && typeof item === 'object' && item.range) {
    const match = item.range.match(/^(\d+)(?:@(\d+))?$/);
    if (!match) throw new Error('تنسيق نطاق جزء الفيديو غير مدعوم.');
    const length = Number(match[1]);
    const start = Number(match[2] || 0);
    headers.Range = `bytes=${start}-${start + length - 1}`;
  }
  const response = await fetch(url, { headers, credentials: 'omit', cache: 'no-store' });
  if (!response.ok && response.status !== 206) throw new Error(`تعذر تنزيل جزء فيديو (${response.status}).`);
  const data = await response.arrayBuffer();
  return new Uint8Array(data);
}

async function fetchInBatches(items, batchSize = 4) {
  const output = new Array(items.length);
  let next = 0;
  let total = 0;
  async function worker() {
    while (true) {
      const index = next++;
      if (index >= items.length) return;
      const bytes = await fetchBinary(items[index]);
      total += bytes.byteLength;
      if (total > MAX_VIDEO_BYTES) throw new Error('حجم الفيديو أكبر من الحد الآمن للتجميع (350 ميجابايت).');
      output[index] = bytes;
    }
  }
  await Promise.all(Array.from({ length: Math.min(batchSize, items.length) }, worker));
  return output;
}

async function buildHlsBlob(inputUrl) {
  if (!allowedVideoAsset(inputUrl) || !/\.m3u8(?:$|\?)/i.test(new URL(inputUrl).pathname + new URL(inputUrl).search)) {
    throw new Error('مصدر بث الفيديو غير صالح.');
  }
  let playlistUrl = inputUrl;
  let text = await fetchText(playlistUrl);
  for (let depth = 0; depth < 3; depth++) {
    const variant = chooseVariant(text, playlistUrl);
    if (!variant) break;
    playlistUrl = variant;
    text = await fetchText(playlistUrl);
  }

  const parsed = parseMediaPlaylist(text, playlistUrl);
  if (parsed.encrypted) throw new Error('هذا الفيديو يستخدم تشفير HLS غير مدعوم حالياً.');
  if (!parsed.segments.length) throw new Error('لم أجد أجزاء فيديو في قائمة البث.');
  if (parsed.segments.length > 2500) throw new Error('عدد أجزاء الفيديو كبير جداً للتجميع الآمن.');

  const parts = [];
  let isMp4 = Boolean(parsed.initUrl);
  if (parsed.initUrl) parts.push(await fetchBinary(parsed.initUrl));
  const segmentBytes = await fetchInBatches(parsed.segments, 4);
  parts.push(...segmentBytes);
  const size = parts.reduce((sum, part) => sum + part.byteLength, 0);
  if (size > MAX_VIDEO_BYTES) throw new Error('حجم الفيديو أكبر من الحد الآمن للتجميع (350 ميجابايت).');

  const blob = new Blob(parts, { type: isMp4 ? 'video/mp4' : 'video/mp2t' });
  const blobUrl = URL.createObjectURL(blob);
  activeBlobUrls.add(blobUrl);
  return { blobUrl, extension: isMp4 ? 'mp4' : 'ts', incomplete: parsed.incomplete, bytes: size };
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.target !== 'offscreen') return;
  if (message.type === 'XPT_BUILD_HLS_BLOB') {
    buildHlsBlob(message.url).then(result => sendResponse({ ok: true, ...result }))
      .catch(error => sendResponse({ ok: false, error: String(error?.message || error) }));
    return true;
  }
  if (message.type === 'XPT_REVOKE_BLOB') {
    const blobUrl = String(message.blobUrl || '');
    if (activeBlobUrls.has(blobUrl)) {
      URL.revokeObjectURL(blobUrl);
      activeBlobUrls.delete(blobUrl);
    }
    sendResponse({ ok: true });
    return false;
  }
});
