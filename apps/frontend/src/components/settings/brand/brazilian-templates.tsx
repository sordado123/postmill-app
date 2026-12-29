'use client';
import React, { useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { FormProvider, useForm } from 'react-hook-form';
import { BRAZILIAN_TEMPLATES, brazilianTemplateDoc, type TemplateCopy } from '@postmill-ai/helpers/organicat/brazilian-templates';
import { Input } from '@postmill-ai/react/form/input';
import { Textarea } from '@postmill-ai/react/form/textarea';
import { Button } from '@postmill-ai/react/form/button';
import { useT } from '@postmill-ai/react/translation/get.transation.service.client';
import { useFetch } from '@postmill-ai/helpers/utils/custom.fetch';
import { usePermissions } from '@postmill-ai/frontend/components/layout/use-permissions';
import { useBrands, type Brand } from './use-brands';

export function BrazilianTemplates() {
  const t = useT();
  const { id } = useParams<{ id: string }>();
  const { data: brands, error, isLoading, mutate } = useBrands();
  const [selected, setSelected] = useState<string>('restaurante');
  const [drafts, setDrafts] = useState<Record<string, TemplateCopy>>({});
  const brand = brands?.find(b => b.id === id);
  if (isLoading) return <p role="status">{t('loading', 'Loading…')}</p>;
  if (error || !brand) return <div role="alert"><p>{t('brand_business_load_error', 'Could not load brand information.')}</p><Button onClick={() => mutate()}>{t('try_again', 'Try again')}</Button></div>;
  const template = BRAZILIAN_TEMPLATES.find(item => item.id === selected)!;
  return <div className="grid gap-[24px] max-w-[1100px]">
    <header><h2 className="text-[24px]">{t('brand_brazilian_templates', 'Brazilian templates')}</h2><p className="text-newTableText">{t('brand_templates_brazil_intro', 'Choose a niche, adapt the copy and open editable artwork in the Designer. No AI call is needed.')}</p></header>
    <div role="group" aria-label={t('brand_template_niches', 'Template niches')} className="grid grid-cols-3 mobile:grid-cols-2 gap-[12px]">
      {BRAZILIAN_TEMPLATES.map(item => <Button key={item.id} secondary={item.id !== selected} aria-pressed={selected === item.id} onClick={() => setSelected(item.id)}>{item.name}</Button>)}
    </div>
    <TemplateEditor key={brand.id + ':' + selected} brand={brand} initial={{ ...template, ...drafts[brand.id + ":" + selected] }} onDraft={copy => setDrafts(previous => ({ ...previous, [brand.id + ":" + selected]: copy }))} />
  </div>;
}

function TemplateEditor({ brand, initial, onDraft }: { brand: Brand; initial: TemplateCopy & { name: string }; onDraft: (copy: TemplateCopy) => void }) {
  const t = useT();
  const fetch = useFetch();
  const router = useRouter();
  const permissions = usePermissions();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const form = useForm<TemplateCopy>({ defaultValues: { title: initial.title, body: initial.body, cta: initial.cta, caption: initial.caption } });
  const values = form.watch();
  const canCreate = brand.enabled && permissions.isResolved && permissions.hasPermission('media', 'create');
  const open = form.handleSubmit(async copy => {
    setBusy(true); setNotice('');
    try {
      const res = await fetch('/media/designs', { method: 'POST', body: JSON.stringify({
        name: initial.name + ' · ' + brand.name, isUserNamed: true,
        doc: brazilianTemplateDoc(brand.id, brand.name, copy, brand.palette, brand.fontFamilies?.[0]),
      }) });
      if (!res.ok) throw new Error('save');
      const design = await res.json();
      router.push('/media/designer?designId=' + encodeURIComponent(design.id));
    } catch { setNotice(t('brand_template_create_error', 'Could not create the artwork. Your copy is still available here.')); }
    finally { setBusy(false); }
  });
  const downloadCopy = () => {
    const copy = form.getValues();
    const blob = new Blob([brand.name + '\n\n' + copy.title + '\n\n' + copy.body + '\n\n' + copy.cta + '\n\n' + copy.caption], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a'); anchor.href = url; anchor.download = 'organicat-' + brand.id + '-texto.txt'; anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return <FormProvider {...form}><form onSubmit={open} onChange={() => onDraft(form.getValues())} className="grid grid-cols-2 mobile:grid-cols-1 gap-[24px]">
    <div className="grid gap-[12px]">
      <Input name="title" label={t('title', 'Title')} maxLength={72} required />
      <Textarea name="body" label={t('brand_template_body', 'Artwork text')} maxLength={150} />
      <Input name="cta" label={t('brand_business_cta', 'Preferred call to action')} maxLength={64} required />
      <Textarea name="caption" label={t('brand_template_caption', 'Editable post caption')} maxLength={2000} />
      <p className="text-[13px] text-newTableText">{t('brand_template_copy_hint', 'Download the caption before opening the Designer. Artwork is saved separately; review all claims before publishing.')}</p>
      {notice && <p role="alert" className="text-dangerText">{notice}</p>}
      <div className="flex flex-wrap gap-[12px]"><Button secondary onClick={downloadCopy}>{t('brand_template_download_copy', 'Download text')}</Button><Button type="submit" disabled={!canCreate} loading={busy}>{t('brand_template_open', 'Create editable artwork')}</Button></div>
      {!canCreate && <p>{t('brand_template_permission', 'An active brand and media creation permission are required to save artwork.')}</p>}
    </div>
    <aside className="bg-newBgColorInner border border-newTableBorder rounded-[12px] p-[24px] self-start">
      <h3 className="text-[16px]">{t('preview', 'Preview')}</h3>
      <div className="aspect-square flex flex-col justify-between bg-studioBg text-textColor rounded-[8px] p-[24px] mt-[16px] overflow-hidden">
        <p className="text-[14px]">{brand.name}</p><h4 className="text-[30px] leading-tight font-bold break-words">{values.title}</h4><p className="text-[18px] break-words">{values.body}</p><p className="text-[18px] break-words">{values.cta}</p>
      </div>
      <p className="mt-[12px] text-[12px] text-newTableText">{t('brand_template_preview_hint', 'Composition preview. Adjust typography, colors and layout in the Designer before export.')}</p>
    </aside>
  </form></FormProvider>;
}
