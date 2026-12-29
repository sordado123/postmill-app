'use client';

import { FC, useState } from 'react';
import clsx from 'clsx';

// Material 800-level hues: each one keeps white initials above 4.5:1, so the
// placeholder stays readable at small sizes in light and dark mode.
const AVATAR_COLORS = [
  '#C62828',
  '#AD1457',
  '#6A1B9A',
  '#4527A0',
  '#283593',
  '#1565C0',
  '#00695C',
  '#2E7D32',
  '#BF360C',
  '#4E342E',
  '#37474F',
  '#00838F',
];

const firstLetter = (word: string) => (Array.from(word)[0] || '').toUpperCase();

/**
 * Gravatar URLs are generated server-side for every local signup with
 * `d=404` (auth.service handleProviderPicture), so an email without a
 * Gravatar 404s — and with external resources blocked it fails outright.
 * The browser logs that failed load as a console error on every route
 * rendering the shell avatar, and `onError` cannot suppress it. Treat a
 * Gravatar URL as "no picture" and render the initials placeholder
 * instead; a picture chosen on the Profile page (a local upload) still
 * wins because it replaces the Gravatar URL before it reaches here.
 */
export const isGravatarUrl = (src: string) => {
  try {
    return /(^|\.)gravatar\.com$/i.test(new URL(src).hostname);
  } catch {
    return false;
  }
};

/** First and last initial of a name, or of an email's local part ("rick.smith@" → "RS"). */
export const avatarInitials = (name?: string | null, email?: string | null) => {
  const source = name?.trim() || email?.split('@')[0] || '';
  const words = source.split(/[\s._-]+/).filter(Boolean);
  if (!words.length) return '?';
  if (words.length === 1) return firstLetter(words[0]);
  return firstLetter(words[0]) + firstLetter(words[words.length - 1]);
};

/** The same person always gets the same background colour. */
export const avatarColor = (seed: string) => {
  let hash = 0;
  for (const char of seed.toLowerCase()) {
    hash = (hash * 31 + char.codePointAt(0)!) | 0;
  }
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
};

export const UserAvatar: FC<{
  src?: string | null;
  name?: string | null;
  email?: string | null;
  size?: number;
  className?: string;
  /** Accessible name; omit when the avatar sits inside an already-labelled control. */
  alt?: string;
}> = ({ src, name, email, size = 28, className, alt }) => {
  // A stored picture URL can still be dead (deleted upload, provider CDN):
  // fall back to the initials instead of a broken image.
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const style = { width: size, height: size };
  const imageSrc = src && !isGravatarUrl(src) ? src : null;

  if (imageSrc && failedSrc !== imageSrc) {
    return (
      // eslint-disable-next-line @next/next/no-img-element, jsx-a11y/no-noninteractive-element-interactions -- arbitrary avatar URLs; onError is a load event, not a user interaction
      <img
        src={imageSrc}
        alt={alt || ''}
        onError={() => setFailedSrc(imageSrc)}
        className={clsx('rounded-full object-cover shrink-0', className)}
        style={style}
      />
    );
  }

  return (
    <span
      {...(alt ? { role: 'img', 'aria-label': alt } : { 'aria-hidden': true })}
      className={clsx(
        'rounded-full shrink-0 inline-flex items-center justify-center font-[600] text-white select-none',
        className
      )}
      style={{
        ...style,
        backgroundColor: avatarColor(email || name || ''),
        fontSize: Math.round(size * 0.4),
      }}
    >
      {avatarInitials(name, email)}
    </span>
  );
};
