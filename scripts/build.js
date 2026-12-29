#!/usr/bin/env node
/**
 * Cathay Tales — Static Site Generator
 *
 * Usage:
 *   node scripts/build.js
 *
 * Reads:  posts/*.md  (markdown with YAML frontmatter)
 * Writes: dist/index.html, dist/posts/*.html, dist/assets/style.css
 */

const fs = require('fs');
const path = require('path');
const { marked } = require('marked');
const matter = require('gray-matter');

const ROOT = path.resolve(__dirname, '..');
const POSTS_DIR = path.join(ROOT, 'posts');
const ESSAYS_DIR = path.join(ROOT, 'essays');
const TEMPLATES_DIR = path.join(ROOT, 'templates');
const ASSETS_DIR = path.join(ROOT, 'assets');
const STATIC_DIR = path.join(ROOT, 'static');
const DIST_DIR = path.join(ROOT, 'dist');
const DIST_POSTS_DIR = path.join(DIST_DIR, 'posts');
const DIST_HUBS_DIR = path.join(DIST_DIR, 'hubs');
const DIST_ESSAYS_DIR = path.join(DIST_DIR, 'essays');
const CLASSICS_DIR = path.join(ROOT, 'classics');
const DIST_CLASSICS_DIR = path.join(DIST_DIR, 'classics');
const DIST_ASSETS_DIR = path.join(DIST_DIR, 'assets');

// ---------- marked: enable footnotes via custom extension ----------
// Marked v12+ does not include footnotes by default. We implement a minimal version.
const footnoteRefs = new Map();   // id -> number (per-render)
const footnoteDefs = new Map();   // id -> { number, text }
const refCounts = new Map();
let footnoteCounter = 0;

function resetFootnotes() {
  refCounts.clear();
  footnoteRefs.clear();
  footnoteDefs.clear();
  footnoteCounter = 0;
}

const footnoteExtension = {
  extensions: [
    {
      name: 'footnoteRef',
      level: 'inline',
      start(src) { return src.match(/\[\^/)?.index; },
      tokenizer(src) {
        const rule = /^\[\^([^\]]+)\]/;
        const match = rule.exec(src);
        if (match) {
          return { type: 'footnoteRef', raw: match[0], id: match[1] };
        }
      },
      renderer(token) {
        if (!footnoteRefs.has(token.id)) {
          footnoteCounter++;
          footnoteRefs.set(token.id, footnoteCounter);
        }
        const num = footnoteRefs.get(token.id);
        const count = (refCounts.get(token.id) || 0) + 1;
        refCounts.set(token.id, count);
        const anchor = count === 1 ? token.id : `${token.id}-at-${count}`;
        // tooltip span is filled later in post-process (after defs are collected)
        return `<sup class="footnote-ref" id="fnref-${anchor}"><a href="#fn-${token.id}" data-fn-id="${token.id}">[${num}]</a><span class="footnote-tooltip" data-fn-id="${token.id}"></span></sup>`;
      }
    },
    {
      name: 'footnoteDef',
      level: 'block',
      start(src) { return src.match(/^\[\^/m)?.index; },
      tokenizer(src) {
        const rule = /^\[\^([^\]]+)\]:[ \t]*([^\n]*(?:\n(?![\[\n#])[^\n]*)*)/;
        const match = rule.exec(src);
        if (match) {
          return { type: 'footnoteDef', raw: match[0], id: match[1], text: match[2].trim() };
        }
      },
      renderer(token) {
        // Defer rendering — collect for end-of-document footnote section
        footnoteDefs.set(token.id, { text: token.text });
        return ''; // don't render inline
      }
    }
  ]
};

marked.use(footnoteExtension);
marked.setOptions({ gfm: true, breaks: false });

function renderFootnoteSection() {
  if (footnoteRefs.size === 0) return '';
  const items = [];
  // Order by reference appearance
  const sortedIds = [...footnoteRefs.entries()].sort((a, b) => a[1] - b[1]);
  for (const [id, num] of sortedIds) {
    const def = footnoteDefs.get(id);
    if (!def) continue;
    const htmlText = marked.parseInline(def.text);
    items.push(`<li id="fn-${id}"><p>${htmlText} <a href="#fnref-${id}" aria-label="back to text">↩</a></p></li>`);
  }
  return `<section id="notes" class="footnotes" aria-label="Notes"><ol>${items.join('\n')}</ol></section>`;
}

// ---------- helpers ----------
function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

// Series registry: slug -> display label + full source name + author + keywords
const SERIES = {
  yuewei: {
    label: 'Notes from the Thatched Study',
    full: 'Notes from the Thatched Study (阅微草堂笔记)',
    author: 'Ji Yun (纪昀)',
    author_line: 'Ji Yun (纪昀, 1724–1805)',
    keywords: 'Ji Yun, Yuewei Caotang Biji, Qing dynasty, fox spirit, ghost story',
  },
  fengshen: {
    label: 'Investiture of the Gods',
    full: 'Investiture of the Gods (封神演义)',
    author: 'Xu Zhonglin (许仲琳)',
    author_line: 'Xu Zhonglin (许仲琳, Ming dynasty)',
    keywords: 'Fengshen Yanyi, Investiture of the Gods, Chinese mythology, Shang dynasty, Jiang Ziya',
  },
  xiyuan: {
    label: "The Coroner's Notebook",
    full: 'The Washing Away of Wrongs (洗冤集录)',
    author: 'Song Ci (宋慈)',
    author_line: 'Song Ci (宋慈, 1186–1249)',
    keywords: 'Song Ci, Xiyuan Jilu, forensic science, true crime, Song dynasty, coroner',
  },
  zibuyu: {
    label: 'What the Master Would Not Discuss',
    full: 'Zibuyu (子不语)',
    author: 'Yuan Mei (袁枚)',
    author_line: 'Yuan Mei (袁枚, 1716–1798)',
    keywords: 'Yuan Mei, Zibuyu, Qing dynasty, gothic horror, ghost story, supernatural',
  },
  jinghuayuan: {
    label: 'Flowers in the Mirror',
    full: 'Flowers in the Mirror (镜花缘)',
    author: 'Li Ruzhen (李汝珍)',
    author_line: 'Li Ruzhen (李汝珍, c. 1763–1830)',
    keywords: 'Li Ruzhen, Jinghua Yuan, Chinese fantasy, Country of Women, travelogue',
  },
  pinyaozhuan: {
    label: "Quelling the Demons' Revolt",
    full: "Quelling the Demons' Revolt (三遂平妖传)",
    author: 'Luo Guanzhong (罗贯中)',
    author_line: 'Luo Guanzhong (罗贯中, c. 1330–1400)',
    keywords: "Luo Guanzhong, Sansui Pingyao Zhuan, Chinese dark fantasy, demon revolt, Ming dynasty",
  },
  sanyan: {
    label: 'Sanyan: Stories of the Late Ming',
    full: 'Sanyan — Three Vernacular Story Collections (三言)',
    author: 'Feng Menglong (冯梦龙)',
    author_line: 'Feng Menglong (冯梦龙, 1574–1646), compiler',
    keywords: 'Feng Menglong, Sanyan, Stories Old and New, Stories to Caution the World, Stories to Awaken the World, Ming dynasty, vernacular fiction',
  },
  liaozhai: {
    label: 'Strange Tales from a Chinese Studio',
    full: 'Strange Tales from a Chinese Studio (聊斋志异)',
    author: 'Pu Songling (蒲松龄)',
    author_line: 'Pu Songling (蒲松龄, 1640–1715)',
    keywords: 'Pu Songling, Liaozhai Zhiyi, Strange Tales from a Chinese Studio, Qing dynasty, fox spirit, ghost story, classical Chinese tale',
  },
  soushen: {
    label: 'In Search of the Supernatural',
    full: 'In Search of the Supernatural (搜神记)',
    author: 'Gan Bao (干宝)',
    author_line: 'Gan Bao (干宝, c. 286–336)',
    keywords: 'Gan Bao, Soushen Ji, In Search of the Supernatural, Jin dynasty, Six Dynasties, zhiguai, supernatural, ghost story',
  },
  fiction: {
    label: 'Fiction', full: 'Fiction · Cathay Tales', author: 'Cathay Tales',
    author_line: 'Cathay Tales', keywords: 'Fiction, Chinese folklore',
  },
  chuanqi: {
    label: 'Tang Tales of the Marvelous',
    full: 'Tang Tales of the Marvelous (唐传奇)',
    author: 'Various Tang Authors',
    author_line: 'Various Tang authors (7th–10th c.)',
    keywords: 'Tang chuanqi, Tang dynasty tales, classical Chinese romance, knight-errant, Tang marvels, Tang fiction',
  },
};

function getSeries(slug) {
  return SERIES[slug] || SERIES.yuewei; // default to yuewei for backwards compat
}

// ---------- HUB registry (v2.5 双轴主导航 2026-06-05) ----------
// hub frontmatter 字段必填且严格匹配 6 选 1；缺/拼错 → buildPost 抛错
// long_intro：每个 hub 的编辑性原创导读（HTML 多段，不 escape），见 ./_hub_long_intros.js
const {workshop, studyFor} = require('./_translation_desk');
const HUB_LONG_INTROS = require('./_hub_long_intros');
const readingRoutes = require('./_how_to_read');
const HUBS = [
  {
    key: 'Fox Spirits & Shapeshifters',
    slug: 'fox-spirits',
    nav_label: 'Foxes',
    h1: 'Chinese Fox Spirits & Shapeshifters',
    seo_title: 'Chinese Fox Spirits & Shapeshifters — Classical Tales in English | Cathay Tales',
    seo_description: 'Translated Chinese fox spirit tales — huli jing, fox widows, shapeshifters and the mortals who loved or feared them, from Tang dynasty to Qing.',
    keywords: 'Chinese fox spirits, huli jing, fox widow, shapeshifters, Chinese folklore, Pu Songling, Liaozhai, Ji Yun, fox wife',
    blurb: 'A missing dinner, a stolen wedding cup, a warning about the road west. How do you know when a fox is telling the truth?',
  },
  {
    key: 'Love Across Death',
    slug: 'love-across-death',
    nav_label: 'Love & Death',
    h1: 'Chinese Tales of Love Across Death',
    seo_title: 'Chinese Ghost-Romance Tales: Love Across Death — Classical Stories in English | Cathay Tales',
    seo_description: 'Translated classical Chinese tales of love that survives death — ghost brides, returning lovers, vows that cross the grave. From Tang chuanqi to Qing strange tales.',
    keywords: 'Chinese ghost romance, ghost bride, ghost wife, love after death, Nie Xiaoqian, Chinese love story, chuanqi, undying love',
    blurb: 'Who gets a bed, who sleeps outside, and who may light a lamp? In these stories a household has to make room for the dead.',
  },
  {
    key: 'Karma & Retribution',
    slug: 'karma-and-retribution',
    nav_label: 'Karma',
    h1: 'Chinese Tales of Karma & Retribution',
    seo_title: 'Chinese Tales of Karma & Retribution — Classical Buddhist & Folk Stories in English | Cathay Tales',
    seo_description: 'Translated Chinese karma tales — past-life debts, reincarnation, animals who remember who you were, and the long arithmetic of right and wrong.',
    keywords: 'Chinese karma stories, Buddhist karma, reincarnation, past life, Chinese retribution tales, Ji Yun, Yuewei Caotang Biji, moral tales',
    blurb: 'A boy wants a glimpse of a cricket. A dead man wants a shrine. Follow the cost of an order as it travels from an official to a family.',
  },
  {
    key: 'Afterlife & Underworld',
    slug: 'afterlife-and-underworld',
    nav_label: 'Afterlife',
    h1: 'Chinese Tales of the Afterlife & Underworld',
    seo_title: 'Chinese Afterlife & Underworld Tales — Classical Stories in English | Cathay Tales',
    seo_description: 'Translated Chinese underworld tales — courts of the dead, ghost magistrates, soul accounting, reincarnation queues, and the bureaucracy that even death cannot escape.',
    keywords: 'Chinese underworld, Chinese afterlife, Yama, Diyu, ghost magistrate, reincarnation, soul judgment, Chinese hell, bureaucracy of the dead',
    blurb: 'One man sits an exam for a post among the dead. Another tries to bring a complaint against the officials who work there.',
  },
  {
    key: 'Hauntings & Ghost Encounters',
    slug: 'hauntings',
    nav_label: 'Hauntings',
    h1: 'Chinese Hauntings & Ghost Encounters',
    seo_title: 'Chinese Ghost Stories: Hauntings & Encounters — Classical Tales in English | Cathay Tales',
    seo_description: 'Translated Chinese ghost-encounter tales — haunted temples, faces in the wall, late-night visitors, and the scholars who chose to keep reading anyway.',
    keywords: 'Chinese ghost stories, Chinese hauntings, ghost encounter, scholar and ghost, haunted house, Ji Yun, Pu Songling, Yuan Mei, fearless scholar',
    blurb: 'A stranger visits after dark. Listen for the first clue that gives the visitor away, and the lie that might save the host.',
  },
  {
    key: 'Taoist Marvels',
    slug: 'taoist-marvels',
    nav_label: 'Tao',
    h1: 'Chinese Tales of Taoist Marvels',
    seo_title: 'Chinese Taoist Marvels — Classical Immortal & Magic Tales in English | Cathay Tales',
    seo_description: 'Translated Chinese tales of Taoist marvels — immortals, alchemists, mountain hermits, talismans, sword-flying masters, and the long apprenticeship to the Way.',
    keywords: 'Chinese Taoist tales, xian, immortal, Chinese alchemy, mountain hermit, talisman, Taoist magic, Dao, qi cultivation, xiuzhen',
    blurb: 'A pupil wants to walk through a wall. Another must stay silent. Which is the harder lesson?',
  },
];

const HUB_BY_KEY = Object.fromEntries(HUBS.map(h => [h.key, h]));

function getHub(key) {
  if (!key) return null;
  const h = HUB_BY_KEY[key];
  if (!h) {
    throw new Error(
      `Unknown hub "${key}". Allowed: ${HUBS.map(x => x.key).join(' | ')}`
    );
  }
  return h;
}

// 朝代→标准化显示（接受 "Qing" / "Qing dynasty" / "qing" 都标准化为 "Qing dynasty"）
function normalizeDynasty(raw) {
  if (!raw) return null;
  const s = String(raw).trim();
  if (/^(multi-?era|mythic)$/i.test(s)) {
    return s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();
  }
  // 去掉末尾 "dynasty"，规范首字母大写
  const core = s.replace(/\s+dynasty$/i, '').trim();
  const normalized = core.charAt(0).toUpperCase() + core.slice(1).toLowerCase();
  // 特殊：Six Dynasties / Five Dynasties 保留两词
  if (/^(six|five)$/i.test(core)) {
    return `${normalized} Dynasties`;
  }
  return `${normalized} dynasty`;
}

// 字数→难度 chip（不依赖 frontmatter，按正文 markdown 字数自动算）
function computeDifficulty(bodyMarkdown) {
  // 简单去 frontmatter 残留+标题计数，按空白分词
  const text = bodyMarkdown
    .replace(/<details\b(?![^>]*content-warning)[^>]*>[\s\S]*?<\/details>/gi, ' ')
    .replace(/^\[\^[^\]]+\]:.*$/gm, ' ')
    .replace(/^## Related Tales[\s\S]*/m, '')
    .replace(/```[\s\S]*?```/g, ' ')       // 代码块剔除
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')  // 图片
    .replace(/\[\^[^\]]+\]/g, ' ')          // 脚注引用
    .replace(/[#*_>`~\-]+/g, ' ');          // markdown 符号
  const words = text.split(/\s+/).filter(w => /[A-Za-z]/.test(w));
  const n = words.length;
  const minutes = Math.max(1, Math.round(n / 210));
  const label = minutes <= 5 ? 'short read' : minutes <= 12 ? 'medium read' : 'long read';
  return { word_count: n, label, minutes: minutes + ' min', duration: minutes };
}

// HTML 转义（用于 attr/text content）
function escapeHtml(s) {
  if (s == null) return '';
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function seriesAnchor(series) {
  return `/#series-${series}`;
}

function renderHubNav() {
  const links = `<a href="/#stories">All tales</a><a href="/#themes">Themes</a>
      <a href="/essays/">Translation desk</a><a href="/classics/">Classics · 中文</a><a href="/about">About</a>`;
  return `<nav class="reader-nav" aria-label="Main navigation">
    <div class="desktop-links">${links}</div>
    <div class="reader-actions">
      <a href="/#find-tale" class="search-icon" aria-label="Search tales"><svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/></svg></a>
      <a class="subscribe-link" href="/#subscribe">Subscribe</a>
      <details class="mobile-nav"><summary aria-label="Menu"><span></span></summary><div>${links}<a href="/contact">Contact</a></div></details>
    </div>
  </nav>`;
}

function articleJson(meta, series) {
  const writer = meta.author || series.author;
  const data = {
    '@context': 'https://schema.org', '@type': 'Article',
    headline: meta.title, description: meta.seo_description || meta.excerpt || '',
    author: { '@type': writer === 'Cathay Tales' ? 'Organization' : 'Person', name: writer },
    publisher: { '@type': 'Organization', name: 'Cathay Tales' },
    datePublished: isoDate(meta.date), inLanguage: 'en',
    ...(meta.updated ? {dateModified: isoDate(meta.updated)} : {}),
    mainEntityOfPage: `${SITE_URL}/posts/${meta.slug}`,
    isPartOf: { '@type': 'CreativeWork', name: meta.source_book || series.full },
  };
  return JSON.stringify(data).replace(/</g, '\\u003c');
}

// Apply common head elements to full pages only. Verification and ads.txt stay byte-identical.
function writePage(file, html) {
  const route = path.relative(DIST_DIR, file).split(path.sep).join('/').replace(/(^|\/)index\.html$/, '$1').replace(/\.html$/, '');
  const url = SITE_URL + '/' + route;
  const canonical = html.includes('rel="canonical"') ? '' : `<link rel="canonical" href="${url}">`;
  const ogURL = html.includes('property="og:url"') ? '' : `<meta property="og:url" content="${url}">`;
  html = html.replace('</head>', `  ${canonical}
  ${ogURL}
  <link rel="stylesheet" href="/assets/reading.css">
  <script defer src="/assets/reading.js"></script>
</head>`);
  // Normalize internal pages, including Markdown links. Do not touch external or verification URLs.
  html = html.replace(/(<a\b[^>]*?\bhref=")([^"]+)"/gi, (match, pre, value) => {
    if (value.startsWith('#') || !/\.html(?:[?#]|$)/.test(value)) return match;
    const next = new URL(value, url);
    if (next.origin !== SITE_URL || /^\/google[a-z0-9]+\.html$/.test(next.pathname)) return match;
    const clean = next.pathname.replace(/\/index\.html$/, '/').replace(/\.html$/, '');
    return pre + clean + next.search + next.hash + '"';
  });
  fs.writeFileSync(file, html);
}

function formatDate(iso) {
  const d = new Date(iso);
  return d.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' });
}

function applyTemplate(template, vars) {
  let out = template;
  for (const [k, v] of Object.entries(vars)) {
    out = out.replaceAll(`{{${k}}}`, () => v ?? '');
  }
  return out;
}

// ---------- build ----------
function buildPost(filePath, template, allPosts) {
  resetFootnotes();
  const raw = fs.readFileSync(filePath, 'utf8');
  // Defensive: catch malformed frontmatter (e.g. [scheduled:HH:MM] malformed as markdown link)
  // so one bad post doesn't take down the whole build — the root cause of 3 cron merge failures in Jul/Aug 2026.
  let meta, content;
  try {
    ({ data: meta, content } = matter(raw));
  } catch (err) {
    console.error(`  ✗ SKIP ${path.basename(filePath)}: frontmatter parse error — ${err.message.split('\n')[0]}`);
    return null;
  }

  if (!/^[a-z0-9-]+$/.test(meta.slug || '')) throw Error('Invalid slug in ' + filePath);
  // Render body
  const bodyHtml = marked.parse(content);
  const missing = [...footnoteRefs.keys()].filter(k => !footnoteDefs.has(k));
  const unused = [...footnoteDefs.keys()].filter(k => !footnoteRefs.has(k));
  if (missing.length || unused.length) throw Error(`Footnotes in ${meta.slug}: missing ${missing}, unused ${unused}`);
  const footnotesHtml = renderFootnoteSection();

  // ---- Inject hover tooltips into footnote refs ----
  let bodyWithTooltips = bodyHtml;
  for (const [id, def] of footnoteDefs.entries()) {
    const inlineHtml = marked.parseInline(def.text);
    const plain = inlineHtml
      .replace(/<[^>]+>/g, '')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/\s+/g, ' ')
      .trim();
    const truncated = plain.length > 320 ? plain.slice(0, 317) + '...' : plain;
    const titleAttr = truncated
      .replace(/&/g, '&amp;')
      .replace(/"/g, '&quot;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
    const safeId = id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    bodyWithTooltips = bodyWithTooltips
      .replace(
        new RegExp(`<a href="#fn-${safeId}" data-fn-id="${safeId}">`, 'g'),
        `<a href="#fn-${id}" data-fn-id="${id}" title="${titleAttr}">`
      )
      .replace(
        new RegExp(`<span class="footnote-tooltip" data-fn-id="${safeId}"></span>`, 'g'),
        `<span class="footnote-tooltip" data-fn-id="${id}">${inlineHtml}</span>`
      );
  }

  let fullContent = bodyWithTooltips + footnotesHtml;

  // ---- Cleanup: strip empty headings + adjacent <hr> pair ----
  fullContent = fullContent
    .replace(/<hr>\s*<h2[^>]*>\s*Annotations\s*<\/h2>\s*<hr>/gi, '<hr>')
    .replace(/<h([1-6])[^>]*>\s*<\/h\1>/g, '')
    .replace(/(<hr>\s*){2,}/g, '<hr>');

  const hasSource = fullContent.includes('<details class="original-text">');
  const cleanedContent = fullContent.replace('<details class="original-text">', '<details class="original-text" id="source">');
  const study = studyFor(meta.slug);
  const paths = [
    hasSource && '<a href="#source">Source ↓</a>',
    footnotesHtml && '<a href="#notes">Notes ↓</a>',
    study && `<a href="/essays/#${study}">Compare translations ↗</a>`,
  ].filter(Boolean);

  const outName = `${meta.slug}.html`;
  const tags = (meta.tags || []).join(', ');
  const titleBilingual = meta.title_zh && !meta.title.includes(meta.title_zh) ? `${meta.title} / ${meta.title_zh}` : meta.title;
  const series = getSeries(meta.series);

  // ---- v2.5 hub/dynasty/difficulty 校验+派生 ----
  if (!meta.hub) {
    throw new Error(
      `[${meta.slug}] frontmatter.hub 缺失（v2.5 双轴主导航铁律），必填 6 hub 之一：\n  ${HUBS.map(h => h.key).join('\n  ')}`
    );
  }
  if (!meta.dynasty) {
    throw new Error(
      `[${meta.slug}] frontmatter.dynasty 缺失（v2.5 必填），如 Tang / Song / Ming / Qing / Multi-era / Mythic`
    );
  }
  const hub = getHub(meta.hub);
  const dynastyLabel = normalizeDynasty(meta.dynasty);
  const diff = computeDifficulty(content);

  // chip 一行：Hub · 朝代 · 难度 · 丛书
  const chipHtml = `
    <nav class="post-chips" aria-label="Tale categories">
      <a class="chip chip-hub" href="../hubs/${hub.slug}">${escapeHtml(hub.nav_label)}</a>
      <span class="chip chip-dynasty">${escapeHtml(dynastyLabel)}</span>
      <span class="chip chip-difficulty">${diff.minutes} read</span>
      <a class="chip chip-series" href="${seriesAnchor(meta.series)}">${escapeHtml(series.label)}</a>
    </nav>
    <nav class="passage-links" aria-label="Reading aids">${paths.join('')}</nav>`;

  // chip 注入：把 chip 放在第一个 </h1> 之后（精确定位到正文标题下）
  let contentWithChips = cleanedContent;
  const h1CloseRe = /<\/h1>/;
  if (h1CloseRe.test(contentWithChips)) {
    contentWithChips = contentWithChips.replace(h1CloseRe, '</h1>\n' + chipHtml);
  } else {
    // 没 H1 兜底：前置
    contentWithChips = chipHtml + '\n' + contentWithChips;
  }

  // Avoid duplicating a story the editor already recommended in the text.
  const alreadyLinked = new Set([...cleanedContent.matchAll(/href="(?:\.\.\/|\/)posts\/([a-z0-9-]+)/g)].map(m=>m[1]));
  let relatedHtml = '';
  if (Array.isArray(allPosts) && allPosts.length) {
    const sameHub = allPosts
      .filter(p => p.hub_obj && p.hub_obj.key === hub.key && p.slug !== meta.slug && !alreadyLinked.has(p.slug) && !p.noindex)
      .sort((a, b) => new Date(b.date) - new Date(a.date))
      .slice(0, 2);
    if (sameHub.length) {
      const cards = sameHub.map(p => {
        const titleHtml = p.title_zh && !p.title.includes(p.title_zh)
          ? `${escapeHtml(p.title)} <span class="title-zh">/ ${escapeHtml(p.title_zh)}</span>`
          : escapeHtml(p.title);
        const chipLine = `
          <span class="hub-card-chip chip-dynasty">${escapeHtml(p.dynasty_label)}</span>
          <span class="hub-card-chip chip-difficulty">${p.difficulty.minutes} read</span>`;
        return `
      <article class="tale-card hub-tale-card related-tale-card">
        <a href="../${p.outPath.replace(/\.html$/, '')}">
          <div class="meta">${formatDate(p.date)}</div>
          <h3>${titleHtml}</h3>
          <div class="hub-card-chips">${chipLine}
          </div>
          <p class="excerpt">${escapeHtml(p.excerpt || '')}</p>
        </a>
      </article>`;
      }).join('');
      relatedHtml = `
      <section class="related-tales">
        <hr>
        <h2 class="related-tales-heading">More from <a href="../hubs/${hub.slug}">${escapeHtml(hub.h1)}</a></h2>
        <div class="related-tales-grid">${cards}
        </div>
        <p class="related-tales-more"><a href="../hubs/${hub.slug}">→ Browse all ${escapeHtml(hub.nav_label)} tales</a></p>
      </section>`;
    }
  }

  const html = applyTemplate(template, {
    TITLE: escapeHtml(titleBilingual),
    ARTICLE_JSON: articleJson(meta, series),
    POST_URL: SITE_URL + '/posts/' + meta.slug,
    SEO_DESCRIPTION: escapeHtml(meta.seo_description || meta.excerpt || ''),
    TAGS: escapeHtml(tags),
    DATE: isoDate(meta.date),
    DATE_FORMATTED: formatDate(meta.date),
    REVISION: meta.updated ? `<p class="revision">Revised <time datetime="${isoDate(meta.updated)}">${formatDate(meta.updated)}</time></p>` : '',
    TALE_NUMBER: meta.tale_number || '?',
    CONTENT: contentWithChips,
    RELATED_TALES: relatedHtml,
    POST_CHIPS: chipHtml,
    HUB_NAV: renderHubNav(),
    SERIES_URL: seriesAnchor(meta.series || 'yuewei'),
    SERIES_LABEL: escapeHtml(series.label),
    SERIES_LABEL_FULL: series.full,
    SERIES_KEYWORDS: series.keywords,
    AUTHOR_NAME: meta.author || series.author,
    AUTHOR_LINE: escapeHtml(meta.author || series.author_line),
    NOINDEX_META: meta.noindex ? '<meta name="robots" content="noindex, follow">' : '',
    CSS_PATH: '../assets/style.css',
    HOME_PATH: '../',
    ASSETS_BASE: '../assets/',
  });

  writePage(path.join(DIST_POSTS_DIR, outName), html);
  return {
    ...meta,
    outPath: `posts/${outName}`,
    bodyHtml: cleanedContent,
    hub_obj: hub,
    dynasty_label: dynastyLabel,
    difficulty: diff,
  };
}

function buildIndex(posts, template) {
  // 倒序：最新发布的在最前；同日按文件名（数字前缀）倒序作 tiebreaker
  const sorted = [...posts].sort((a, b) => {
    const d = new Date(b.date) - new Date(a.date);
    return d !== 0 ? d : (b.outPath || '').localeCompare(a.outPath || '');
  });
  const cards = sorted.map(p => {
    const headline = p.title.split(/: | — /)[0];
    const extra = [p.title, p.title_zh, p.slug.replaceAll('-', ' '), p.volume,
      getSeries(p.series).full, p.reading_name, ...(p.tags || [])].filter(Boolean).join(' ');
    return `<article class="tale-card" data-series="${p.series}" data-duration="${p.difficulty.duration}" data-terms="${escapeHtml(extra)}">
      <a href="/posts/${p.slug}" data-entry="archive">
        <span class="meta">${escapeHtml(p.hub_obj.nav_label)} · ${p.difficulty.minutes}</span>
        <h3>${escapeHtml(headline)} <span lang="zh" class="title-zh">${escapeHtml(p.title_zh?.split('：')[0] || '')}</span></h3>
        <span class="date-line">${formatDate(p.date)}</span>
      </a>
    </article>`;
  }).join('');
  const sources = Object.entries(SERIES).filter(([key]) => posts.some(p => p.series === key));
  const options = sources.map(([key, s]) => `<option value="${key}">${escapeHtml(s.label)}</option>`).join('');
  const seriesList = sources.map(([key,s]) => {
    const entries = sorted.filter(p => p.series === key);
    const list = entries.map(p => `<li><a href="/posts/${p.slug}">${escapeHtml(p.title.split(/: | — /)[0])}</a></li>`).join('');
    return `<details id="series-${key}"><summary>${escapeHtml(s.full)} <small>${entries.length}</small></summary><ul>${list}</ul></details>`;
  }).join('');
  // hub 入口区：6 张大卡片
  const hubEntries = HUBS.map(h => {
    const count = posts.filter(p => p.hub_obj && p.hub_obj.key === h.key).length;
    const countLabel = count === 0
      ? '<span class="hub-count hub-count-empty">coming soon</span>'
      : `<span class="hub-count">${count} tale${count === 1 ? '' : 's'}</span>`;
    return `
    <a class="hub-card" href="hubs/${h.slug}">
      <div class="hub-card-head">
        <span class="hub-card-label">${escapeHtml(h.nav_label)}</span>
        ${countLabel}
      </div>
      <h3 class="hub-card-title">${escapeHtml(h.h1.replace(/^Chinese (Tales of |Hauntings & |Fox |Taoist )/i, m => m))}</h3>
      <p class="hub-card-blurb">${escapeHtml(h.blurb)}</p>
    </a>`;
  }).join('');

  const hubEntriesHtml = `
    <section id="themes" class="hubs-section">
      <h2>Browse by theme</h2>
      <p class="hubs-section-lead">Six themed hubs gather tales across centuries — pick one to follow a single thread of Chinese folklore.</p>
      <div class="hub-grid">${hubEntries}
      </div>
    </section>`;

  let html = template.replace('{{TALE_LIST}}', cards);
  html = html.replace('{{HUB_NAV}}', renderHubNav(''));
  html = html.replace('{{HUB_ENTRIES}}', hubEntriesHtml);
  html = html.replace('{{HOW_TO_READ}}', () => readingRoutes(sorted, escapeHtml));
  html = html.replace('{{SOURCE_OPTIONS}}', () => options).replace('{{SOURCES}}', () => seriesList);
  writePage(path.join(DIST_DIR, 'index.html'), html);
}

function buildHubs(posts, template) {
  ensureDir(DIST_HUBS_DIR);
  for (const hub of HUBS) {
    const inHub = posts
      .filter(p => p.hub_obj && p.hub_obj.key === hub.key)
      .sort((a, b) => new Date(b.date) - new Date(a.date));

    let cards;
    if (inHub.length === 0) {
      cards = `
      <p class="hub-empty">
        No tales translated for this hub yet — new ones are added weekly.
        In the meantime, <a href="../">browse all tales</a> or
        <a href="../#subscribe">subscribe</a> to hear when this hub opens.
      </p>`;
    } else {
      cards = inHub.map(p => {
        const titleHtml = p.title_zh && !p.title.includes(p.title_zh)
          ? `${escapeHtml(p.title)} <span class="title-zh">/ ${escapeHtml(p.title_zh)}</span>`
          : escapeHtml(p.title);
        const chipLine = `
          <span class="hub-card-chip chip-dynasty">${escapeHtml(p.dynasty_label)}</span>
          <span class="hub-card-chip chip-difficulty">${p.difficulty.minutes} read</span>`;
        return `
      <article class="tale-card hub-tale-card">
        <a href="../${p.outPath.replace(/\.html$/, '')}">
          <div class="meta">${formatDate(p.date)}</div>
          <h3>${titleHtml}</h3>
          <div class="hub-card-chips">${chipLine}
          </div>
          <p class="excerpt">${escapeHtml(p.excerpt || '')}</p>
        </a>
      </article>`;
      }).join('');
    }

    const html = applyTemplate(template, {
      HUB_KEY: escapeHtml(hub.key),
      HUB_NAV_LABEL: escapeHtml(hub.nav_label),
      HUB_H1: escapeHtml(hub.h1),
      HUB_SEO_TITLE: escapeHtml(hub.seo_title),
      HUB_SEO_DESCRIPTION: escapeHtml(hub.seo_description),
      HUB_KEYWORDS: escapeHtml(hub.keywords),
      HUB_BLURB: escapeHtml(hub.blurb),
      HUB_LONG_INTRO: HUB_LONG_INTROS[hub.slug] || '',
      HUB_SLUG: hub.slug,
      HUB_CARDS: cards,
      HUB_COUNT: inHub.length,
      HUB_NAV: renderHubNav(),
      CSS_PATH: '../assets/style.css',
      HOME_PATH: '../',
      ASSETS_BASE: '../assets/',
    });
    writePage(path.join(DIST_HUBS_DIR, `${hub.slug}.html`), html);
  }
}

// ---------- Essays (long-form editorial) ----------
function buildEssay(filePath, template) {
  resetFootnotes();
  const raw = fs.readFileSync(filePath, 'utf8');
  const { data: meta, content } = matter(raw);
  const required = ['title', 'slug', 'date', 'deck', 'seo_description'];
  for (const k of required) {
    if (!meta[k]) throw new Error(`Essay ${path.basename(filePath)} missing required frontmatter field: ${k}`);
  }
  // marked rendering with footnote support already configured globally
  let bodyHtml = marked.parse(content);
  bodyHtml += renderFootnoteSection();
  // strip the leading <h1> from body since template renders title separately
  bodyHtml = bodyHtml.replace(/^\s*<h1[^>]*>[\s\S]*?<\/h1>\s*/, '');

  const wordCount = content.split(/\s+/).filter(Boolean).length;
  const readingTime = meta.reading_time || Math.max(3, Math.round(wordCount / 200));
  const tags = Array.isArray(meta.tags) ? meta.tags.join(', ') : (meta.tags || '');

  const html = applyTemplate(template, {
    TITLE: escapeHtml(meta.title),
    DECK: escapeHtml(meta.deck),
    SEO_DESCRIPTION: escapeHtml(meta.seo_description),
    TAGS: escapeHtml(tags),
    DATE: isoDate(meta.date),
    DATE_FORMATTED: formatDate(meta.date),
    UPDATED: isoDate(meta.updated || meta.date),
    READING_TIME: String(readingTime),
    CONTENT: bodyHtml,
    HUB_NAV: renderHubNav(),
  });

  ensureDir(DIST_ESSAYS_DIR);
  const outPath = `essays/${meta.slug}.html`;
  writePage(path.join(DIST_DIR, outPath), html);
  return {
    slug: meta.slug,
    title: meta.title,
    deck: meta.deck,
    date: meta.date,
    updated: meta.updated,
    readingTime,
    outPath,
  };
}

function buildEssaysIndex(essays) {
  // The desk and its related reading guides share the permanent /essays/ address.
  const list = essays
    .slice()
    .sort((a, b) => (a.date < b.date ? 1 : -1))
    .map(e => `      <article class="essay-card">
        <div class="essay-card-meta">
          <span class="essay-label">Reading guide</span>
          <time datetime="${e.date}">${formatDate(e.date)}</time>
          <span class="essay-reading-time">${e.readingTime} min read</span>
        </div>
        <h2 class="essay-card-title"><a href="${e.slug}">${escapeHtml(e.title)}</a></h2>
        <p class="essay-card-deck">${escapeHtml(e.deck)}</p>
      </article>`).join('\n');

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Translation Desk · Classical Chinese in English · Cathay Tales</title>
  <meta name="description" content="Compare two English renderings of eight passages from classical Chinese stories. Open each translation to see how it changes the scene.">
  <meta name="author" content="Cathay Tales">
  <meta property="og:type" content="website">
  <meta property="og:title" content="Translation Desk · Classical Chinese in English · Cathay Tales">
  <meta property="og:description" content="Eight short passages, each with two English translations and a note on what changes.">
  <meta property="og:site_name" content="Cathay Tales — Classical Chinese Tales in English">
  <meta property="og:image" content="https://cathaytales.com/assets/og-image.png">
  <script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-7452174054733876" crossorigin="anonymous"></script>
  <link rel="icon" href="../assets/favicon.ico" sizes="any">
  <link rel="apple-touch-icon" href="../assets/apple-touch-icon.png">
  <link rel="alternate" type="application/rss+xml" title="Cathay Tales — RSS Feed" href="https://cathaytales.com/feed.xml">
  <link rel="stylesheet" href="../assets/style.css">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,400;0,500;0,600;1,400&family=Noto+Serif+SC:wght@400;500;700&family=Inter:wght@400;500&display=swap" rel="stylesheet">
  <script async src="https://www.googletagmanager.com/gtag/js?id=G-S60FWRGXNY"></script>
  <script>
    window.dataLayer = window.dataLayer || [];
    function gtag(){dataLayer.push(arguments);}
    gtag('js', new Date());
    gtag('config', 'G-S60FWRGXNY');
  </script>
</head>
<body>
  <header class="site-header">
    <div class="container">
      <a href="../" class="brand">
        <img class="brand-mark" src="../assets/brand-fox.jpg?v=3" alt="Cathay Tales — black fox under a red sun">
        <span class="brand-text">
          <span class="brand-en">Cathay Tales</span>
          <span class="brand-zh">Classical Chinese Tales · in English with annotations</span>
        </span>
      </a>
      ${renderHubNav('../')}
    </div>
  </header>
  <main class="container">
    <section class="desk">
      <p class="eyebrow">Translation desk <span>·</span> 譯讀</p>
      <h1>One line, two readings</h1>
      <p class="desk-intro">Can a fox keep a stolen cup? Has a suspect just confessed? Try two English versions of the same line. Open either one to see what a single word changes.</p>
      <p class="desk-note">No Chinese required. Some passages reveal endings. <a href="#guides">Skip to the reading guide ↓</a></p>
      ${workshop(escapeHtml)}
      <p class="desk-note">These are alternative renderings by Cathay Tales, prepared with AI assistance. Each Chinese line links to its source. <a href="/about#method">How we work</a></p>
    </section>
    <section class="essay-list-page" id="guides">
${list}
    </section>
  </main>
  <a class="kofi-float" href="https://ko-fi.com/cathaytales" target="_blank" rel="noopener" aria-label="Support Cathay Tales on Ko-fi">
    <span class="kofi-float-emoji">🍵</span>
    <span class="kofi-float-text">Tip</span>
  </a>
  <footer class="site-footer">
    <div class="container">
      <p>© 2026 Cathay Tales. Translations &amp; annotations under <a href="https://creativecommons.org/licenses/by-nc/4.0/">CC BY-NC 4.0</a>. Source texts are in the public domain.</p>
      <p class="footer-links"><a href="../about">About</a> · <a href="../privacy">Privacy</a> · <a href="../contact">Contact</a> · <a href="../feed.xml">RSS</a></p>
      <p class="footer-zh">山有狐，月正红。</p>
    </div>
  </footer>
</body>
</html>
`;
  ensureDir(DIST_ESSAYS_DIR);
  writePage(path.join(DIST_ESSAYS_DIR, 'index.html'), html);
}

// ---------- Classics （古书 · 中文精读） ----------
function isoDate(d) {
  const dt = (d instanceof Date) ? d : new Date(d);
  return dt.toISOString().slice(0, 10);
}

// 古书中文页的共享 HTML 外壳（列表页用；文章页用 templates/classic.html）
function classicsPageHtml({ rootPrefix, title, description, mainHtml }) {
  title = escapeHtml(title);
  description = escapeHtml(description);
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${title} · Cathay Tales 古书</title>
  <meta name="description" content="${description}">
  <meta name="author" content="Cathay Tales">
  <meta property="og:type" content="website">
  <meta property="og:title" content="${title}">
  <meta property="og:description" content="${description}">
  <meta property="og:site_name" content="Cathay Tales 古书 · 中文经典精读">
  <meta property="og:image" content="https://cathaytales.com/assets/og-image.png">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="${title}">
  <meta name="twitter:description" content="${description}">
  <meta name="twitter:image" content="https://cathaytales.com/assets/og-image.png">
  <script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-7452174054733876" crossorigin="anonymous"></script>
  <link rel="icon" href="${rootPrefix}assets/favicon.ico" sizes="any">
  <link rel="apple-touch-icon" href="${rootPrefix}assets/apple-touch-icon.png">
  <link rel="stylesheet" href="${rootPrefix}assets/style.css">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,400;0,500;0,600;1,400&family=Noto+Serif+SC:wght@400;500;700&family=Inter:wght@400;500&display=swap" rel="stylesheet">
  <script async src="https://www.googletagmanager.com/gtag/js?id=G-S60FWRGXNY"></script>
  <script>
    window.dataLayer = window.dataLayer || [];
    function gtag(){dataLayer.push(arguments);}
    gtag('js', new Date());
    gtag('config', 'G-S60FWRGXNY');
  </script>
</head>
<body class="classics-page">
  <header class="site-header">
    <div class="container">
      <a href="${rootPrefix}" class="brand">
        <img class="brand-mark" src="${rootPrefix}assets/brand-fox.jpg?v=3" alt="Cathay Tales — black fox under a red sun">
        <span class="brand-text">
          <span class="brand-en">Cathay Tales</span>
          <span class="brand-zh">古书 Classical Chinese Texts · 中文精读整理</span>
        </span>
      </a>
      ${renderHubNav(rootPrefix, 'classics')}
    </div>
  </header>
  <main class="container">
${mainHtml}
  </main>
  <a class="kofi-float" href="https://ko-fi.com/cathaytales" target="_blank" rel="noopener" aria-label="Support Cathay Tales on Ko-fi">
    <span class="kofi-float-emoji">🍵</span>
    <span class="kofi-float-text">Tip</span>
  </a>
  <footer class="site-footer">
    <div class="container">
      <p>© 2026 Cathay Tales. 古书整理文字以 <a href="https://creativecommons.org/licenses/by-nc/4.0/">CC BY-NC 4.0</a> 协议发布；典籍原文属公有领域。</p>
      <p class="footer-links"><a href="${rootPrefix}">故事 · Tales</a> · <a href="${rootPrefix}classics/">古书目录</a> · <a href="${rootPrefix}about">About</a> · <a href="${rootPrefix}contact">Contact</a></p>
      <p class="footer-zh">山有狐，月正红。</p>
    </div>
  </footer>
</body>
</html>
`;
}

function readClassicMeta(fp) {
  const { data: meta } = matter(fs.readFileSync(fp, 'utf8'));
  return {
    file: fp,
    slug: meta.slug,
    title: meta.title,
    subtitle: meta.subtitle || '',
    source: meta.source || '',
    date: meta.date,
    order: Number(meta.order) || 0,
  };
}

// kind: 'excerpt'（按卷节选，书目录下）| 'theme'（主题精读，themes/ 下）
function buildClassicPage(filePath, template, book, pageCtx) {
  resetFootnotes();
  const raw = fs.readFileSync(filePath, 'utf8');
  const { data: meta, content } = matter(raw);
  const required = ['title', 'slug', 'date', 'source', 'seo_description'];
  for (const k of required) {
    if (!meta[k]) throw new Error(`Classic ${path.basename(filePath)} missing required frontmatter: ${k}`);
  }
  let bodyHtml = marked.parse(content);
  bodyHtml += renderFootnoteSection();
  bodyHtml = bodyHtml.replace(/^\s*<h1[^>]*>[\s\S]*?<\/h1>\s*/, '');

  const charCount = content.replace(/\s/g, '').length;
  const readingTime = meta.reading_time || Math.max(4, Math.round(charCount / 400));

  const html = applyTemplate(template, {
    TITLE: escapeHtml(meta.title),
    SUBTITLE: escapeHtml(meta.subtitle || ''),
    SEO_DESCRIPTION: escapeHtml(meta.seo_description),
    SOURCE: escapeHtml(meta.source),
    BOOK_TITLE: escapeHtml(book.book_title),
    BOOK_SLUG: escapeHtml(book.book_slug),
    DATE: isoDate(meta.date),
    READING_TIME: String(readingTime),
    CONTENT: bodyHtml,
    HUB_NAV: renderHubNav(pageCtx.rootPrefix, 'classics'),
    PAGER: pageCtx.pager,
    ROOT: pageCtx.rootPrefix,
    BOOK_LINK: pageCtx.bookLink,
    LABEL: pageCtx.label,
  });

  ensureDir(path.dirname(pageCtx.outPath));
  writePage(pageCtx.outPath, html);
}

function buildExcerptPager(book, excerpts, i) {
  const prev = excerpts[i - 1];
  const next = excerpts[i + 1];
  return [
    prev
      ? `<a class="classic-pager-prev" href="${prev.slug}"><span class="pager-dir">← 上一篇</span><span class="pager-title">${escapeHtml(prev.title)}</span></a>`
      : '<span></span>',
    `<a class="classic-pager-toc" href="./"><span class="pager-dir">《${escapeHtml(book.book_title)}》</span><span class="pager-title">返回书页</span></a>`,
    next
      ? `<a class="classic-pager-next" href="${next.slug}"><span class="pager-dir">下一篇 →</span><span class="pager-title">${escapeHtml(next.title)}</span></a>`
      : '<span></span>',
  ].join('\n        ');
}

function buildThemePager(book, themes, i) {
  const prev = themes[i - 1];
  const next = themes[i + 1];
  return [
    prev
      ? `<a class="classic-pager-prev" href="${prev.slug}"><span class="pager-dir">← 上一主题</span><span class="pager-title">${escapeHtml(prev.title)}</span></a>`
      : '<span></span>',
    `<a class="classic-pager-toc" href="../"><span class="pager-dir">《${escapeHtml(book.book_title)}》</span><span class="pager-title">主题目录</span></a>`,
    next
      ? `<a class="classic-pager-next" href="${next.slug}"><span class="pager-dir">下一主题 →</span><span class="pager-title">${escapeHtml(next.title)}</span></a>`
      : '<span></span>',
  ].join('\n        ');
}

function buildBookIndex(book, introMarkdown, excerpts, themes, plannedThemes) {
  const introHtml = marked.parse(introMarkdown);
  const excerptList = excerpts.map((e, i) => `        <li>
          <a href="${e.slug}">
            <span class="excerpt-index">${String(i + 1).padStart(2, '0')}</span>
            <span class="excerpt-title">${escapeHtml(e.title)}</span>
            <span class="excerpt-sub">${escapeHtml(e.subtitle || '')}</span>
            <span class="excerpt-source">${escapeHtml(e.source || '')}</span>
          </a>
        </li>`).join('\n');
  const themeList = themes.map((t, i) => `        <li>
          <a href="themes/${t.slug}">
            <span class="excerpt-index">T${String(i + 1).padStart(2, '0')}</span>
            <span class="excerpt-title">${escapeHtml(t.title)}</span>
            <span class="excerpt-sub">${escapeHtml(t.subtitle || '')}</span>
            <span class="excerpt-source">${escapeHtml(t.source || '')}</span>
          </a>
        </li>`).join('\n');
  const themeSection = themes.length ? `      <h2 id="themes">主题精读 · 带着问题读通鉴</h2>
      <p class="classic-deck">不按卷顺序，而是按组织问题跨卷精选案例，每个案例配<strong>原文 · 简注 · 白话</strong>，并用五个透镜分析：<strong>识人</strong>（言辞、行为、利益、真实意图是否一致）、<strong>组织判断</strong>（正式组织结构与实际权力结构的差距）、<strong>战略判断</strong>（进、退、等、联合、分化）、<strong>历史感</strong>（看似特殊的问题在组织史中反复出现）、<strong>因果分析</strong>（大事是几年甚至几十年的积累）。</p>
      <ol class="classic-excerpt-list">
${themeList}
      </ol>
${plannedThemes.length ? `      <p class="classic-themes-planned"><strong>后续规划：</strong>${plannedThemes.map(t => escapeHtml(t)).join(' · ')}</p>` : ''}`
    : (plannedThemes.length ? `      <h2 id="themes">主题精读 · 带着问题读通鉴</h2>
      <p class="classic-themes-planned"><strong>规划中：</strong>${plannedThemes.map(t => escapeHtml(t)).join(' · ')}</p>` : '');
  const mainHtml = `    <article class="classic-book">
      <nav class="classic-breadcrumb" aria-label="面包屑">
        <a href="../../classics/">古书</a>
      </nav>
      <div class="classic-book-header">
        <span class="classic-label">古书 · 精读</span>
        <h1>《${escapeHtml(book.book_title)}》</h1>
        <p class="classic-book-era">${escapeHtml(book.era || '')}</p>
        <p class="classic-deck">${escapeHtml(book.deck || '')}</p>
      </div>
      <div class="classic-book-intro">
${introHtml}
      </div>
${themeSection}
      <h2>按卷节选 · 臣光曰名论</h2>
      <ol class="classic-excerpt-list">
${excerptList}
      </ol>
    </article>`;
  const html = classicsPageHtml({
    rootPrefix: '../../',
    title: `《${book.book_title}》节选精读`,
    description: book.deck || `《${book.book_title}》精读整理：原文、注释、白话与导读。`,
    mainHtml,
  });
  ensureDir(path.join(DIST_CLASSICS_DIR, book.book_slug));
  writePage(path.join(DIST_CLASSICS_DIR, book.book_slug, 'index.html'), html);
}

function buildClassicsIndex(books) {
  const cards = books.map(b => `      <a class="classic-book-card" href="${b.book_slug}/">
        <h2>《${escapeHtml(b.book_title)}》</h2>
        <p class="book-era">${escapeHtml(b.era || '')}</p>
        <p class="book-deck">${escapeHtml(b.deck || '')}</p>
        <p class="book-count">已整理 ${b.excerptCount} 篇按卷节选${b.themeCount ? ` · ${b.themeCount} 个主题精读` : ''} · 进入全书 →</p>
      </a>`).join('\n');
  const mainHtml = `    <section class="classics-list-page">
      <h1>古书 · Classics</h1>
      <p class="classics-list-lead">不从头啃原典。这里把中国典籍中最值得精读的段落挑出来整理：<strong>原文精校 · 简注 · 白话大意 · 背景导读</strong>。两种读法——<a href="zizhi-tongjian/">按卷节选</a>读名论，或<strong>带着组织问题</strong>（识人、权力、战略、制度……）跨卷读主题精选。每篇独立可读，十几分钟读完一段两千年来反复被引用的文字。</p>
      <p class="classics-list-lead">英文故事板块在<a href="../">这里</a>。</p>
${cards}
      <p class="classics-list-note">更多古书整理中。</p>
    </section>`;
  const html = classicsPageHtml({
    rootPrefix: '../',
    title: '古书目录',
    description: '中国典籍精读整理：《资治通鉴》等古书的精选段落与主题案例，原文、注释、白话与导读，每篇独立可读。',
    mainHtml,
  });
  ensureDir(DIST_CLASSICS_DIR);
  writePage(path.join(DIST_CLASSICS_DIR, 'index.html'), html);
}

function buildClassics(template) {
  if (!fs.existsSync(CLASSICS_DIR)) return [];
  const sitemapEntries = [];
  const bookSummaries = [];
  for (const dir of fs.readdirSync(CLASSICS_DIR)) {
    const bookPath = path.join(CLASSICS_DIR, dir);
    if (!fs.statSync(bookPath).isDirectory()) continue;
    const bookMdPath = path.join(bookPath, '_book.md');
    if (!fs.existsSync(bookMdPath)) throw new Error(`Classics dir ${dir} missing _book.md`);
    const bookRaw = matter(fs.readFileSync(bookMdPath, 'utf8'));
    const bm = bookRaw.data;
    const book = {
      book_slug: bm.book_slug || dir,
      book_title: bm.book_title || dir,
      era: bm.era || '',
      deck: bm.deck || '',
    };

    // 按卷节选：书目录根部的 *.md（排除 _book.md）
    const excerptFiles = fs.readdirSync(bookPath)
      .filter(f => f.endsWith('.md') && f !== '_book.md')
      .sort();
    const excerpts = excerptFiles
      .map(f => readClassicMeta(path.join(bookPath, f)))
      .sort((a, b) => (a.order - b.order) || (a.date < b.date ? -1 : 1));

    // 主题精读：themes/*.md
    const themesDir = path.join(bookPath, 'themes');
    const themeFiles = fs.existsSync(themesDir)
      ? fs.readdirSync(themesDir).filter(f => f.endsWith('.md')).sort()
      : [];
    const themes = themeFiles
      .map(f => readClassicMeta(path.join(themesDir, f)))
      .sort((a, b) => (a.order - b.order) || (a.date < b.date ? -1 : 1));

    excerpts.forEach((ex, i) => {
      buildClassicPage(ex.file, template, book, {
        rootPrefix: '../../',
        bookLink: './',
        label: '精读',
        outPath: path.join(DIST_CLASSICS_DIR, book.book_slug, `${ex.slug}.html`),
        pager: buildExcerptPager(book, excerpts, i),
      });
      sitemapEntries.push({
        loc: `${SITE_URL}/classics/${book.book_slug}/${ex.slug}`,
        lastmod: isoDate(ex.date),
        priority: '0.7',
      });
    });

    themes.forEach((t, i) => {
      buildClassicPage(t.file, template, book, {
        rootPrefix: '../../../',
        bookLink: '../',
        label: '主题精读',
        outPath: path.join(DIST_CLASSICS_DIR, book.book_slug, 'themes', `${t.slug}.html`),
        pager: buildThemePager(book, themes, i),
      });
      sitemapEntries.push({
        loc: `${SITE_URL}/classics/${book.book_slug}/themes/${t.slug}`,
        lastmod: isoDate(t.date),
        priority: '0.72',
      });
    });

    const plannedThemes = Array.isArray(bm.planned_themes) ? bm.planned_themes : [];
    buildBookIndex(book, bookRaw.content, excerpts, themes, plannedThemes);
    sitemapEntries.push({ loc: `${SITE_URL}/classics/${book.book_slug}/`, priority: '0.65' });
    bookSummaries.push({ ...book, excerptCount: excerpts.length, themeCount: themes.length });
  }
  buildClassicsIndex(bookSummaries);
  sitemapEntries.push({ loc: `${SITE_URL}/classics/`, priority: '0.7' });
  return sitemapEntries;
}

function copyAssets() {
  ensureDir(DIST_ASSETS_DIR);
  for (const file of fs.readdirSync(ASSETS_DIR)) {
    fs.copyFileSync(path.join(ASSETS_DIR, file), path.join(DIST_ASSETS_DIR, file));
  }
}

function copyStatic() {
  if (!fs.existsSync(STATIC_DIR)) return;
  for (const file of fs.readdirSync(STATIC_DIR)) {
    const src = path.join(STATIC_DIR, file);
    if (fs.statSync(src).isFile()) {
      const destination = path.join(DIST_DIR, file);
      if (['about.html', 'contact.html', 'privacy.html'].includes(file)) {
        writePage(destination, fs.readFileSync(src, 'utf8').replace('{{HUB_NAV}}', renderHubNav()));
      } else fs.copyFileSync(src, destination);
    }
  }
}

const SITE_URL = 'https://cathaytales.com';

function buildSitemap(posts, essays = [], classicUrls = []) {
  // Only report dates backed by publication or a recorded editorial revision.
  const lastChange = items => items.map(p => isoDate(p.updated || p.date)).sort().pop();
  const urls = [
    { loc: `${SITE_URL}/`, lastmod: lastChange(posts), priority: '1.0' },
    { loc: `${SITE_URL}/about`, priority: '0.7' },
    { loc: `${SITE_URL}/contact`, priority: '0.5' },
    { loc: `${SITE_URL}/privacy`, priority: '0.3' },
    ...HUBS.map(h => ({
      loc: `${SITE_URL}/hubs/${h.slug}`,
      lastmod: lastChange(posts.filter(p => p.hub_obj.key === h.key)),
      priority: '0.9',
    })),
    ...(essays.length ? [{
      loc: `${SITE_URL}/essays/`,
      lastmod: lastChange(essays),
      priority: '0.85',
    }] : []),
    ...essays.map(e => ({
      loc: `${SITE_URL}/essays/${e.slug}`,
      lastmod: isoDate(e.updated || e.date),
      priority: '0.85',
    })),
    ...classicUrls,
    ...posts.filter(p => !p.noindex).map(p => ({
      loc: `${SITE_URL}/${p.outPath.replace(/\.html$/, '')}`,
      lastmod: isoDate(p.updated || p.date),
      priority: '0.8',
    })),
  ];
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map(u => `  <url>
    <loc>${u.loc}</loc>${u.lastmod ? `\n    <lastmod>${u.lastmod}</lastmod>` : ''}
    <priority>${u.priority}</priority>
  </url>`).join('\n')}
</urlset>
`;
  fs.writeFileSync(path.join(DIST_DIR, 'sitemap.xml'), xml);
}

function buildRobots() {
  const txt = `User-agent: *
Allow: /

Sitemap: ${SITE_URL}/sitemap.xml
`;
  fs.writeFileSync(path.join(DIST_DIR, 'robots.txt'), txt);
}

function escapeXml(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function buildRSS(posts) {
  // Newest first, cap at latest 20 to keep feed lean
  const sorted = [...posts].filter(p => !p.noindex).sort((a, b) => new Date(b.date) - new Date(a.date)).slice(0, 20);
  const buildDate = new Date().toUTCString();
  const items = sorted.map(p => {
    const url = `${SITE_URL}/${p.outPath.replace(/\.html$/, '')}`;
    const pubDate = new Date(p.date).toUTCString();
    const titleBilingual = p.title_zh ? `${p.title} / ${p.title_zh}` : p.title;
    const series = getSeries(p.series);
    const categories = [series.label, ...(p.tags || [])]
      .map(t => `      <category>${escapeXml(t)}</category>`)
      .join('\n');
    // content:encoded gets full body HTML so Beehiiv can build complete email
    return `    <item>
      <title>${escapeXml(titleBilingual)}</title>
      <link>${url}</link>
      <guid isPermaLink="true">${url}</guid>
      <pubDate>${pubDate}</pubDate>
      <dc:creator>${escapeXml(p.author || series.author)}</dc:creator>
${categories}
      <description>${escapeXml(p.excerpt || '')}</description>
      <content:encoded><![CDATA[${p.bodyHtml || ''}]]></content:encoded>
    </item>`;
  }).join('\n');

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"
     xmlns:atom="http://www.w3.org/2005/Atom"
     xmlns:content="http://purl.org/rss/1.0/modules/content/"
     xmlns:dc="http://purl.org/dc/elements/1.1/">
  <channel>
    <title>Cathay Tales</title>
    <link>${SITE_URL}</link>
    <description>Classical Chinese tales — fox spirits, ghosts, gods, and forensic cases — retold in plain English with light commentary.</description>
    <language>en-us</language>
    <lastBuildDate>${buildDate}</lastBuildDate>
    <atom:link href="${SITE_URL}/feed.xml" rel="self" type="application/rss+xml" />
    <generator>cathaytales build.js</generator>
${items}
  </channel>
</rss>
`;
  fs.writeFileSync(path.join(DIST_DIR, 'feed.xml'), xml);
}

function main() {
  ensureDir(DIST_DIR);
  ensureDir(DIST_POSTS_DIR);
  ensureDir(DIST_HUBS_DIR);
  ensureDir(DIST_ESSAYS_DIR);
  ensureDir(DIST_CLASSICS_DIR);
  copyAssets();
  copyStatic();

  const postTemplate = fs.readFileSync(path.join(TEMPLATES_DIR, 'post.html'), 'utf8');
  const indexTemplate = fs.readFileSync(path.join(TEMPLATES_DIR, 'index.html'), 'utf8');
  const hubTemplate = fs.readFileSync(path.join(TEMPLATES_DIR, 'hub.html'), 'utf8');
  const essayTemplate = fs.readFileSync(path.join(TEMPLATES_DIR, 'essay.html'), 'utf8');
  const classicTemplate = fs.readFileSync(path.join(TEMPLATES_DIR, 'classic.html'), 'utf8');

  const postFiles = fs.readdirSync(POSTS_DIR).filter(f => f.endsWith('.md'));
  // Pass 1: build to collect metadata (no Related Tales yet)
  const posts = postFiles
    .map(f => buildPost(path.join(POSTS_DIR, f), postTemplate))
    .filter(Boolean);
  if (posts.length !== postFiles.length || new Set(posts.map(p => p.slug)).size !== posts.length) {
    throw Error('Build incomplete: duplicate slug or unreadable story.');
  }
  for (const f of postFiles) buildPost(path.join(POSTS_DIR, f), postTemplate, posts);

  // Essays (long-form editorial)
  const essays = fs.existsSync(ESSAYS_DIR)
    ? fs.readdirSync(ESSAYS_DIR).filter(f => f.endsWith('.md'))
        .map(f => buildEssay(path.join(ESSAYS_DIR, f), essayTemplate))
    : [];
  if (essays.length) buildEssaysIndex(essays);

  // Classics （古书 · 中文精读）
  const classicUrls = buildClassics(classicTemplate);

  buildIndex(posts, indexTemplate);
  buildHubs(posts, hubTemplate);
  buildSitemap(posts, essays, classicUrls);
  buildRobots();
  buildRSS(posts);

  console.log(`✓ Built ${posts.length} post(s) + ${HUBS.length} hub(s) + ${essays.length} essay(s) + ${classicUrls.length} classics page(s)`);
  console.log(`✓ Output: ${DIST_DIR}`);
}

main();
