import React from 'react';
import { Field, Select } from '@flowstack-ui/atom';
import { ChevronDownIcon } from './Icons';

export function SettingsSelect({ id, label, value, onChange, items, description }) {
  return (
    <Field.Root id={id} className="field-block">
      <Field.Label className="field-label">{label}</Field.Label>
      <Select.Root value={value} onValueChange={onChange} items={items}>
        <Select.Trigger className="select-trigger">
          <Select.Value placeholder="Choose…" />
          <Select.Icon className="select-icon">
            <ChevronDownIcon size={14} />
          </Select.Icon>
        </Select.Trigger>
        <Select.Portal>
          <Select.Content className="select-content">
            <Select.Viewport className="select-viewport">
              {items.map((item) => (
                <Select.Item key={item.value} value={item.value} className="select-item">
                  <Select.ItemText>{item.label}</Select.ItemText>
                  <Select.ItemIndicator className="select-indicator">✓</Select.ItemIndicator>
                </Select.Item>
              ))}
            </Select.Viewport>
          </Select.Content>
        </Select.Portal>
      </Select.Root>
      {description && <Field.Description className="field-desc">{description}</Field.Description>}
    </Field.Root>
  );
}
