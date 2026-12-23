// 构建脚本：把 data/src/*.json 合并、校验并生成 data/skills.js
// 用法：node scripts/build.mjs
import { readdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const srcDir = join(root, 'data', 'src');
const outFile = join(root, 'data', 'skills.js');
const docsDir = join(root, 'data', 'docs');
const guidesDir = join(root, 'data', 'guides');
const exDir = join(root, 'examples');
const exImgDir = join(root, 'assets', 'examples');

const TIERS = ['core', 'recommended', 'longtail'];
const errors = [];

/** 可选读取 JSON 文件，不存在或解析失败返回 null */
function readOpt(file) {
  if (!existsSync(file)) return null;
  try { return JSON.parse(readFileSync(file, 'utf8')); } catch (e) { errors.push(`${file}: JSON 解析失败 — ${e.message}`); return null; }
}

/** 图像案例的第 n 张图（n 为 0 表示 <id>.png；否则 <id>-n.png），png / jpg / webp 任一存在即返回相对路径 */
function findImage(id, n) {
  for (const ext of ['png', 'jpg', 'webp']) {
    const rel = `assets/examples/${id}${n ? `-${n}` : ''}.${ext}`;
    if (existsSync(join(root, rel))) return rel;
  }
  return '';
}

function textExcerpt(html, limit = 2000) {
  return String(html || '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim().slice(0, limit);
}

/** 技能附加内容：SKILL.md 原文（文档缓存）、中文导读、真实案例。
 *  已接入 PaintSkills 独立页（hasPaint）的技能由嵌入页渲染原文与案例，不再把大段 doc.html / example.html 重复塞进 data/skills.js，
 *  仅保留轻量搜索摘录（searchText）和案例元信息（供分组行徽标与 stats 统计使用）。 */
function attachments(id, tier, hasPaint = false) {
  const out = {};
  if (tier === 'core' || tier === 'recommended') {
    const d = readOpt(join(docsDir, `${id}.json`));
    if (d && d.ok) {
      const cleanHtml = (d.html || '').replace(/^\s*<h1[^>]*>[\s\S]*?<\/h1>/, '').trim();
      if (hasPaint) {
        out.searchText = textExcerpt(cleanHtml, 2000);
      } else {
        out.doc = {
          title: d.title || '',
          description: d.description || '',
          // 去掉正文开头的 h1，页面头部已经显示名称
          html: cleanHtml,
          fetchedAt: d.fetchedAt
        };
      }
    } else if (d && d.missing) {
      // skills.sh 上没有这个技能的正文：带上页面自己给的原因与原话，详情页如实转述
      out.docMissing = { status: d.status, text: d.missing };
    }
  }
  const g = readOpt(join(guidesDir, `${id}.json`));
  if (g) out.guide = g;
  if (tier === 'core') {
    const m = readOpt(join(exDir, `${id}.meta.json`));
    if (m && m.medium) {
      const ex = { medium: m.medium, brief: m.brief || '', basis: m.basis || [], notes: m.notes || '', limits: m.limits || '', prompt: m.prompt || '', prompts: m.prompts || [], files: [] };
      // html 类：页面就是案例本体；image 类：页面是执行说明页（选型、请求、执行记录），排在图片之后
      if (!hasPaint && existsSync(join(exDir, `${id}.html`))) ex.html = readFileSync(join(exDir, `${id}.html`), 'utf8');
      if (m.medium === 'image') {
        // 逐张对应 prompts；找不到图片的位置留空串，页面显示「待生成」
        const count = Math.max(1, ex.prompts.length);
        ex.images = Array.from({ length: count }, (_, i) => findImage(id, ex.prompts.length ? i + 1 : 0));
      }
      // 案例附带的其它文件（pptx / mp4 / 渲染出的 png 等）
      for (const ext of ['pptx', 'mp4', 'svg', 'png']) {
        if (existsSync(join(exDir, `${id}.${ext}`))) ex.files.push({ href: `examples/${id}.${ext}`, label: ext.toUpperCase() });
      }
      out.example = ex;
    }
  }
  return out;
}

function readJson(name) {
  try {
    return JSON.parse(readFileSync(join(srcDir, name), 'utf8'));
  } catch (e) {
    errors.push(`${name}: JSON 解析失败 — ${e.message}`);
    return null;
  }
}

function slugToId(slug) {
  return slug.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

function deriveUrl(slug) {
  const at = slug.indexOf('@');
  if (at < 0) return '';
  const repo = slug.slice(0, at);
  const skill = slug.slice(at + 1).trim().toLowerCase().replace(/\s+/g, '-');
  // owner 是域名（如 uizze.sh）时属于「站点发布」，地址在 /site/ 下
  const prefix = repo.includes('/') ? '' : 'site/';
  return `https://skills.sh/${prefix}${repo}/${skill}`;
}

function fmtInstalls(n) {
  if (!n) return '';
  if (n >= 1e6) return (n / 1e6).toFixed(n >= 1e7 ? 0 : 1).replace(/\.0$/, '') + 'M';
  if (n >= 1e3) return (n / 1e3).toFixed(n >= 1e4 ? 0 : 1).replace(/\.0$/, '') + 'K';
  return String(n);
}

const files = readdirSync(srcDir).filter((f) => f.endsWith('.json')).sort();
const metaFile = readJson(files.find((f) => f.startsWith('00-')) || '00-meta.json');
if (!metaFile) {
  console.error(errors.join('\n'));
  process.exit(1);
}

const groupIds = new Set(metaFile.groups.map((g) => g.id));
const seen = new Map();
const skills = [];
const counts = { core: 0, recommended: 0, longtail: 0 };

// PaintSkills 独立页清单（引擎 build-batch 产出，键是 design 站的规范 id）；
// 文件不存在时按 { skills: {} } 处理，不报错——没接入任何独立页也能正常构建。
const paintManifestFile = join(root, 'data', 'paintskills-manifest.json');
const paintManifest = existsSync(paintManifestFile) ? readOpt(paintManifestFile) : null;
const paintSkills = (paintManifest && paintManifest.skills) || {};

for (const f of files) {
  if (f.startsWith('00-')) continue;
  const data = readJson(f);
  if (!data) continue;
  const groupId = data.group;
  if (!groupIds.has(groupId)) errors.push(`${f}: 未知分组 ${groupId}`);
  for (const s of data.skills || []) {
    const id = slugToId(s.slug);
    if (!s.slug) { errors.push(`${f}: 缺少 slug`); continue; }
    if (!TIERS.includes(s.tier)) errors.push(`${f}: ${s.slug} tier 无效 (${s.tier})`);
    if (typeof s.installs !== 'number') errors.push(`${f}: ${s.slug} installs 不是数字`);
    if (seen.has(id)) { errors.push(`${f}: 重复 id ${id}（已出现在 ${seen.get(id)}）`); continue; }
    seen.set(id, f);
    const at = s.slug.indexOf('@');
    const owner = at > 0 ? s.slug.slice(0, at) : '';
    const name = at > 0 ? s.slug.slice(at + 1) : s.slug;
    const install = `npx skills add ${/\s/.test(s.slug) ? `"${s.slug}"` : s.slug} -a pi --copy -y`;
    // GitHub 仓库页 = github.com/<owner>（owner 是「用户/仓库」才有）；站点发布型（owner 是域名，如 uizze.sh）没有仓库，留空
    const gh = /^[^/\s]+\/[^/\s]+$/.test(owner) ? `https://github.com/${owner}` : '';
    const item = {
      id,
      slug: s.slug,
      name,
      owner,
      url: s.url || deriveUrl(s.slug),
      gh,
      installs: s.installs,
      installsText: fmtInstalls(s.installs),
      group: groupId,
      tier: s.tier,
      tags: s.tags || [],
      labels: s.labels || [],
      summary: s.summary || '',
      whenToUse: s.whenToUse || [],
      related: s.related || [],
      forks: s.forks || [],
      install,
      source: f,
      ...attachments(id, s.tier, Boolean(paintSkills[id]))
    };
    // 已做成 PaintSkills 独立页的技能：带上跳转信息，前端据此把链接换成真实页面
    if (paintSkills[id]) {
      const p = paintSkills[id];
      item.paintPage = {
        href: p.href,
        templatesHref: p.templatesHref || null,
        archetype: p.archetype || null,
        caseCount: p.caseCount || 0,
        presetCount: p.presetCount || 0,
        verdictHighlight: p.verdictHighlight || ''
      };
    }
    skills.push(item);
    counts[s.tier] = (counts[s.tier] || 0) + 1;
  }
}

// manifest 里有、但 id 不在站内技能表里的条目：跳过并提示（多半是技能改名或已下架）
const paintOrphans = Object.keys(paintSkills).filter((k) => !seen.has(k));
if (paintOrphans.length) console.log(`PaintSkills 清单里有 ${paintOrphans.length} 个 id 不在站内技能表，已跳过：${paintOrphans.join('、')}`);

// 推荐组合里的技能引用校验
const bySlug = new Map(skills.map((s) => [s.slug, s]));
const playlists = (metaFile.playlists || []).map((p) => ({
  ...p,
  steps: (p.steps || []).map(([slug, note]) => {
    const s = bySlug.get(slug);
    if (!s) errors.push(`推荐组合 ${p.id}: 找不到技能 ${slug}`);
    return { id: s ? s.id : slugToId(slug), name: s ? s.name : slug, note };
  })
}));

// 分组内排序：核心 → 推荐 → 长尾；同层按安装量降序
const tierOrder = { core: 0, recommended: 1, longtail: 2 };
const groups = metaFile.groups.map((g) => ({
  ...g,
  skills: skills
    .filter((s) => s.group === g.id)
    .sort((a, b) => tierOrder[a.tier] - tierOrder[b.tier] || b.installs - a.installs)
}));

const out = { meta: metaFile.meta, groups, playlists, stats: { total: skills.length, ...counts } };
// 核心技能的案例覆盖率（仅提示，不阻断构建）
const coreSkills = skills.filter((s) => s.tier === 'core');
const withExample = coreSkills.filter((s) => s.example).length;
const missing = coreSkills.filter((s) => !s.example).map((s) => s.id);
out.stats.withExample = withExample;
writeFileSync(outFile, `// 由 scripts/build.mjs 生成，请勿手改；数据源在 data/src/\nwindow.ATLAS_DATA = ${JSON.stringify(out)};\n`, 'utf8');

if (errors.length) {
  console.error('校验失败：\n- ' + errors.join('\n- '));
  process.exit(1);
}
console.log(`已生成 ${outFile}（${(readFileSync(outFile).length / 1024 / 1024).toFixed(1)} MB）`);
console.log(`技能 ${out.stats.total} 个：核心 ${counts.core} / 推荐 ${counts.recommended} / 长尾 ${counts.longtail}；分组 ${groups.length}；推荐组合 ${playlists.length}`);
const paintCore = skills.filter((s) => s.tier === 'core' && s.paintPage).length;
console.log(`已接入 PaintSkills 独立页：${paintCore} / ${counts.core} 核心`);
// 没有原文的核心/推荐技能：说明原因，构建输出里看得见
const noDoc = skills.filter((s) => s.tier !== 'longtail' && !s.doc && !s.searchText);
console.log(`SKILL.md 原文：${skills.filter((s) => s.doc || s.searchText).length} 个${noDoc.length ? `（另有 ${noDoc.length} 个在 skills.sh 上没有正文：${noDoc.map((s) => `${s.id}（${s.docMissing ? s.docMissing.status : '未抓到'}）`).join('、')}）` : ''}；中文导读：${skills.filter((s) => s.guide).length} 个；真实案例：${withExample}/${coreSkills.length}`);
if (missing.length) console.log(`尚无案例的核心技能：${missing.join(', ')}`);
