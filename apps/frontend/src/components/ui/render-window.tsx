'use client';
import React, { useCallback, useMemo, useState } from 'react';
import { Button } from '@postmill-ai/react/form/button';

/**
 * Janela de renderização para listas grandes (auditoria 2026-12-28, M1):
 * o payload pode trazer centenas/milhares de itens, mas o DOM só recebe
 * uma página por vez; "Mostrar mais" amplia a janela sem nova requisição.
 */
export const RENDER_PAGE = 30;
export const OPTION_CAP = 50;

export function windowSlice<T>(items: readonly T[], count: number): T[] {
  return items.slice(0, Math.max(0, Math.min(count, items.length)));
}

export function nextWindowCount(count: number, total: number, pageSize = RENDER_PAGE): number {
  return Math.min(total, count + pageSize);
}

export type WindowLabels = {
  showing: (shown: number, total: number) => string;
  more: string;
  less: string;
};

export const ptWindowLabels: WindowLabels = {
  showing: (shown, total) => `Mostrando ${shown} de ${total}`,
  more: 'Mostrar mais',
  less: 'Mostrar menos',
};

export function useRenderWindow<T>(items: readonly T[], pageSize = RENDER_PAGE, resetKey?: unknown) {
  const [count, setCount] = useState(pageSize);
  const [seenKey, setSeenKey] = useState(resetKey);
  if (seenKey !== resetKey) {
    // Troca de filtro/aba: volta para a primeira página (padrão React de
    // ajustar estado durante o render, sem efeito extra).
    setSeenKey(resetKey);
    setCount(pageSize);
  }
  const total = items.length;
  const shown = Math.min(count, total);
  const visible = useMemo(() => windowSlice(items, count), [items, count]);
  const showMore = useCallback(() => setCount((c) => nextWindowCount(c, total, pageSize)), [total, pageSize]);
  const showLess = useCallback(() => setCount(pageSize), [pageSize]);
  return { visible, shown, total, hasMore: shown < total, expanded: shown > pageSize, showMore, showLess };
}

export function RenderWindowFooter({
  shown, total, hasMore, expanded, onMore, onLess, labels = ptWindowLabels,
}: {
  shown: number; total: number; hasMore: boolean; expanded: boolean;
  onMore: () => void; onLess: () => void; labels?: WindowLabels;
}) {
  if (!hasMore && !expanded) return null;
  return (
    <div className="flex flex-wrap items-center gap-[8px]">
      <span className="text-[13px] text-newTableText" role="status">{labels.showing(shown, total)}</span>
      {hasMore && <Button type="button" secondary onClick={onMore}>{labels.more}</Button>}
      {expanded && <Button type="button" secondary onClick={onLess}>{labels.less}</Button>}
    </div>
  );
}

/** Janela para listas dentro de `.map` (hooks não podem ficar no loop). */
export function Windowed<T>({
  items, pageSize = RENDER_PAGE, resetKey, labels, children,
}: {
  items: readonly T[]; pageSize?: number; resetKey?: unknown; labels?: WindowLabels;
  children: (visible: T[]) => React.ReactNode;
}) {
  const w = useRenderWindow(items, pageSize, resetKey);
  return (
    <>
      {children(w.visible)}
      <RenderWindowFooter shown={w.shown} total={w.total} hasMore={w.hasMore} expanded={w.expanded}
        onMore={w.showMore} onLess={w.showLess} labels={labels} />
    </>
  );
}

export type CappedOption = { value: string; label: string };

const normalize = (value: string) =>
  value.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

/**
 * Opções de um `<select>` grande com busca e teto (auditoria M3: modal de
 * produção chegava a ~60 mil `<option>`). A opção selecionada sempre entra,
 * mesmo fora da busca/teto, para o valor atual continuar visível.
 */
export function cappedOptions(
  options: readonly CappedOption[],
  query: string,
  cap = OPTION_CAP,
  selectedValue?: string | null,
): CappedOption[] {
  const q = normalize(query.trim());
  const filtered = q ? options.filter((o) => normalize(o.label).includes(q)) : options;
  const capped = filtered.slice(0, cap);
  if (selectedValue && !capped.some((o) => o.value === selectedValue)) {
    const selected = options.find((o) => o.value === selectedValue);
    if (selected) return [selected, ...capped];
  }
  return capped;
}
