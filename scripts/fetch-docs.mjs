// 抓取 skills.sh 技能页中的 SKILL.md 原文（摘要 + 正文），缓存到 data/docs/<id>.json
// 用法：node scripts/fetch-docs.mjs [--force] [--only core] [--ids=a,b,c]
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const DOCS = path.join(ROOT, 'data', 'docs');
const ONLY_CORE = process.argv.includes('--only') && process.argv.includes('core');
const FORCE = process.argv.includes('--force');
const idsArg = (process.argv.find((a) => a.startsWith('--ids=')) || '').slice(6);
const ONLY_IDS = new Set(idsArg ? idsArg.split(',').map((s) => s.trim()).filter(Boolean) : []);
fs.mkdirSync(DOCS, { recursive: true });

// 读取已构建的数据
const win = {};
new Function('window', fs.readFileSync(path.join(ROOT, 'data', 'skills.js'), 'utf8'))(win);
const skills = win.ATLAS_DATA.groups.flatMap((g) => g.skills)
  .filter((s) => s.tier === 'core' || (!ONLY_CORE && s.tier === 'recommended'))
  .filter((s) => !ONLY_IDS.size || ONLY_IDS.has(s.id));

/** 提取 class 里有独立 prose 类名的 div 块（按 div 深度匹配闭合）；外层包装的 [&_.prose] 不算 */
function extractProseBlocks(html) {
  const blocks = [];
  const re = /<div\b[^>]*class="(?:[^"]*\s)?prose(?:\s[^"]*)?"[^>]*>/g;
  let m;
  while ((m = re.exec(html))) {
    let depth = 1;
    let i = m.index + m[0].length;
    const tag = /<\/?div\b[^>]*>/g;
    tag.lastIndex = i;
    let t;
    while ((t = tag.exec(html))) {
      if (t[0].startsWith('</')) depth--;
      else depth++;
      if (depth === 0) { i = t.index; break; }
    }
    blocks.push(html.slice(m.index + m[0].length, i));
  }
  return blocks;
}

function textOf(html) {
  return html.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&#x27;/g, "'").replace(/\s+/g, ' ').trim();
}

/**
 * 页面的 RSC 数据：拼好后的字符串，以及其中的文本块行 Map<十六进制 id, 正文>。
 * 行形如 <十六进制 id>:T<十六进制字节长度>,<正文>；正文里有真实换行，必须按声明的长度顺序扫描，不能按行切。
 */
function readFlight(html) {
  const parts = [];
  const re = /self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)/g;
  let m;
  while ((m = re.exec(html))) {
    try { parts.push(JSON.parse(m[1])); } catch (e) { /* 片段不完整时跳过 */ }
  }
  const flight = parts.join('');
  const buf = Buffer.from(flight, 'utf8');
  const chunks = new Map();
  let pos = 0;
  while (pos < buf.length) {
    const head = buf.subarray(pos, pos + 100).toString('latin1');
    const h = head.match(/^([0-9a-f]+):([A-Za-z])/);
    const len = h && h[2] === 'T' && buf.subarray(pos + h[0].length, pos + h[0].length + 14).toString('latin1').match(/^([0-9a-f]+),/);
    if (len) {
      const n = parseInt(len[1], 16);
      const start = pos + h[0].length + len[0].length;
      chunks.set(h[1], buf.subarray(start, start + n).toString('utf8'));
      pos = start + n;
      continue;
    }
    // 其它行的新行都转义成了两个字符，真实换行即行尾
    let nl = pos;
    while (nl < buf.length && buf[nl] !== 10) nl++;
    pos = nl + 1;
  }
  return { flight, chunks };
}

/** 从 start 处读一个 JSON 字符串字面量，返回解析结果与结束位置 */
function readJsonString(s, start) {
  if (s[start] !== '"') return null;
  let i = start + 1;
  while (i < s.length) {
    if (s[i] === '\\') { i += 2; continue; }
    if (s[i] === '"') break;
    i++;
  }
  try { return { value: JSON.parse(s.slice(start, i + 1)), end: i + 1 }; } catch (e) { return null; }
}

/** "$3e" 这种写法指向一条文本块行；否则就是字面量 */
function resolveHtml(value, chunks) {
  const ref = typeof value === 'string' && value.match(/^\$([0-9a-f]+)$/);
  return ref ? chunks.get(ref[1]) || '' : value || '';
}

/**
 * skills.sh 用 CollapsibleReadme 折叠长 SKILL.md：页面上可见的只是 previewHtml，
 * 被折叠的余下部分在 restHtml 里。两者可能内联，也可能指向文本块行。返回 { preview, rest }，找不到时返回 null。
 */
function extractReadme(html) {
  const { flight, chunks } = readFlight(html);
  const key = '"previewHtml":';
  const at = flight.indexOf(key);
  if (at < 0) return null;
  const preview = readJsonString(flight, at + key.length);
  if (!preview) return null;
  const restKey = '"restHtml":';
  const restAt = flight.indexOf(restKey, preview.end);
  const rest = restAt === preview.end + 1 ? readJsonString(flight, restAt + restKey.length) : null;
  return { preview: resolveHtml(preview.value, chunks), rest: rest ? resolveHtml(rest.value, chunks) : '' };
}

/** 清洗正文：去脚本/样式/嵌入/危险标签与全部内联事件，图片改为占位，相对链接指回技能页 */
function sanitize(html, baseUrl) {
  let out = html
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<iframe[\s\S]*?<\/iframe>/gi, '')
    .replace(/<(?:object|embed|svg)[\s\S]*?<\/(?:object|embed|svg)>/gi, '')
    .replace(/<(?:object|embed)\b[^>]*\/?>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');
  out = out.replace(/<img\b[^>]*alt="([^"]*)"[^>]*>/gi, (_, alt) => `<span class="doc-img">[图${alt ? '：' + alt : ''}]</span>`)
    .replace(/<img\b[^>]*>/gi, '<span class="doc-img">[图]</span>');
  out = out.replace(/<a\b([^>]*?)href="(?!https?:|mailto:|#)([^"]*)"([^>]*)>/gi, (_, a, href, b) => `<a${a}href="${baseUrl}"${b} data-was="${href}">`);
  out = out.replace(/<a\b(?![^>]*target=)/gi, '<a target="_blank" rel="noopener"');
  return out.trim();
}

/** 页面没有正文时 skills.sh 自己给出的原因与原话（页面会原样转述，所以取匹配到的原文而不是手写） */
function missingReason(html) {
  const noDoc = html.match(/No SKILL\.md available for this skill\./);
  if (noDoc) return { status: 'no skill.md', missing: noDoc[0] };
  const gone = html.match(/isn.t available in this repository\./);
  const renamed = html.match(/It may have been renamed or removed\./);
  if (gone) return { status: 'not found', missing: [gone[0], renamed && renamed[0]].filter(Boolean).join(' ') };
  return null;
}

async function fetchOne(s) {
  const file = path.join(DOCS, `${s.id}.json`);
  const old = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null;
  if (!FORCE && old && old.ok && Date.now() - new Date(old.fetchedAt).getTime() < 7 * 86400e3) return { id: s.id, status: 'cached' };
  // 抓取失败时保留上一份可用缓存，不让网络抖动把好数据冲掉
  const fail = (status, missing = '') => {
    if (!old || !old.ok) fs.writeFileSync(file, JSON.stringify({ id: s.id, url: s.url, ok: false, status, ...(missing ? { missing } : {}), fetchedAt: new Date().toISOString() }));
    return { id: s.id, status: old && old.ok ? `${status}（保留旧缓存）` : status };
  };
  try {
    const res = await fetch(s.url, { headers: { 'user-agent': 'Mozilla/5.0 (design-atlas doc fetcher)' } });
    if (!res.ok) return fail(`http ${res.status}`);
    const html = await res.text();
    const readme = extractReadme(html);
    const raw = extractProseBlocks(html);
    if (!readme && !raw.length) {
      // 两种情况在 skills.sh 上都是 HTTP 200：页面明说没有 SKILL.md，或技能已不在仓库里（软 404）；记下页面自己的原话
      const reason = missingReason(html);
      return fail(reason ? reason.status : 'no prose', reason ? reason.missing : '');
    }
    const bodyRaw = readme ? readme.preview + readme.rest : [...raw].sort((a, b) => b.length - a.length)[0];
    // 页面上另列的摘要块（frontmatter 要点）
    const summaryRaw = raw.find((b) => b !== (readme ? readme.preview : bodyRaw)) || '';
    const body = sanitize(bodyRaw, s.url);
    const metaDesc = (html.match(/<meta name="description" content="([^"]*)"/) || [])[1] || '';
    const title = (bodyRaw.match(/<h1[^>]*>([\s\S]*?)<\/h1>/) || [])[1] || '';
    const restBytes = readme ? Buffer.byteLength(readme.rest, 'utf8') : 0;
    fs.writeFileSync(file, JSON.stringify({
      id: s.id, url: s.url, ok: true, fetchedAt: new Date().toISOString(),
      // html 是页面展示与校验用的完整正文；不要再存截断的纯文本副本（曾被误读成「原文被截断」）
      title: textOf(title), description: textOf(metaDesc), summaryHtml: sanitize(summaryRaw, s.url), html: body,
      // skills.sh 页面折叠起来的那部分正文有多少字节；0 表示页面上的正文本来就是完整的
      restBytes
    }));
    return { id: s.id, status: 'ok', bytes: body.length, restBytes };
  } catch (e) {
    return fail('error ' + (e.message || e));
  }
}

const queue = skills.slice();
const results = [];
async function worker() {
  while (queue.length) {
    const s = queue.shift();
    const r = await fetchOne(s);
    results.push(r);
    process.stdout.write(`[${results.length}/${skills.length}] ${s.id}: ${r.status}${r.restBytes ? `（补回 ${r.restBytes} 字节）` : ''}\n`);
  }
}
await Promise.all(Array.from({ length: 4 }, worker));
const bad = results.filter((r) => !/^(ok|cached)/.test(r.status));
const kept = results.filter((r) => r.status.includes('保留旧缓存')).length;
const completed = results.filter((r) => r.status === 'ok' && r.restBytes > 0).length;
console.log(`\n完成：${results.length} 个，失败 ${bad.length} 个${kept ? `（其中 ${kept} 个保留了旧缓存）` : ''}，补回被折叠原文 ${completed} 个`);
if (bad.length) console.log(bad.map((b) => `${b.id} (${b.status})`).join('\n'));
