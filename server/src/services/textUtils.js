import * as cheerio from 'cheerio';

export function htmlToText(html) {
  if (!html) return '';
  const $ = cheerio.load(String(html));
  $('script,style,noscript,svg,iframe,template').remove();
  $('br').replaceWith('\n');
  $('li').each((_, el) => { $(el).prepend('\n• '); $(el).append('\n'); });
  $('p,div,section,article,h1,h2,h3,h4,h5,h6,tr,ul,ol,header,footer').each((_, el) => { $(el).prepend('\n'); $(el).append('\n'); });
  return cleanText($.root().text());
}

export function cleanText(t) {
  return String(t || '')
    .replace(/\r/g, '')
    .replace(/ /g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export const uniq = (a) => [...new Set((a || []).map((x) => String(x).trim()).filter(Boolean))];

export function similarity(a, b) {
  const tok = (s) => new Set(String(s || '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter((w) => w.length > 2));
  const A = tok(a), B = tok(b);
  if (!A.size || !B.size) return 0;
  let inter = 0;
  for (const w of A) if (B.has(w)) inter++;
  return inter / Math.min(A.size, B.size);
}
