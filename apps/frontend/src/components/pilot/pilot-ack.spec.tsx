import fs from 'node:fs';
import path from 'node:path';
import React, { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { Checkbox } from '@postmill-ai/react/form/checkbox';
import { applyPilotAck } from './pilot.types';
import { pilotCopy } from './pilot-copy';

vi.mock(
  '@postmill-ai/react/translation/get.transation.service.client',
  () => ({
    useT: () => (_key: string, fallback: string) => fallback,
  })
);

function AckHarness() {
  const [acks, setAcks] = useState<Record<string, boolean>>({});
  return (
    <>
      <Checkbox
        disableForm
        name="ack-op-1"
        label="Reviewed"
        checked={!!acks['op-1']}
        onChange={(e) =>
          setAcks((current) => applyPilotAck(current, 'op-1', e))
        }
      />
      <button type="button" disabled={!acks['op-1']}>
        Activate
      </button>
    </>
  );
}

describe('pilot activation acknowledgement (audit H1)', () => {
  it('reads the Checkbox synthetic event value, not a checked field', () => {
    expect(applyPilotAck({}, 'op-1', { target: { value: true } })).toEqual({
      'op-1': true,
    });
    expect(
      applyPilotAck({ 'op-1': true, other: true }, 'op-1', {
        target: { value: false },
      })
    ).toEqual({ 'op-1': false, other: true });
  });

  it('checking the real Checkbox enables the Activate button', () => {
    render(<AckHarness />);
    const activate = screen.getByRole('button', { name: 'Activate' });
    const checkbox = screen.getByRole('checkbox');
    expect((activate as HTMLButtonElement).disabled).toBe(true);
    expect(checkbox.getAttribute('aria-checked')).toBe('false');

    fireEvent.click(checkbox);
    expect(checkbox.getAttribute('aria-checked')).toBe('true');
    expect((activate as HTMLButtonElement).disabled).toBe(false);

    fireEvent.click(checkbox);
    expect(checkbox.getAttribute('aria-checked')).toBe('false');
    expect((activate as HTMLButtonElement).disabled).toBe(true);
  });
});

describe('pilot translation catalogs (audit H2)', () => {
  const localeRoot = path.resolve(
    __dirname,
    '../../../../../libraries/react-shared-libraries/src/translation/locales'
  );

  it('registers every pl_* key in pt (pt-BR) and en (fallback)', () => {
    const pt = JSON.parse(
      fs.readFileSync(path.join(localeRoot, 'pt', 'translation.json'), 'utf8')
    ) as Record<string, string>;
    const en = JSON.parse(
      fs.readFileSync(path.join(localeRoot, 'en', 'translation.json'), 'utf8')
    ) as Record<string, string>;

    for (const [key, [english, portuguese]] of Object.entries(pilotCopy)) {
      expect(pt[key], `pt:${key}`).toBe(portuguese);
      expect(en[key], `en:${key}`).toBe(english);
    }
    expect(pt.cm_title).toBe('Comunidade, vendas e agência');
    expect(en.cm_title).toBe('Community, sales and agency');
    expect(pt.cm_intro).toBeTruthy();
    expect(en.cm_intro).toBeTruthy();
  });
});
