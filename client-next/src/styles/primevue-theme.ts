import { definePreset } from '@primeuix/themes';
import Aura from '@primeuix/themes/aura';

const semanticScheme = {
          primary: {
            color: 'var(--color-primary)',
            contrastColor: 'var(--color-on-primary)',
            hoverColor: 'var(--color-primary-hover)',
            activeColor: 'var(--color-primary-hover)',
          },
          highlight: {
            background: 'var(--status-running-bg)',
            focusBackground: 'var(--status-running-bg)',
            color: 'var(--status-running-text)',
            focusColor: 'var(--status-running-text)',
          },
          text: { color: 'var(--color-text)', hoverColor: 'var(--color-text)', mutedColor: 'var(--color-text-secondary)', hoverMutedColor: 'var(--color-text)' },
          formField: {
            background: 'var(--color-surface)',
            borderColor: 'var(--color-control-border)',
            hoverBorderColor: 'var(--color-text)',
            focusBorderColor: 'var(--color-focus)',
            color: 'var(--color-text)',
            placeholderColor: 'var(--color-text-secondary)',
            invalidBorderColor: 'var(--status-danger-solid)',
          },
  content: { borderColor: 'var(--color-border)', background: 'var(--color-surface)', color: 'var(--color-text)' },
  overlay: {
    select: { background: 'var(--color-surface)', color: 'var(--color-text)' },
    popover: { background: 'var(--color-surface)', color: 'var(--color-text)' },
    modal: { background: 'var(--color-surface)', color: 'var(--color-text)' },
  },
};

const buttonScheme = {
            root: {
              secondary: {
                background: 'var(--color-surface)', hoverBackground: 'var(--color-canvas)', activeBackground: 'var(--color-canvas)',
                borderColor: 'var(--color-control-border)', hoverBorderColor: 'var(--color-text)', activeBorderColor: 'var(--color-text)',
                color: 'var(--color-text)', hoverColor: 'var(--color-text)', activeColor: 'var(--color-text)',
              },
              danger: {
                background: 'var(--status-danger-solid)', hoverBackground: 'var(--status-danger-text)', activeBackground: 'var(--status-danger-text)',
                borderColor: 'var(--status-danger-solid)', hoverBorderColor: 'var(--status-danger-text)', activeBorderColor: 'var(--status-danger-text)',
              },
            },
            text: { primary: { color: 'var(--color-link)' } },
          };

const toggleScheme = { root: { color: 'var(--color-text-secondary)', hoverColor: 'var(--color-text)', checkedColor: 'var(--color-text)' } };

/** PrimeVue takes its colours from tokens.css, so there is one source for the palette. */
export const theme = {
  preset: definePreset(Aura, {
    semantic: {
      focusRing: { width: '2px', style: 'solid', color: 'var(--color-focus)', offset: '2px' },
      formField: { paddingY: '0.5rem', borderRadius: 'var(--radius-md)' },
      colorScheme: { light: semanticScheme, dark: semanticScheme },
    },
    components: {
      button: {
        root: { label: { fontWeight: '600' }, paddingY: '0.5rem' },
        colorScheme: { light: buttonScheme, dark: buttonScheme },
      },
      togglebutton: { colorScheme: { light: toggleScheme, dark: toggleScheme } },
      datatable: {
        headerCell: { padding: '0.625rem 1rem', background: 'var(--color-surface)', color: 'var(--color-text-secondary)' },
        bodyCell: { padding: '0.625rem 1rem' },
      },
    },
  }),
  options: { darkModeSelector: '[data-theme="dark"]', cssLayer: { name: 'primevue', order: 'theme, base, primevue, components, utilities' } },
} as const;
