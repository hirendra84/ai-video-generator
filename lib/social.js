'use strict';
/**
 * Direct publishing to YouTube, Instagram and Facebook with the user's own
 * tokens (Bring Your Own Token). Tokens arrive per-request in headers, are
 * used only for that publish call, and are never logged, stored, or echoed
 * back — error messages are scrubbed of token values before they surface.
 *
 * - YouTube: Data API v3 resumable upload (init session, then PUT bytes).
 *   Token needs the youtube.upload OAuth scope.
 * - Instagram: Graph API Reels container (needs a PUBLIC video_url — Meta
 *   fetches the file itself), poll until FINISHED, then media_publish.
 *   Token needs instagram_content_publish; user id is the IG business id.
 * - Facebook: Graph API Page video upload (multipart source file).
 *   Token needs pages_manage_posts / publish_video for the Page.
 */
const fs = require('fs');

const GRAPH_BASE = 'https://graph.facebook.com/v21.0';
const PLATFORMS = ['youtube', 'instagram', 'facebook'];

function scrub(text, secrets) {
  let out = String(text || '');
  for (const secret of secrets || []) {
    if (secret) out = out.split(secret).join('[redacted]');
  }
  // Strip key/token-shaped fragments a platform might echo back masked.
  out = out.replace(/\b(sk-[A-Za-z0-9*_-]{4,}|AIza[A-Za-z0-9*_-]{4,}|EA[A-Za-z0-9*_-]{10,})/g, '[redacted]');
  return out;
}

function platformError(label, status, detail, hint, secrets) {
  const clean = scrub(detail, secrets).slice(0, 300);
  const err = new Error(
    `${label} publish failed (HTTP ${status})${clean ? `: ${clean}` : ''}${hint ? ` ${hint}` : ''}`);
  err.status = 502;
  err.platformStatus = status;
  return err;
}

async function readError(res) {
  const text = await res.text().catch(() => '');
  try {
    const json = JSON.parse(text);
    return json?.error?.message || json?.error_description || json?.message || text;
  } catch {
    return text;
  }
}

async function callApi(label, url, options, { hint, secrets, timeoutMs = 30000 } = {}) {
  let res;
  try {
    res = await fetch(url, { ...options, signal: AbortSignal.timeout(timeoutMs) });
  } catch (err) {
    const e = new Error(
      `Could not reach ${label} (network error${err?.cause?.code ? ` ${err.cause.code}` : ''}). ` +
      'Check the server connection and try again.');
    e.status = 502;
    throw e;
  }
  return res;
}

async function callJson(label, url, options, opts = {}) {
  const res = await callApi(label, url, options, opts);
  if (!res.ok) {
    const detail = await readError(res);
    const hint = (res.status === 401 || res.status === 403) ? opts.authHint : opts.hint;
    throw platformError(label, res.status, typeof detail === 'string' ? detail : '', hint, opts.secrets);
  }
  const text = await res.text().catch(() => '');
  try { return text ? JSON.parse(text) : {}; } catch { return {}; }
}

function captionWithHashtags(description, hashtags) {
  const desc = String(description || '').trim();
  const tags = (hashtags || []).filter(Boolean);
  if (!tags.length || desc.includes(tags[0])) return desc;
  return `${desc}\n\n${tags.join(' ')}`.trim();
}

/**
 * YouTube Data API v3 resumable upload.
 * @returns {Promise<{id: string, url: string}>}
 */
async function publishYouTube({ token, filePath, title, description, tags, hashtags }) {
  const label = 'YouTube';
  const secrets = [token];
  const authHint = 'Check the YouTube access token in Settings — it must be a valid OAuth token with the youtube.upload scope and may have expired.';
  const stat = fs.statSync(filePath);
  const cleanTags = [...(tags || []), ...(hashtags || []).map((h) => String(h).replace(/^#/, ''))]
    .map((t) => String(t).trim()).filter(Boolean).slice(0, 30);
  const metadata = {
    snippet: {
      title: String(title || 'Untitled video').slice(0, 100),
      description: captionWithHashtags(description, hashtags).slice(0, 5000),
      tags: cleanTags,
      categoryId: '22',
    },
    status: { privacyStatus: 'public', selfDeclaredMadeForKids: false },
  };
  const initRes = await callApi(label,
    'https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json; charset=UTF-8',
        'X-Upload-Content-Type': 'video/mp4',
        'X-Upload-Content-Length': String(stat.size),
      },
      body: JSON.stringify(metadata),
    }, { secrets });
  if (!initRes.ok) {
    const detail = await readError(initRes);
    throw platformError(label, initRes.status, typeof detail === 'string' ? detail : '',
      (initRes.status === 401 || initRes.status === 403) ? authHint : '', secrets);
  }
  const sessionUri = initRes.headers.get('location');
  if (!sessionUri) {
    const err = new Error('YouTube did not return an upload session URL. Try again.');
    err.status = 502;
    throw err;
  }
  const bytes = fs.readFileSync(filePath);
  const uploadRes = await callApi(label, sessionUri, {
    method: 'PUT',
    headers: { 'Content-Type': 'video/mp4', 'Content-Length': String(bytes.length) },
    body: bytes,
  }, { secrets, timeoutMs: 300000 });
  if (!uploadRes.ok) {
    const detail = await readError(uploadRes);
    throw platformError(label, uploadRes.status, typeof detail === 'string' ? detail : '', '', secrets);
  }
  const json = await uploadRes.json().catch(() => ({}));
  if (!json.id) {
    const err = new Error('YouTube upload finished but returned no video id. Check your YouTube Studio uploads.');
    err.status = 502;
    throw err;
  }
  return { id: json.id, url: `https://www.youtube.com/watch?v=${json.id}` };
}

/**
 * Instagram Graph API Reels publish. Meta fetches `videoUrl` itself, so it
 * must be a public https URL. Polls the container until FINISHED (bounded).
 * @returns {Promise<{id: string, url: string|null}>}
 */
async function publishInstagram({ token, igUserId, videoUrl, title, description, hashtags }) {
  const label = 'Instagram';
  const secrets = [token];
  const authHint = 'Check the Instagram access token and user id in Settings — the token needs instagram_content_publish permission for this account.';
  const caption = captionWithHashtags(
    [title, description].filter(Boolean).join('\n\n'), hashtags).slice(0, 2200);

  const container = await callJson(label, `${GRAPH_BASE}/${encodeURIComponent(igUserId)}/media`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      media_type: 'REELS',
      video_url: videoUrl,
      caption,
      access_token: token,
    }).toString(),
  }, { secrets, authHint });
  const creationId = container.id;
  if (!creationId) {
    const err = new Error('Instagram did not return a media container id. Try again.');
    err.status = 502;
    throw err;
  }

  let finished = false;
  for (let attempt = 0; attempt < 10 && !finished; attempt++) {
    if (attempt > 0) await new Promise((r) => setTimeout(r, 3000));
    const statusUrl = `${GRAPH_BASE}/${encodeURIComponent(creationId)}` +
      `?fields=status_code,status&access_token=${encodeURIComponent(token)}`;
    const status = await callJson(label, statusUrl, { method: 'GET' }, { secrets, authHint });
    if (status.status_code === 'FINISHED') finished = true;
    else if (status.status_code === 'ERROR' || status.status_code === 'EXPIRED') {
      const err = new Error(
        `Instagram could not process the video (${status.status_code})` +
        `${status.status ? `: ${scrub(status.status, secrets).slice(0, 300)}` : ''}. ` +
        'Make sure the video URL is public and the file is a valid MP4 reel.');
      err.status = 502;
      throw err;
    }
  }
  if (!finished) {
    const err = new Error(
      'Instagram is still processing the video after ~30 seconds. Wait a minute and try publishing again; ' +
      'the upload container may finish on its own in the Instagram app.');
    err.status = 502;
    throw err;
  }

  const published = await callJson(label, `${GRAPH_BASE}/${encodeURIComponent(igUserId)}/media_publish`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ creation_id: creationId, access_token: token }).toString(),
  }, { secrets, authHint });
  if (!published.id) {
    const err = new Error('Instagram publish finished but returned no media id. Check your Instagram profile.');
    err.status = 502;
    throw err;
  }
  let url = null;
  try {
    const media = await callJson(label,
      `${GRAPH_BASE}/${encodeURIComponent(published.id)}?fields=permalink&access_token=${encodeURIComponent(token)}`,
      { method: 'GET' }, { secrets });
    url = media.permalink || null;
  } catch { /* permalink is a nicety; the publish already succeeded */ }
  return { id: published.id, url };
}

/**
 * Facebook Graph API Page video upload (multipart).
 * @returns {Promise<{id: string, url: string}>}
 */
async function publishFacebook({ token, pageId, filePath, title, description, hashtags }) {
  const label = 'Facebook';
  const secrets = [token];
  const authHint = 'Check the Facebook Page access token and page id in Settings — the token must belong to the Page and allow publishing videos.';
  const form = new FormData();
  form.append('title', String(title || 'Untitled video').slice(0, 255));
  form.append('description', captionWithHashtags(description, hashtags).slice(0, 5000));
  form.append('access_token', token);
  form.append('source', new Blob([fs.readFileSync(filePath)], { type: 'video/mp4' }), 'video.mp4');
  const json = await callJson(label, `${GRAPH_BASE}/${encodeURIComponent(pageId)}/videos`, {
    method: 'POST',
    body: form,
  }, { secrets, authHint, timeoutMs: 300000 });
  if (!json.id) {
    const err = new Error('Facebook upload finished but returned no video id. Check your Page videos.');
    err.status = 502;
    throw err;
  }
  return { id: json.id, url: `https://www.facebook.com/watch/?v=${json.id}` };
}

module.exports = { PLATFORMS, publishYouTube, publishInstagram, publishFacebook, captionWithHashtags };
