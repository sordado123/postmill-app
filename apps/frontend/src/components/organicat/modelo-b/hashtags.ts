// Modelo B "Criar post": the reference board shows Legenda and Hashtags as
// separate fields, but the composer store keeps a single HTML caption (the
// TipTap editor is uncontrolled after mount, so external text writes would
// not show up in it and the next keystroke would overwrite them). The
// hashtags field therefore edits the trailing hashtag block of the caption:
// it is derived from the stored content, kept locally while typing, and
// merged back into the store on blur / before submit (see manage.modal).

const HASHTAG_TOKEN = /^#[\p{L}\p{N}_]+$/u;

const decodeEntities = (text: string): string =>
  text
    .replace(/&nbsp;/gi, ' ')
    .replace(/&quot;/gi, '"')
    .replace(/&#0?39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&amp;/gi, '&');

export const captionHtmlToText = (html: string): string =>
  decodeEntities(
    (html || '')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(p|div|li|h[1-6])>/gi, '\n')
      .replace(/<[^>]*>/g, ''),
  )
    .split('\n')
    .map((line) => line.trim())
    .filter((line, index, lines) => line || (index > 0 && lines[index - 1]))
    .join('\n')
    .trim();

const isHashtagLine = (line: string): boolean => {
  const tokens = line.split(/\s+/).filter(Boolean);
  return (
    tokens.length > 0 && tokens.every((token) => HASHTAG_TOKEN.test(token))
  );
};

/** Split a caption into its text and the trailing hashtag block, if any. */
export const splitCaptionHashtags = (
  html: string,
): { caption: string; hashtags: string[] } => {
  const lines = captionHtmlToText(html).split('\n');
  const hashtags: string[] = [];
  while (lines.length && isHashtagLine(lines[lines.length - 1].trim())) {
    hashtags.unshift(...lines.pop()!.trim().split(/\s+/));
  }
  return { caption: lines.join('\n').trim(), hashtags };
};

/** Normalize free-typed hashtags: `#tag` tokens, deduped, order preserved. */
export const normalizeHashtags = (input: string): string[] => {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of (input || '').split(/[\s,;]+/)) {
    const word = raw.replace(/^#+/, '').replace(/[^\p{L}\p{N}_]/gu, '');
    if (!word) continue;
    const tag = `#${word}`;
    const key = tag.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(tag);
  }
  return result;
};

/**
 * Return the caption HTML with its trailing hashtag block replaced by the
 * given hashtags (appended as its own paragraph, like the editor's
 * insert-hashtags action). Non-hashtag trailing content is untouched.
 */
export const mergeHashtagsIntoContent = (
  html: string,
  hashtagsInput: string,
): string => {
  const hashtags = normalizeHashtags(hashtagsInput);
  let content = html || '';
  // Drop trailing hashtag-only paragraphs (possibly several, possibly empty
  // paragraphs in between) before re-appending the edited block.
  for (;;) {
    const match = content.match(/<p[^>]*>((?:(?!<\/p>)[\s\S])*)<\/p>\s*$/i);
    if (!match) break;
    const text = captionHtmlToText(match[0]);
    if (text && !isHashtagLine(text)) break;
    content = content.slice(0, match.index).trimEnd();
    if (text) continue;
    // An empty trailing paragraph: only keep peeling if what precedes it is
    // a hashtag block, otherwise leave the caption exactly as authored.
    const previous = content.match(/<p[^>]*>((?:(?!<\/p>)[\s\S])*)<\/p>\s*$/i);
    if (!previous || !isHashtagLine(captionHtmlToText(previous[0]))) {
      content = html || '';
      break;
    }
  }
  if (!hashtags.length) return content;
  const block = `<p>${hashtags.join(' ')}</p>`;
  return content ? `${content}${block}` : block;
};
