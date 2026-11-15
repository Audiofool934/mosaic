// The fjord look: the app's own colours in the Nord palette, dark only, with Nord code colouring.
// Polar Night for the surfaces, Snow Storm for the words, Frost for the accent, and the Aurora
// colours for meaning. The upper surfaces stay close to the page, so status colours keep their
// contrast and Desktop paints the whole theme (`makeColors` lists what falls short).

import type { ThemeBackdropGlass, ThemeColors } from 'claude-code'

import { makeColors } from './make-colors.js'

const fjord = makeColors({
  label: 'Fjord',
  only: 'dark',
  codeTheme: { dark: 'nord' },
  roles: { accent: '#88C0D0', danger: '#BF616A', success: '#A3BE8C', warning: '#EBCB8B', pro: '#B48EAD' },
  dark: {
    gray: {
      anchors: {
        'surface-0': '#2E3440',
        'surface-1': '#313744',
        'surface-2': '#343a47',
        'surface-3': '#363c4a',
        'text-primary': '#ECEFF4',
        'text-secondary': '#D8DEE9',
        'text-muted': '#a7b1c2',
      },
    },
    git: { added: '#A3BE8C', removed: '#BF616A', modified: '#EBCB8B', merged: '#B48EAD' },
  },
})

export const FJORD_COLORS: ThemeColors = fjord.theme
export const FJORD_PROBLEMS: readonly string[] = fjord.problems
export const FJORD_GLASS: ThemeBackdropGlass = { blur: 16, tint: '#2E3440', opacity: 0.6 }
