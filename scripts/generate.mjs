#!/usr/bin/env node
// 100% pure-Markdown GitHub Profile README generator. Node.js 20+ ESM, zero npm deps.
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const README_PATH = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'README.md');
const SITE = 'https://tldr-24.krabs.wang', ISSUES_URL = `${SITE}/api/v1/issues.json`;
const REPO_URL = 'https://github.com/KrabsWong/tldr-hackernews-24';
const RESEARCH_SITE = 'https://vibe-research.pages.dev';
const RESEARCH_REPO_URL = 'https://github.com/KrabsWong/vibe-research';
const RESEARCH_RSS = `${RESEARCH_SITE}/rss.xml`;
const RESEARCH_COUNT = 3;
const MAX_UNITS = 96, TOP_COUNT = 5;
const QUOTE =
  '艰苦奋斗、勤劳勇敢、自强不息自古以来就是我们民族精神的重要内容。  \n' +
  '> 几千年来，正是依靠这种艰苦奋斗精神，中华民族才历经沧桑而不衰，巍然屹立于世界民族之林。';

const fetchText = async (url, { headers = {} } = {}) => {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(10000),
    headers: { 'user-agent': 'KrabsWong-profile-readme/2.0', ...headers },
  });
  if (!response.ok) throw new Error(`GET ${url} -> HTTP ${response.status}`);
  return response.text();
};

const ENTITIES = { nbsp: ' ', lt: '<', gt: '>', quot: '"', '#39': "'", apos: "'" };
const clean = (value) => String(value ?? '')
  .replace(/\\([.\-_*()#])/g, '$1').replace(/<[^>]*>/g, ' ')
  .replace(/&(#x[0-9a-f]+|#\d+|nbsp|lt|gt|quot|apos);/gi, (match, entity) => {
    const key = entity.toLowerCase();
    if (ENTITIES[key] !== undefined) return ENTITIES[key];
    const cp = key[1] === 'x' ? parseInt(key.slice(2), 16) : Number(key.slice(1));
    return cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : match;
  })
  .replace(/&amp;/gi, '&').replace(/\s+/g, ' ').trim();

const isHttp = (value) => typeof value === 'string' && /^https?:\/\/\S+$/i.test(value.trim());
const mdText = (value) => String(value ?? '').replace(/([\\`*_\[\]<>])/g, '\\$1');
const mdUrl = (value) => String(value ?? '').trim().replace(/\s/g, '%20')
  .replace(/[()<>]/g, (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`);

const extractDescription = (section) => {
  const cut = (/\*\*评论要点\*\*|\*\[HackerNews\]/.exec(section) || {}).index;
  const end = cut ?? section.length;
  const before = section.slice(0, end);
  const marker = /\*\*描述\*\*\s*[:：]?/.exec(before);
  const div = /<div\b[^>]*\bclass\s*=\s*["'][^"']*description-heading[^"']*["'][^>]*>[\s\S]*?<\/div>/i.exec(before);
  const start = Math.max(marker ? marker.index + marker[0].length : -1, div ? div.index + div[0].length : -1);
  return start >= 0 && start < end ? clean(section.slice(start, end)) : '';
};

const extractCommentPoints = (section) => {
  const match = /\*\*评论要点\*\*\s*[:：]?([\s\S]*?)(?=\*\[HackerNews\]|\s*---\s*$|$)/.exec(section);
  return match ? clean(match[1]) : '';
};

function parseSection(section) {
  const lines = section.split('\n');
  const titleZh = clean(lines[0] || '').replace(/^\d+\s*[.、．)]\s*/, '');
  const first = lines.slice(1).map((line) => line.trim()).find(Boolean) || '';
  const englishTitle = /^(\*\*|\[|\*\[|<|#|[-*_]{3,}$)/.test(first) ? '' : clean(first);
  if (!titleZh && !englishTitle) return null;

  const link = /\*\*链接\*\*\s*[:：]?\s*(?:\[[^\]]*\]\(\s*([^)\s]+)\s*\)|(https?:\/\/\S+))/.exec(section);
  const hn = /\*\[HackerNews\]\(\s*([^)\s]+)\s*\)\*/.exec(section);
  const articleUrl = link ? link[1] || link[2] : '';
  const story = {
    titleZh: titleZh || englishTitle, englishTitle,
    articleUrl: isHttp(articleUrl) ? articleUrl : '', hnUrl: isHttp(hn?.[1]) ? hn[1] : '',
    description: extractDescription(section), commentPoints: extractCommentPoints(section),
  };
  return { ...story, summary: pickSummary(story) };
}

const isWide = (cp) => cp >= 0x1100 && (
  cp <= 0x115f || cp === 0x2329 || cp === 0x232a ||
  (cp >= 0x2e80 && cp <= 0xa4cf && cp !== 0x303f) || (cp >= 0xac00 && cp <= 0xd7a3) ||
  (cp >= 0xf900 && cp <= 0xfaff) || (cp >= 0xfe30 && cp <= 0xfe6f) ||
  (cp >= 0xff00 && cp <= 0xff60) || (cp >= 0xffe0 && cp <= 0xffe6) ||
  (cp >= 0x1f300 && cp <= 0x1faff) || (cp >= 0x20000 && cp <= 0x3fffd));
const charWidth = (cp) => (isWide(cp) ? 2 : 1);
const visualWidth = (text) =>
  Array.from(String(text ?? '')).reduce((sum, ch) => sum + charWidth(ch.codePointAt(0)), 0);

function truncate(text, maxUnits = MAX_UNITS) {
  const source = String(text ?? '').replace(/\s+/g, ' ').trim();
  if (visualWidth(source) <= maxUnits) return source;
  const chars = Array.from(source);
  let width = 0, end = 0;
  for (const ch of chars) {
    const w = charWidth(ch.codePointAt(0));
    if (width + w > maxUnits - 1) break;
    width += w; end += 1;
  }
  const isWord = (ch) => /[A-Za-z0-9]/.test(ch);
  if (end > 0 && end < chars.length && isWord(chars[end - 1]) && isWord(chars[end])) {
    while (end > 0 && isWord(chars[end - 1])) end -= 1;
  }
  const clipped = chars.slice(0, end).join('').replace(/[\s,.;:!?，。；：、]+$/u, '');
  return `${clipped || chars.slice(0, Math.max(1, end)).join('')}…`;
}

const pickSummary = ({ description, commentPoints, englishTitle }) =>
  truncate(
    description && !description.startsWith('无法获取文章内容') ? description
    : commentPoints && !commentPoints.startsWith('暂无评论') ? commentPoints : englishTitle || '',
  );

async function loadIssue() {
  const index = JSON.parse(await fetchText(ISSUES_URL));
  const issue = Array.isArray(index?.issues) ? index.issues[0] : null;
  if (!issue || typeof issue !== 'object') throw new Error('issues[0] is missing');
  const contentURL = typeof issue.contentURL === 'string' ? new URL(issue.contentURL, SITE).href : '';
  if (!isHttp(contentURL)) throw new Error('issues[0].contentURL is missing');

  const storyCount = Number(issue.storyCount) || 0;
  const markdown = await fetchText(contentURL);
  const sections = `\n${markdown.replace(/\r\n?/g, '\n')}`.split(/\r?\n## /).slice(1);
  let stories = sections.map(parseSection).filter(Boolean);
  if (storyCount > 0) stories = stories.slice(0, storyCount);
  if (stories.length === 0) throw new Error('No stories parsed from contentURL');
  const date = typeof issue.date === 'string' && issue.date ? issue.date : new Date().toISOString().slice(0, 10);
  return { date, url: typeof issue.url === 'string' ? issue.url : '', contentURL, storyCount,
    headlines: Array.isArray(issue.headlines) ? issue.headlines : [], stories };
}

const xmlText = (value) => {
  const raw = String(value ?? '').trim();
  const cdata = /^<!\[CDATA\[([\s\S]*?)\]\]>$/.exec(raw);
  const unwrapped = cdata ? cdata[1] : raw;
  return clean(clean(unwrapped).replace(/<[^>]*>/g, ' '));
};

async function loadResearchFromRss() {
  const xml = await fetchText(RESEARCH_RSS);
  const items = [...xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)]
    .map((match) => {
      const block = match[1].replace(/<content:encoded>[\s\S]*?<\/content:encoded>/gi, '');
      const pick = (tag) => {
        const found = new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i').exec(block);
        return found ? xmlText(found[1]) : '';
      };
      const url = pick('link');
      const timestamp = Date.parse(pick('pubDate'));
      return {
        title: pick('title'), description: pick('description'), url,
        date: Number.isFinite(timestamp) ? new Date(timestamp).toISOString().slice(0, 10) : '',
        timestamp: Number.isFinite(timestamp) ? timestamp : 0,
      };
    })
    .filter((item) => /\/research\//.test(item.url) && isHttp(item.url) && item.title)
    .sort((a, b) => b.timestamp - a.timestamp)
    .slice(0, RESEARCH_COUNT)
    .map(({ timestamp, ...item }) => item);
  if (items.length === 0) throw new Error('no research items parsed from RSS');
  return items;
}

async function loadResearch() {
  return loadResearchFromRss();
}

function researchLine(item, number) {
  const label = mdText(item.title || 'Untitled');
  const title = isHttp(item.url) ? `[${label}](${mdUrl(item.url)})` : label;
  const date = item.date ? ` · ${item.date}` : '';
  const head = `${number}. **${title}**${date}`;
  const summary = truncate(item.description);
  if (!summary) return head;
  return `${head}  \n${' '.repeat(String(number).length + 2)}${mdText(summary)}`;
}

function storyLine(story, number, withSummary) {
  const label = mdText(story.titleZh || story.englishTitle || 'Untitled');
  const title = isHttp(story.articleUrl) ? `[${label}](${mdUrl(story.articleUrl)})` : label;
  const hn = isHttp(story.hnUrl) ? ` · [HN](${mdUrl(story.hnUrl)})` : '';
  const head = `${number}. ${withSummary ? `**${title}**` : title}${hn}`;
  if (!withSummary || !story.summary) return head;
  return `${head}  \n${' '.repeat(String(number).length + 2)}${mdText(story.summary)}`;
}

function buildReadme(issue, research) {
  const top = issue.stories.slice(0, TOP_COUNT);
  const rest = issue.stories.slice(TOP_COUNT);
  const details = rest.length > 0 ? [
    '', '<details>', `<summary>查看更多今日条目（共 ${issue.stories.length} 篇）</summary>`, '',
    rest.map((story, i) => storyLine(story, i + TOP_COUNT + 1, false)).join('\n'), '', '</details>',
  ] : [];
  const latestResearchDate = research.map((item) => item.date).filter(Boolean).sort().at(-1) || '';
  const researchSection = research.length > 0 ? [
    '', '### Latest on Vibe Research', '',
    `${latestResearchDate ? `**${latestResearchDate}** · ` : ''}[vibe-research.pages.dev](${RESEARCH_SITE}) · [KrabsWong/vibe-research](${RESEARCH_REPO_URL})`, '',
    research.map((item, i) => researchLine(item, i + 1)).join('\n\n'),
  ] : [];
  return [`> ${QUOTE}`, '', '### Today on Hacker News', '',
    `**${issue.date}** · [tldr-24.krabs.wang](${SITE}) · [KrabsWong/tldr-hackernews-24](${REPO_URL})`, '',
    top.map((story, i) => storyLine(story, i + 1, true)).join('\n\n'), ...details, ...researchSection,
  ].join('\n').replace(/\n{3,}/g, '\n\n').trimEnd() + '\n';
}

try {
  const [issue, research] = await Promise.all([loadIssue(), loadResearch()]);
  await writeFile(README_PATH, buildReadme(issue, research), 'utf8');
  console.log(`Generated README.md: ${issue.date} · ${issue.stories.length} stories · ${research.length} research items`);
} catch (error) {
  console.error('[generate]', error.message);
  process.exitCode = 1;
}
