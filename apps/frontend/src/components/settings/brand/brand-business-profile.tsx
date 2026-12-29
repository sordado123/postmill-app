'use client';

import React, { useCallback, useState } from 'react';
import useSWR from 'swr';
import { FormProvider, useFieldArray, useForm } from 'react-hook-form';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import timezone from 'dayjs/plugin/timezone';
import { useParams } from 'next/navigation';
import { Input } from '@postmill-ai/react/form/input';
import { Textarea } from '@postmill-ai/react/form/textarea';
import { Checkbox } from '@postmill-ai/react/form/checkbox';
import { Button } from '@postmill-ai/react/form/button';
import { useToaster } from '@postmill-ai/react/toaster/toaster';
import { useFetch } from '@postmill-ai/helpers/utils/custom.fetch';
import { useT } from '@postmill-ai/react/translation/get.transation.service.client';
import { usePermissions } from '@postmill-ai/frontend/components/layout/use-permissions';
import { useBrands } from './use-brands';
import { DEFAULT_TIMEZONE } from '@postmill-ai/helpers/branding';
import type { BrandBusinessProfile as BrandBusinessProfileData } from '@postmill-ai/nestjs-libraries/brands/business-profile';

dayjs.extend(utc);
dayjs.extend(timezone);
type Profile = BrandBusinessProfileData & { revision: number };
type FormValues = Omit<Profile, 'products'> & {
  products: Array<Omit<Profile['products'][number], 'priceCents'> & { price: string }>;
};

export function BrandBusinessProfile() {
  const { id } = useParams<{ id: string }>();
  const fetch = useFetch();
  const t = useT();
  const permissions = usePermissions();
  const { data: brands } = useBrands();
  const [reload, setReload] = useState(0);
  const brand = brands?.find(b => b.id === id);
  const zone = brand?.timezone || DEFAULT_TIMEZONE;
  const canRead = permissions.isResolved && permissions.hasPermission('brands', 'read');
  const load = useCallback(async (url: string): Promise<Profile> => {
    const res = await fetch(url);
    if (!res.ok) throw new Error('profile');
    return res.json();
  }, [fetch]);
  const { data, error, mutate, isLoading } = useSWR<Profile>(id && canRead ? '/brands/' + id + '/business-profile' : null, load, { revalidateOnFocus: false });
  if (!permissions.isResolved || isLoading || (canRead && !brands)) return <p role="status">{t('loading', 'Loading…')}</p>;
  if (!canRead) return <p role="alert">{t('brand_business_no_permission', 'You do not have permission to view brand information.')}</p>;
  if (error || !data) return <div role="alert"><p>{t('brand_business_load_error', 'Could not load brand information.')}</p><Button onClick={() => mutate()}>{t('try_again', 'Try again')}</Button></div>;
  return <BusinessForm key={id + ':' + reload} initial={data} zone={zone} brandId={id}
    canEdit={permissions.isResolved && permissions.hasPermission('brands', 'update')} onReload={async () => { if (await mutate()) setReload(value => value + 1); }} onSaved={next => mutate(next, false)} />;
}

function BusinessForm({ initial, zone, brandId, canEdit, onSaved, onReload }: {
  initial: Profile; zone: string; brandId: string; canEdit: boolean; onSaved: (value: Profile) => unknown; onReload: () => unknown;
}) {
  const t = useT();
  const fetch = useFetch();
  const toaster = useToaster();
  const [notice, setNotice] = useState('');
  const [rejected, setConflict] = useState(false);
  const form = useForm<FormValues>({ defaultValues: { ...initial,
    products: initial.products.map(p => ({ ...p, price: p.priceCents === undefined ? '' : (p.priceCents / 100).toFixed(2).replace('.', ','),
      validUntil: p.validUntil ? dayjs(p.validUntil).tz(zone).format('YYYY-MM-DDTHH:mm') : '' })),
  } });
  const products = useFieldArray({ control: form.control, name: 'products' });
  // Background revalidation must never remount/discard in-progress edits
  // (audit M8): warn instead; only an explicit reload replaces the form.
  const conflict = rejected || form.formState.defaultValues?.revision !== initial.revision;
  const references = useFieldArray({ control: form.control, name: 'references' });
  const save = async (values: FormValues) => {
    setNotice('');
    try {
      const payload = { ...values, products: values.products.map(p => {
        const price = p.price.trim().replace(',', '.');
        if (price && !/^\d{1,7}(\.\d{1,2})?$/.test(price)) throw new Error('price');
        return { name: p.name.trim(), description: p.description, active: p.active, confirmed: p.confirmed, ...(price ? { priceCents: Math.round(Number(price) * 100) } : {}),
          url: p.url?.trim() || undefined,
          validUntil: p.validUntil ? dayjs.tz(p.validUntil, zone).utc().toISOString() : undefined };
      }) };
      const res = await fetch('/brands/' + brandId + '/business-profile', { method: 'PUT', body: JSON.stringify(payload) });
      if (!res.ok) {
        setConflict(res.status === 409);
        setNotice(res.status === 409 ? t('brand_business_conflict', 'This brand changed in another session. Reload before saving.')
          : t('brand_business_save_error', 'Could not save. Check the fields and your permissions.'));
        return;
      }
      const updated = await res.json();
      toaster.show(t('brand_business_saved', 'Brand information saved.'), 'success');
      setConflict(false);
      form.reset({ ...updated,
        products: updated.products.map((p: Profile['products'][number]) => ({ ...p, price: p.priceCents === undefined ? '' : (p.priceCents / 100).toFixed(2).replace('.', ','),
          validUntil: p.validUntil ? dayjs(p.validUntil).tz(zone).format('YYYY-MM-DDTHH:mm') : '' })) });
      await onSaved(updated);
    } catch {
      setNotice(t('brand_business_save_error', 'Could not save. Check the fields and your permissions.'));
    }
  };
  return <FormProvider {...form}><form onSubmit={(event) => form.handleSubmit(save)(event)} className="flex flex-col gap-[20px] max-w-[980px]">
    <header><h2 className="text-[24px]">{t('brand_business_title', 'Products and brand brief')}</h2>
      <p className="text-newTableText">{t('brand_business_intro', 'Save confirmed facts, audience and limits. References are not imported automatically.')}</p>
      <p className="text-[13px] text-newTableText">{t('brand_business_revision', 'Revision {{revision}} · Timezone {{zone}}', { revision: initial.revision, zone })}</p>
    </header>
    {notice && <p role="alert" className="text-dangerText">{notice}</p>}
    {conflict && !notice && <p role="alert">{t('brand_business_conflict', 'This brand changed in another session. Reload before saving.')}</p>}
    {conflict && <Button type="button" secondary onClick={() => onReload()}>{t("brand_business_reload", "Reload and discard local changes")}</Button>}
    <fieldset disabled={!canEdit || form.formState.isSubmitting} className="flex flex-col gap-[20px]">
      <section className="bg-newBgColorInner border border-newTableBorder rounded-[12px] p-[20px] grid gap-[16px]">
        <Textarea name="audience" label={t('brand_business_audience', 'Audience and needs')} maxLength={4000} />
        <Textarea name="positioning" label={t('brand_business_positioning', 'Positioning and confirmed differences')} maxLength={4000} />
        <Textarea name="callToAction" label={t('brand_business_cta', 'Preferred call to action')} maxLength={2000} />
        <Textarea name="restrictions" label={t('brand_business_restrictions', 'Prohibited topics, claims and editorial limits')} maxLength={6000} />
      </section>
      <section className="grid gap-[16px]"><h3 className="text-[20px]">{t('brand_business_products', 'Products and services')}</h3>
        <p className="text-newTableText">{t('brand_business_confirm_hint', 'Only active, confirmed and unexpired offers are used in AI copy. Empty price means unknown, never free.')}</p>
        {products.fields.map((p, i) => <article key={p.id} className="bg-newBgColorInner border border-newTableBorder rounded-[12px] p-[20px] grid gap-[12px]">
          <Input name={`products.${i}.name`} label={t('name', 'Name')} maxLength={120} required />
          <Textarea name={`products.${i}.description`} label={t('brand_business_description', 'Description and verified benefits')} maxLength={2000} />
          <div className="grid grid-cols-2 mobile:grid-cols-1 gap-[16px]">
            <Input name={`products.${i}.price`} label={t('brand_business_price', 'Price in BRL (optional)')} inputMode="decimal" placeholder="49,90" />
            <Input name={`products.${i}.validUntil`} label={t('brand_business_validity', 'Offer valid until · {{zone}}', { zone })} type="datetime-local" />
          </div>
          <Input name={`products.${i}.url`} label={t('brand_business_url', 'Official HTTPS link (optional)')} type="url" maxLength={2048} />
          <Checkbox name={`products.${i}.active`} label={t('brand_business_active', 'Active offer')} />
          <Checkbox name={`products.${i}.confirmed`} label={t('brand_business_confirmed', 'I verified these facts and their validity')} />
          <Button danger onClick={() => products.remove(i)}>{t('remove', 'Remove')}</Button>
        </article>)}
        <Button secondary disabled={products.fields.length >= 40} onClick={() => products.append({ name: '', description: '', price: '', url: '', validUntil: '', active: true, confirmed: false })}>{t('brand_business_add_product', 'Add product or service')}</Button>
      </section>
      <section className="grid gap-[16px]"><h3 className="text-[20px]">{t('brand_business_references', 'Authorized references')}</h3>
        {references.fields.map((r, i) => <article key={r.id} className="bg-newBgColorInner border border-newTableBorder rounded-[12px] p-[20px] grid gap-[12px]">
          <Input name={`references.${i}.title`} label={t('title', 'Title')} maxLength={160} required />
          <Input name={`references.${i}.url`} label={t('url', 'URL')} type="url" required maxLength={2048} />
          <Textarea name={`references.${i}.notes`} label={t('brand_business_reference_notes', 'Context, rights and what to learn from this reference')} maxLength={2000} />
          <Button danger onClick={() => references.remove(i)}>{t('remove', 'Remove')}</Button>
        </article>)}
        <Button secondary disabled={references.fields.length >= 30} onClick={() => references.append({ title: '', url: '', notes: '' })}>{t('brand_business_add_reference', 'Add reference')}</Button>
      </section>
      <Button type="submit" disabled={conflict} loading={form.formState.isSubmitting}>{t('save', 'Save')}</Button>
    </fieldset>
    {!canEdit && <p>{t('brand_business_read_only', 'You can view this brief. Editing requires brand permissions.')}</p>}
  </form></FormProvider>;
}
