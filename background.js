'use strict';

const STORE_KEYS = {
  history: 'xpt_download_history_v220',
  queue: 'xpt_download_queue_v220',
  active: 'xpt_download_active_v220'
};
const MAX_HISTORY = 300;
const MAX_QUEUE = 120;
let queuePumpRunning = false;
let offscreenCreating = null;
const hlsBlobDownloads = new Map();
const cancelRequested = new Set();

function safeFilename(value) {
  const filename = String(value || 'X-Power-Tools/media')
    .replace(/[\\:*?"<>|\u0000-\u001f]/g, '-')
    .replace(/^\/+/, '')
    .replace(/\.\.(?:\/|\\)/g, '')
    .slice(0, 180);
  return filename || 'X-Power-Tools/media';
}

function allowedImageUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.hostname === 'pbs.twimg.com' &&
      /^\/(?:media|profile_images|profile_banners|tweet_video_thumb|amplify_video_thumb|ext_tw_video_thumb|card_img)\//i.test(url.pathname);
  } catch { return false; }
}

function allowedVideoUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.hostname === 'video.twimg.com' && /\.mp4$/i.test(url.pathname);
  } catch { return false; }
}

function allowedHlsUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.hostname === 'video.twimg.com' && /\.m3u8$/i.test(url.pathname);
  } catch { return false; }
}

function allowedDownloadUrl(value) {
  return allowedImageUrl(value) || allowedVideoUrl(value) || allowedHlsUrl(value);
}

function canonicalDownloadUrl(value) {
  try {
    const url = new URL(value);
    // X serves the same image through different size hints; treat orig as the canonical asset.
    if (url.hostname === 'pbs.twimg.com' && url.pathname.startsWith('/media/')) {
      url.searchParams.delete('name');
      url.searchParams.set('name', 'orig');
    }
    return url.href;
  } catch { return String(value || ''); }
}

async function readLocal(key, fallback) {
  const result = await chrome.storage.local.get(key);
  return result[key] ?? fallback;
}

async function writeLocal(key, value) {
  await chrome.storage.local.set({ [key]: value });
}

async function updateHistory(jobId, patch) {
  const history = await readLocal(STORE_KEYS.history, []);
  const index = history.findIndex(item => item.jobId === jobId);
  if (index >= 0) {
    history[index] = { ...history[index], ...patch, updatedAt: Date.now() };
    await writeLocal(STORE_KEYS.history, history.slice(0, MAX_HISTORY));
  }
}

async function enqueueDownloads(items, options = {}) {
  const safeItems = Array.isArray(items) ? items.slice(0, MAX_QUEUE) : [];
  if (!safeItems.length) throw new Error('لا توجد ملفات صالحة لإضافتها إلى قائمة التنزيل.');
  const history = await readLocal(STORE_KEYS.history, []);
  const queue = await readLocal(STORE_KEYS.queue, []);
  const existingKeys = new Set([
    ...history.filter(item => ['queued', 'starting', 'in_progress', 'complete'].includes(item.status)).map(item => item.dedupeKey),
    ...queue.map(item => item.dedupeKey)
  ].filter(Boolean));
  const jobs = [];
  let duplicates = 0;
  for (const raw of safeItems) {
    if (!raw || !allowedDownloadUrl(raw.url)) continue;
    const url = String(raw.url);
    const dedupeKey = canonicalDownloadUrl(url);
    if (!options.allowDuplicates && existingKeys.has(dedupeKey)) { duplicates++; continue; }
    existingKeys.add(dedupeKey);
    const item = {
      jobId: `xpt-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`,
      url,
      dedupeKey,
      filename: safeFilename(raw.filename),
      mediaType: raw.mediaType || (allowedImageUrl(url) ? 'image' : allowedHlsUrl(url) ? 'hls' : 'video'),
      quality: raw.quality || '',
      status: 'queued',
      createdAt: Date.now(),
      updatedAt: Date.now(),
      bytesReceived: 0,
      totalBytes: 0,
      error: ''
    };
    jobs.push(item);
  }
  if (!jobs.length) {
    if (duplicates) return { queued: 0, duplicates, message: 'كل هذه الملفات موجودة في سجل التنزيلات بالفعل.' };
    throw new Error('لم يتم العثور على روابط وسائط مدعومة من X.');
  }
  if (queue.length + jobs.length > MAX_QUEUE) throw new Error('قائمة الانتظار ممتلئة. أكمل بعض التنزيلات أولاً.');
  await writeLocal(STORE_KEYS.queue, [...queue, ...jobs]);
  await writeLocal(STORE_KEYS.history, [...jobs, ...history].slice(0, MAX_HISTORY));
  processDownloadQueue();
  return { queued: jobs.length, duplicates };
}

async function processDownloadQueue() {
  if (queuePumpRunning) return;
  queuePumpRunning = true;
  try {
    while (true) {
      const active = await readLocal(STORE_KEYS.active, null);
      if (active?.downloadId || active?.starting) break;
      const queue = await readLocal(STORE_KEYS.queue, []);
      if (!queue.length) break;
      const [job, ...remaining] = queue;
      await writeLocal(STORE_KEYS.queue, remaining);
      await writeLocal(STORE_KEYS.active, { jobId: job.jobId, starting: true });
      await updateHistory(job.jobId, { status: 'starting' });
      try {
        let downloadId;
        let actualFilename = job.filename;
        if (allowedHlsUrl(job.url)) {
          const hlsResult = await downloadHls(job.url, job.filename);
          downloadId = hlsResult.id;
          actualFilename = hlsResult.filename || job.filename;
        } else {
          downloadId = await chrome.downloads.download({
            url: job.url,
            filename: job.filename,
            conflictAction: 'uniquify',
            saveAs: false
          });
        }
        await writeLocal(STORE_KEYS.active, { jobId: job.jobId, downloadId, starting: false });
        await updateHistory(job.jobId, { status: 'in_progress', downloadId, filename: actualFilename });
        try {
          const [downloadItem] = await chrome.downloads.search({ id: downloadId });
          if (downloadItem?.state === 'complete' || downloadItem?.state === 'interrupted') {
            await updateHistory(job.jobId, { status: downloadItem.state === 'complete' ? 'complete' : 'failed' });
            await releaseHlsBlob(downloadId);
            await writeLocal(STORE_KEYS.active, null);
            continue;
          }
        } catch {}
        break;
      } catch (error) {
        const message = String(error?.message || error || 'تعذر بدء التنزيل.');
        await updateHistory(job.jobId, { status: 'failed', error: message });
        await writeLocal(STORE_KEYS.active, null);
      }
    }
  } catch (error) {
    console.error('[X Power Tools] download queue failed:', error);
  } finally {
    queuePumpRunning = false;
  }
}

async function getDownloadState() {
  const history = await readLocal(STORE_KEYS.history, []);
  const queue = await readLocal(STORE_KEYS.queue, []);
  const active = await readLocal(STORE_KEYS.active, null);
  let activeDownload = null;
  if (active?.downloadId) {
    try {
      const [item] = await chrome.downloads.search({ id: active.downloadId });
      if (item) activeDownload = {
        downloadId: item.id,
        state: item.state,
        paused: Boolean(item.paused),
        bytesReceived: item.bytesReceived || 0,
        totalBytes: item.totalBytes || 0,
        filename: item.filename || ''
      };
    } catch {}
  }
  const queueIds = new Set(queue.map(item => item.jobId));
  const combined = history.slice(0, 120).map(item => ({
    ...item,
    queuedPosition: queueIds.has(item.jobId) ? queue.findIndex(q => q.jobId === item.jobId) + 1 : 0,
    ...(item.jobId === active?.jobId && activeDownload ? {
      status: activeDownload.state === 'complete' ? 'complete' : activeDownload.state === 'interrupted' ? 'failed' : activeDownload.paused ? 'paused' : 'in_progress',
      bytesReceived: activeDownload.bytesReceived,
      totalBytes: activeDownload.totalBytes
    } : {})
  }));
  return { history: combined, queue: queue.map((item, index) => ({ ...item, queuedPosition: index + 1 })) };
}

async function cancelDownload(jobId) {
  const queue = await readLocal(STORE_KEYS.queue, []);
  const queued = queue.find(item => item.jobId === jobId);
  if (queued) {
    await writeLocal(STORE_KEYS.queue, queue.filter(item => item.jobId !== jobId));
    await updateHistory(jobId, { status: 'cancelled', error: 'أُلغي قبل بدء التنزيل.' });
    return { ok: true };
  }
  const active = await readLocal(STORE_KEYS.active, null);
  if (active?.jobId === jobId && active.downloadId) {
    cancelRequested.add(jobId);
    await chrome.downloads.cancel(active.downloadId);
    return { ok: true };
  }
  return { ok: false, error: 'لم أجد تنزيلاً نشطاً بهذا المعرّف.' };
}

async function pauseDownload(jobId) {
  const active = await readLocal(STORE_KEYS.active, null);
  if (active?.jobId !== jobId || !active.downloadId) throw new Error('لا يوجد تنزيل نشط لإيقافه مؤقتاً.');
  await chrome.downloads.pause(active.downloadId);
  await updateHistory(jobId, { status: 'paused' });
  return { ok: true };
}

async function resumeDownload(jobId) {
  const active = await readLocal(STORE_KEYS.active, null);
  if (active?.jobId !== jobId || !active.downloadId) throw new Error('لا يوجد تنزيل متوقف بهذا المعرّف.');
  await chrome.downloads.resume(active.downloadId);
  await updateHistory(jobId, { status: 'in_progress' });
  return { ok: true };
}

async function retryDownload(jobId) {
  const history = await readLocal(STORE_KEYS.history, []);
  const job = history.find(item => item.jobId === jobId);
  if (!job?.url || !allowedDownloadUrl(job.url)) throw new Error('لا تتوفر وصلة صالحة لإعادة المحاولة.');
  const result = await enqueueDownloads([{
    url: job.url,
    filename: job.filename,
    mediaType: job.mediaType,
    quality: job.quality
  }], { allowDuplicates: true });
  return result;
}

chrome.downloads.onChanged.addListener(async delta => {
  if (!delta.id) return;
  const active = await readLocal(STORE_KEYS.active, null);
  if (!active?.downloadId || active.downloadId !== delta.id) return;
  const update = {};
  if (delta.state?.current === 'complete') update.status = 'complete';
  if (delta.state?.current === 'interrupted') {
    update.status = cancelRequested.has(active.jobId) ? 'cancelled' : 'failed';
    update.error = cancelRequested.has(active.jobId) ? 'أُلغي التنزيل.' : (delta.error?.current || 'انقطع التنزيل.');
    cancelRequested.delete(active.jobId);
  }
  if (delta.paused?.current === true) update.status = 'paused';
  if (delta.paused?.current === false) update.status = 'in_progress';
  if (Object.keys(update).length) await updateHistory(active.jobId, update);
  if (delta.state?.current === 'complete' || delta.state?.current === 'interrupted') {
    await writeLocal(STORE_KEYS.active, null);
    processDownloadQueue();
  }
});

async function ensureOffscreenDocument() {
  const path = 'offscreen.html';
  const offscreenUrl = chrome.runtime.getURL(path);
  if (chrome.runtime.getContexts) {
    const contexts = await chrome.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'], documentUrls: [offscreenUrl] });
    if (contexts.length) return;
  } else if (chrome.offscreen.hasDocument && await chrome.offscreen.hasDocument()) return;
  if (offscreenCreating) { await offscreenCreating; return; }
  offscreenCreating = chrome.offscreen.createDocument({
    url: path,
    reasons: ['BLOBS'],
    justification: 'تجميع قائمة بث HLS غير المشفرة إلى ملف فيديو محلي.'
  });
  try { await offscreenCreating; } finally { offscreenCreating = null; }
}

async function downloadHls(url, filename) {
  if (!/^https:\/\/video\.twimg\.com\//i.test(url) || !/\.m3u8(?:$|\?)/i.test(url)) throw new Error('مصدر بث الفيديو غير مدعوم.');
  await ensureOffscreenDocument();
  const built = await chrome.runtime.sendMessage({ target: 'offscreen', type: 'XPT_BUILD_HLS_BLOB', url });
  if (!built?.ok || !built.blobUrl) throw new Error(built?.error || 'لم أتمكن من تجميع الفيديو.');
  try {
    const adjusted = String(filename || 'X-Power-Tools/videos/x-video.mp4').replace(/\.(?:mp4|ts)$/i, `.${built.extension || 'mp4'}`);
    const id = await chrome.downloads.download({ url: built.blobUrl, filename: safeFilename(adjusted), conflictAction: 'uniquify', saveAs: false });
    hlsBlobDownloads.set(id, built.blobUrl);
    return { ok: true, id, filename: adjusted, incomplete: Boolean(built.incomplete), extension: built.extension, bytes: built.bytes };
  } catch (error) {
    chrome.runtime.sendMessage({ target: 'offscreen', type: 'XPT_REVOKE_BLOB', blobUrl: built.blobUrl }).catch(() => {});
    throw error;
  }
}

async function releaseHlsBlob(downloadId) {
  const blobUrl = hlsBlobDownloads.get(downloadId);
  if (!blobUrl) return;
  hlsBlobDownloads.delete(downloadId);
  try { await chrome.runtime.sendMessage({ target: 'offscreen', type: 'XPT_REVOKE_BLOB', blobUrl }); } catch {}
}

chrome.downloads.onChanged.addListener(async delta => {
  if (!delta.id || !delta.state || !['complete', 'interrupted'].includes(delta.state.current)) return;
  await releaseHlsBlob(delta.id);
});

async function recoverDownloadQueue() {
  const active = await readLocal(STORE_KEYS.active, null);
  if (active?.downloadId) {
    try {
      const [item] = await chrome.downloads.search({ id: active.downloadId });
      if (!item || item.state === 'complete' || item.state === 'interrupted') {
        await updateHistory(active.jobId, {
          status: item?.state === 'complete' ? 'complete' : 'failed',
          error: item?.state === 'interrupted' ? (item.error || 'انقطع التنزيل أثناء إغلاق المتصفح.') : ''
        });
        await releaseHlsBlob(active.downloadId);
        await writeLocal(STORE_KEYS.active, null);
      }
    } catch {}
  }
  processDownloadQueue();
}

chrome.runtime.onStartup?.addListener(() => { recoverDownloadQueue().catch(() => {}); });
chrome.runtime.onInstalled?.addListener(() => { recoverDownloadQueue().catch(() => {}); });

function syndicationToken(tweetId) {
  const numericId = Number(tweetId);
  if (!Number.isFinite(numericId) || numericId <= 0) throw new Error('رقم التغريدة غير صالح.');
  return ((numericId / 1e15) * Math.PI).toString(36).replace(/(0+|\.)/g, '');
}

function normalizePosterUrl(value) {
  try { const url = new URL(value); url.search = ''; return url.href; }
  catch { return String(value || '').split('?')[0]; }
}

function allowedVariantUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.hostname === 'video.twimg.com' && (/\.mp4$/i.test(url.pathname) || /\.m3u8$/i.test(url.pathname));
  } catch { return false; }
}

function extractVideoEntries(tweet) {
  const lists = [tweet?.mediaDetails, tweet?.extended_entities?.media, tweet?.entities?.media, tweet?.legacy?.extended_entities?.media, tweet?.legacy?.entities?.media];
  const candidates = lists.flatMap(list => Array.isArray(list) ? list : []);
  if (tweet?.video && (tweet.video.video_info || tweet.video.variants)) candidates.push({ ...tweet.video, type: 'video' });
  const seen = new Set();
  return candidates.filter(media => {
    const isVideo = media?.type === 'video' || media?.type === 'animated_gif' || media?.video_info?.variants?.length || media?.videoInfo?.variants?.length;
    const key = String(media?.id_str || media?.id || media?.media_url_https || media?.video_info?.variants?.[0]?.url || '');
    if (!isVideo || !key || seen.has(key)) return false;
    seen.add(key);
    return true;
  }).map(media => ({
    poster: String(media?.media_url_https || media?.media_url || ''),
    mediaId: String(media?.id_str || media?.id || ''),
    variants: (media?.video_info?.variants || media?.videoInfo?.variants || []).filter(v => allowedVariantUrl(v?.url)).map(v => {
      const url = new URL(v.url);
      const dims = url.pathname.match(/\/(\d+)x(\d+)\//);
      const width = Number(dims?.[1]) || 0;
      const height = Number(dims?.[2]) || 0;
      const bitrate = Number(v.bitrate) || 0;
      return { url: v.url, type: /\.mp4$/i.test(url.pathname) ? 'mp4' : 'hls', width, height, bitrate, label: width && height ? `${height}p (${width}×${height})` : bitrate ? `${Math.round(bitrate / 1000)} kbps` : 'جودة متاحة' };
    })
  })).filter(media => media.variants.length);
}

function chooseVideoEntry(entries, poster, videoIndex = 0) {
  const target = normalizePosterUrl(poster);
  if (target) {
    const exact = entries.find(entry => {
      const candidate = normalizePosterUrl(entry.poster);
      return candidate && (candidate === target || candidate.startsWith(target) || target.startsWith(candidate));
    });
    if (exact) return exact;
  }
  const index = Math.max(0, Math.min(entries.length - 1, Number(videoIndex) || 0));
  return entries[index] || entries[0];
}

function sanitizePageVideos(pageVideos) {
  if (!Array.isArray(pageVideos)) return [];
  return pageVideos.slice(0, 12).map(video => ({
    poster: String(video?.poster || ''),
    mediaId: String(video?.mediaId || ''),
    variants: (Array.isArray(video?.variants) ? video.variants : []).filter(v => allowedVariantUrl(v?.url)).map(v => ({
      url: String(v.url),
      type: /\.mp4$/i.test(new URL(v.url).pathname) ? 'mp4' : 'hls',
      width: Number(v.width) || 0,
      height: Number(v.height) || 0,
      bitrate: Number(v.bitrate) || 0,
      label: String(v.label || '')
    }))
  })).filter(video => video.variants.length);
}

async function resolveTweetVideo(message) {
  const tweetId = String(message?.tweetId || '').match(/^\d{5,25}$/)?.[0];
  if (!tweetId) throw new Error('لم أتمكن من قراءة رقم التغريدة.');
  let entries = sanitizePageVideos(message.pageVideos);
  let source = entries.length ? 'page-cache' : 'syndication';
  if (!entries.length) {
    const token = syndicationToken(tweetId);
    const url = `https://cdn.syndication.twimg.com/tweet-result?id=${encodeURIComponent(tweetId)}&lang=en&token=${encodeURIComponent(token)}`;
    let response;
    try {
      response = await fetch(url, { method: 'GET', credentials: 'omit', cache: 'no-store', headers: { Accept: 'application/json' } });
    } catch (error) {
      throw new Error(`تعذر الاتصال بمصدر بيانات X (${String(error?.message || 'NetworkError')}).`);
    }
    if (response.status === 404) throw new Error('التغريدة غير عامة أو محذوفة، ولم يوفر X بيانات تنزيل لها.');
    if (!response.ok) throw new Error(`تعذر جلب بيانات الفيديو من X (HTTP ${response.status}).`);
    const tweet = await response.json();
    if (tweet?.__typename === 'TweetTombstone' || tweet?.tombstone) throw new Error('التغريدة غير متاحة عبر مصدر الوسائط العام في X.');
    entries = extractVideoEntries(tweet);
  }
  if (!entries.length) throw new Error('لم تصل بيانات فيديو قابلة للتنزيل. شغّل الفيديو داخل X لبضع ثوانٍ ثم أعد المحاولة.');
  const chosen = chooseVideoEntry(entries, message.poster, message.videoIndex);
  const variants = chosen.variants.slice().sort((a, b) => (b.bitrate - a.bitrate) || (b.width * b.height - a.width * a.height));
  const mp4 = variants.filter(v => v.type === 'mp4');
  const hls = variants.filter(v => v.type === 'hls');
  if (!mp4.length && !hls.length) throw new Error('لم يوفر X نسخة فيديو قابلة للتنزيل.');
  return {
    ok: true,
    tweetId,
    source,
    mediaCount: entries.length,
    selectedIndex: entries.indexOf(chosen),
    variants,
    mp4Variants: mp4,
    hlsVariants: hls
  };
}

function splitText(text, maxLength = 3200) {
  const chunks = [];
  let remaining = String(text || '');
  while (remaining.length > maxLength) {
    let splitAt = remaining.lastIndexOf('\n', maxLength);
    if (splitAt < maxLength * 0.55) splitAt = remaining.lastIndexOf(' ', maxLength);
    if (splitAt < maxLength * 0.55) splitAt = maxLength;
    chunks.push(remaining.slice(0, splitAt));
    remaining = remaining.slice(splitAt).trimStart();
  }
  if (remaining) chunks.push(remaining);
  return chunks;
}

async function translateText(text) {
  const input = String(text || '').trim();
  if (!input) throw new Error('النص فارغ.');
  if (input.length > 6000) throw new Error('النص طويل جداً للترجمة من زر التغريدة.');
  const translations = [];
  for (const chunk of splitText(input)) {
    const params = new URLSearchParams({ client: 'gtx', sl: 'auto', tl: 'ar', dt: 't', q: chunk });
    const response = await fetch(`https://translate.googleapis.com/translate_a/single?${params.toString()}`, { method: 'GET', credentials: 'omit', cache: 'no-store' });
    if (!response.ok) throw new Error(`خدمة الترجمة أعادت الحالة ${response.status}.`);
    const data = await response.json();
    const translated = Array.isArray(data?.[0]) ? data[0].map(part => part?.[0] || '').join('') : '';
    if (!translated) throw new Error('لم تصل نتيجة ترجمة صالحة.');
    translations.push(translated);
  }
  return translations.join('\n');
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || message.target === 'offscreen') return false;
  const known = [
    'XPT_DOWNLOAD_MEDIA', 'XPT_DOWNLOAD_HLS', 'XPT_RESOLVE_TWEET_VIDEO',
    'XPT_ENQUEUE_DOWNLOADS', 'XPT_GET_DOWNLOADS', 'XPT_CANCEL_DOWNLOAD',
    'XPT_RETRY_DOWNLOAD', 'XPT_PAUSE_DOWNLOAD', 'XPT_RESUME_DOWNLOAD', 'XPT_TRANSLATE_TEXT'
  ];
  if (!known.includes(message.type)) return false;
  const run = async () => {
    if (message.type === 'XPT_DOWNLOAD_MEDIA' || message.type === 'XPT_ENQUEUE_DOWNLOADS') return { ok: true, ...(await enqueueDownloads(message.items)) };
    if (message.type === 'XPT_DOWNLOAD_HLS') return { ok: true, ...(await enqueueDownloads([{ url: message.url, filename: message.filename, mediaType: 'hls' }])) };
    if (message.type === 'XPT_RESOLVE_TWEET_VIDEO') return await resolveTweetVideo(message);
    if (message.type === 'XPT_GET_DOWNLOADS') return { ok: true, ...(await getDownloadState()) };
    if (message.type === 'XPT_CANCEL_DOWNLOAD') return await cancelDownload(message.jobId);
    if (message.type === 'XPT_RETRY_DOWNLOAD') return { ok: true, ...(await retryDownload(message.jobId)) };
    if (message.type === 'XPT_PAUSE_DOWNLOAD') return await pauseDownload(message.jobId);
    if (message.type === 'XPT_RESUME_DOWNLOAD') return await resumeDownload(message.jobId);
    if (message.type === 'XPT_TRANSLATE_TEXT') return { ok: true, translation: await translateText(message.text) };
    return { ok: false, error: 'أمر غير معروف.' };
  };
  run().then(sendResponse).catch(error => sendResponse({ ok: false, error: String(error?.message || error) }));
  return true;
});
