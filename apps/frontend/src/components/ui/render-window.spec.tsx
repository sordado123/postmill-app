import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import {
  cappedOptions, nextWindowCount, RENDER_PAGE, windowSlice, Windowed,
} from './render-window';

describe('render window (auditoria 2026-12-28 M1/M3)', () => {
  it('slices only one page out of a 500-item list', () => {
    const items = Array.from({ length: 500 }, (_, i) => i);
    expect(windowSlice(items, RENDER_PAGE)).toHaveLength(30);
    expect(nextWindowCount(30, 500)).toBe(60);
    expect(nextWindowCount(490, 500)).toBe(500);
    expect(windowSlice(items, 9999)).toHaveLength(500);
  });

  it('renders 30 rows, expands on "Mostrar mais" and collapses again', () => {
    const items = Array.from({ length: 500 }, (_, i) => 'item-' + i);
    render(
      <Windowed items={items}>
        {(visible) => <ul>{visible.map((item) => <li key={item}>{item}</li>)}</ul>}
      </Windowed>
    );
    expect(screen.getAllByRole('listitem')).toHaveLength(30);
    expect(screen.getByText('Mostrando 30 de 500')).toBeTruthy();
    fireEvent.click(screen.getByText('Mostrar mais'));
    expect(screen.getAllByRole('listitem')).toHaveLength(60);
    fireEvent.click(screen.getByText('Mostrar menos'));
    expect(screen.getAllByRole('listitem')).toHaveLength(30);
  });

  it('shows no footer when everything already fits', () => {
    render(
      <Windowed items={['a', 'b']}>
        {(visible) => <ul>{visible.map((item) => <li key={item}>{item}</li>)}</ul>}
      </Windowed>
    );
    expect(screen.queryByText(/Mostrando/)).toBeNull();
  });

  it('caps select options at 50 and filters by search (accent-insensitive)', () => {
    const options = Array.from({ length: 1000 }, (_, i) => ({
      value: 'v' + i, label: i === 999 ? 'Narração final' : 'arquivo-' + i,
    }));
    expect(cappedOptions(options, '')).toHaveLength(50);
    expect(cappedOptions(options, 'narracao')).toEqual([{ value: 'v999', label: 'Narração final' }]);
  });

  it('always keeps the selected option, even outside cap/search', () => {
    const options = Array.from({ length: 1000 }, (_, i) => ({ value: 'v' + i, label: 'arquivo-' + i }));
    const capped = cappedOptions(options, 'arquivo-1', 50, 'v999');
    expect(capped[0]).toEqual({ value: 'v999', label: 'arquivo-999' });
    expect(capped.length).toBeLessThanOrEqual(51);
    // 30 scenes x 2 selects: worst case stays bounded (~3k, not ~60k).
    expect(cappedOptions(options, '', 50, 'v999').length * 60).toBeLessThanOrEqual(3060);
  });
});
