'use client';

import {
  DetailedHTMLProps,
  FC,
  forwardRef,
  SelectHTMLAttributes,
  useId,
} from 'react';
import { clsx } from 'clsx';
import { RegisterOptions, useFormContext } from 'react-hook-form';
import { TranslatedLabel } from '../translation/translated-label';

export const Select: FC<
  DetailedHTMLProps<
    SelectHTMLAttributes<HTMLSelectElement>,
    HTMLSelectElement
  > & {
    error?: any;
    extraForm?: RegisterOptions<any>;
    disableForm?: boolean;
    label: string;
    name: string;
    hideErrors?: boolean;
    translationKey?: string;
    translationParams?: Record<string, string | number>;
  }
> = forwardRef(function Select(props, ref) {
  const {
    label,
    className,
    hideErrors,
    disableForm,
    error,
    extraForm,
    translationKey,
    translationParams,
    ...rest
  } = props;
  const form = useFormContext();
  const err =
    error ||
    (form && form.formState.errors[props?.name!]
      ? (form?.formState?.errors?.[props?.name!]?.message as string)
      : undefined);
  const autoId = useId();
  const fieldId = rest.id || autoId;
  const errorId = fieldId + '-error';
  return (
    <div className={clsx('flex flex-col', label ? 'gap-[6px]' : '')}>
      <label htmlFor={fieldId} className={`text-[14px]`}>
        <TranslatedLabel
          label={label}
          translationKey={translationKey}
          translationParams={translationParams}
        />
      </label>
      <select
        ref={ref}
        {...(disableForm ? {} : form.register(props.name, extraForm))}
        className={clsx(
          'h-[42px] bg-newBgColorInner px-[16px] outline-hidden border-newTableBorder border rounded-[8px] text-[14px] focus:border-btnPrimary focus:ring-2 ring-btnPrimary/20',
          className
        )}
        {...rest}
        id={fieldId}
        aria-invalid={err ? true : undefined}
        aria-describedby={err ? errorId : rest['aria-describedby']}
      />
      {!hideErrors && (
        <div id={errorId} role={err ? 'alert' : undefined} className="text-red-400 text-[12px]">{err || <>&nbsp;</>}</div>
      )}
    </div>
  );
});
