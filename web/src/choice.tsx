import { For, createUniqueId } from 'solid-js';

export type ChoiceOption<T> = { value: T; label: string; disabled?: boolean };

export function Choice<T extends string | number>(props: {
  label: string;
  value: T;
  options: readonly ChoiceOption<T>[];
  onChange: (value: T) => void;
  variant?: 'segmented' | 'mode';
}) {
  const name = createUniqueId();
  return <fieldset class="choice" classList={{ 'choice-mode': props.variant === 'mode' }}>
    <legend>{props.label}</legend>
    <div class="choice-options">
      <For each={props.options}>{option =>
        <label class="choice-option">
          <input type="radio" name={name} value={option.value} checked={props.value === option.value}
            disabled={option.disabled} onChange={() => props.onChange(option.value)} />
          <span>{option.label}</span>
        </label>
      }</For>
    </div>
  </fieldset>;
}
