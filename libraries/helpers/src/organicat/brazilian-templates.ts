/** Original, editable starter content. No stock assets or paid generation. */
export const BRAZILIAN_TEMPLATES = [
  { id: 'restaurante', name: 'Restaurante', title: 'Seu próximo sabor favorito', body: 'Conheça o cardápio e escolha o que combina com seu dia.', cta: 'Consulte o cardápio', caption: 'Uma pausa com sabor começa por uma boa escolha. Confira nosso cardápio e consulte as opções de hoje pelo canal oficial.' },
  { id: 'clinica', name: 'Clínica e estética', title: 'Cuidado começa com informação', body: 'Tire suas dúvidas e conheça as opções de atendimento.', cta: 'Converse com a equipe', caption: 'Cada pessoa tem necessidades próprias. Converse com nossa equipe para entender os atendimentos disponíveis. Não prometemos resultados individuais.' },
  { id: 'imobiliaria', name: 'Imobiliária', title: 'Encontre seu próximo endereço', body: 'Conte sua região, suas prioridades e o que procura.', cta: 'Consulte os imóveis', caption: 'O imóvel ideal depende da sua rotina. Conte para nossa equipe o que você procura. Valores, disponibilidade e condições precisam ser confirmados em cada anúncio.' },
  { id: 'ecommerce', name: 'E-commerce', title: 'Escolhas para a sua rotina', body: 'Compare detalhes e encontre o produto certo para você.', cta: 'Explore o catálogo', caption: 'Uma boa compra começa pelos detalhes. Consulte o catálogo, confira medidas, materiais, entrega e condições antes de escolher.' },
  { id: 'infoproduto', name: 'Infoproduto', title: 'Aprenda com um próximo passo', body: 'Conheça o conteúdo e veja se ele faz sentido para seu momento.', cta: 'Veja o programa', caption: 'Antes de começar, confira o programa, os requisitos e a dedicação esperada. O aprendizado depende do seu contexto e da prática, sem garantia de renda ou resultado.' },
  { id: 'servico-local', name: 'Serviço local', title: 'Uma solução perto de você', body: 'Explique o que precisa e consulte atendimento na sua região.', cta: 'Solicite um orçamento', caption: 'Conte o que precisa e em qual região. Nossa equipe confirma escopo, disponibilidade e orçamento antes de qualquer contratação.' },
] as const;
export type BrazilianTemplate = typeof BRAZILIAN_TEMPLATES[number];
export interface TemplateCopy { title: string; body: string; cta: string; caption: string }
export function brazilianTemplateDoc(brandId: string, brandName: string, copy: TemplateCopy, palette: string[] = [], font = 'Arial') {
  const accent = palette.find(v => /^#[0-9a-f]{6}$/i.test(v)) || '#2B5CD3';
  // Bound free text/font from the brand kit (audit D-14): the canvas boxes
  // are fixed, so unbounded values only overflow or break rendering.
  const bounded = (value: string, max: number) => String(value ?? '').slice(0, max);
  brandName = bounded(brandName, 120);
  copy = { title: bounded(copy.title, 160), body: bounded(copy.body, 500), cta: bounded(copy.cta, 80), caption: bounded(copy.caption, 2200) };
  font = /^[\p{L}\p{N}][\p{L}\p{N} _-]{0,79}$/u.test(font) ? font : 'Arial';
  const base = { rotation: 0, opacity: 1, locked: false, hidden: false };
  const text = (id: string, value: string, y: number, height: number, fontSize: number) => ({
    ...base, id, type: 'text', x: 96, y, width: 888, height, text: value, fontSize,
    fontFamily: font, fill: '#FFFFFF', align: 'left', autoFit: true,
  });
  return { version: 1, mode: 'image', brandProfileId: brandId, outputs: [{
    id: 'feed', formatId: 'custom', name: 'Feed · 1080 × 1080', width: 1080, height: 1080, background: '#111827',
    children: [
      { ...base, id: 'accent', type: 'shape', shape: 'rect', x: 96, y: 194, width: 120, height: 12, fill: accent },
      text('brand', brandName, 94, 64, 36),
      text('title', copy.title, 264, 250, 76),
      text('body', copy.body, 562, 200, 38),
      text('cta', copy.cta, 846, 124, 42),
    ],
  }] };
}
