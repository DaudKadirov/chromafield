import React from 'react';

export interface SwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  ariaLabel: string;
}

export const Switch: React.FC<SwitchProps> = ({
  checked,
  onChange,
  ariaLabel,
}) => {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      onClick={(e) => {
        e.stopPropagation();
        onChange(!checked);
      }}
      style={{
        position: 'relative',
        display: 'inline-flex',
        alignItems: 'center',
        width: 32,
        height: 18,
        padding: 0,
        borderRadius: 9999,
        flexShrink: 0,
        backgroundColor: checked ? '#f3f2ee' : 'rgba(255, 255, 255, 0.14)',
        boxShadow: checked
          ? 'inset 0 0 0 1px rgba(0, 0, 0, 0.12)'
          : 'inset 0 0 0 1px rgba(255, 255, 255, 0.08)',
        transition: 'background-color 140ms var(--ease-out-soft)',
      }}
    >
      <span
        aria-hidden="true"
        style={{
          display: 'block',
          width: 14,
          height: 14,
          borderRadius: 9999,
          backgroundColor: checked ? '#0b0b0c' : 'rgba(243, 242, 238, 0.72)',
          transform: checked ? 'translateX(16px)' : 'translateX(2px)',
          boxShadow: '0 1px 2px rgba(0, 0, 0, 0.4)',
          transition:
            'transform 140ms var(--ease-out-soft), background-color 140ms var(--ease-out-soft)',
        }}
      />
    </button>
  );
};
