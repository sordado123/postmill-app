'use client';

import { DetailedHTMLProps, FC, InputHTMLAttributes, useId } from 'react';
import clsx from 'clsx';
import { useFormContext } from 'react-hook-form';
import { TranslatedLabel } from '../translation/translated-label';

export const Textarea: FC<
  DetailedHTMLProps<
    InputHTMLAttributes<HTMLTextAreaElement>,
    HTMLTextAreaElement
  > & {
    error?: any;
    disableForm?: boolean;
    label: string;
    name: string;
    translationKey?: string;
    translationParams?: Record<string, string | number>;
  }
> = (props) => {
  const {
    label,
    className,
    disableForm,
    error,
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
    <div
      className={clsx(
        'flex flex-col gap-[6px]',
        props.disabled && 'opacity-50'
      )}
    >
      <label htmlFor={fieldId} className={`text-[14px]`}>
        <TranslatedLabel
          label={label}
          translationKey={translationKey}
          translationParams={translationParams}
        />
      </label>
      <textarea
        {...(disableForm ? {} : form.register(props.name))}
        className={clsx(
          'bg-input min-h-[150px] p-[16px] outline-hidden border-newTableBorder border rounded-[8px] text-inputText placeholder-inputText focus:border-btnPrimary focus:ring-2 ring-btnPrimary/20',
          className
        )}
        {...rest}
        id={fieldId}
        aria-invalid={err ? true : undefined}
        aria-describedby={err ? errorId : rest['aria-describedby']}
      />
      <div id={errorId} role={err ? 'alert' : undefined} className="text-red-400 text-[12px]">{err || <>&nbsp;</>}</div>
    </div>
  );
};
