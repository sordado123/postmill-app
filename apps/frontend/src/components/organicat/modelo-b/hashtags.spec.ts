import { describe, expect, it } from 'vitest';
import {
  mergeHashtagsIntoContent,
  normalizeHashtags,
  splitCaptionHashtags,
} from './hashtags';

describe('modelo B hashtags', () => {
  it('splits the trailing hashtag block from the caption', () => {
    expect(
      splitCaptionHashtags(
        '<p>Chegou a nova linha! 💚</p><p>#orgânico #sustentavel</p>',
      ),
    ).toEqual({
      caption: 'Chegou a nova linha! 💚',
      hashtags: ['#orgânico', '#sustentavel'],
    });
  });

  it('keeps inline hashtags in the caption', () => {
    expect(splitCaptionHashtags('<p>Use #orgânico hoje</p>')).toEqual({
      caption: 'Use #orgânico hoje',
      hashtags: [],
    });
  });

  it('normalizes free-typed hashtags', () => {
    expect(
      normalizeHashtags('orgânico, #BemEstar #bemestar  eco-life'),
    ).toEqual(['#orgânico', '#BemEstar', '#ecolife']);
  });

  it('replaces the trailing block when merging', () => {
    expect(
      mergeHashtagsIntoContent('<p>Legenda</p><p>#antiga</p>', '#nova #outra'),
    ).toBe('<p>Legenda</p><p>#nova #outra</p>');
  });

  it('appends hashtags and removes them when cleared', () => {
    expect(mergeHashtagsIntoContent('<p>Legenda</p>', 'nova')).toBe(
      '<p>Legenda</p><p>#nova</p>',
    );
    expect(mergeHashtagsIntoContent('<p>Legenda</p><p>#nova</p>', '')).toBe(
      '<p>Legenda</p>',
    );
  });

  it('does not touch a non-hashtag trailing paragraph', () => {
    expect(
      mergeHashtagsIntoContent('<p>Legenda</p><p>Link na bio</p>', ''),
    ).toBe('<p>Legenda</p><p>Link na bio</p>');
  });
});
