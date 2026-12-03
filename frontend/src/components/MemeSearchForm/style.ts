import stylex from '@stylexjs/stylex'

import { color } from '@/styles/variables.stylex'

const mobile = '@media (pointer: coarse)'

export const s = stylex.create({
  container: {
    color: color.white,
    display: 'flex',
    flexDirection: 'column',
    gap: '4px',
    paddingBottom: '40px',
    width: {
      default: '70vw',
      [mobile]: '100%',
    },
  },
  inputRow: {
    display: 'flex',
    gap: '4px',
    justifyContent: 'center',
  },
  englishOnly: {
    alignItems: 'center',
    alignSelf: 'flex-start',
    cursor: 'pointer',
    display: 'flex',
    gap: '6px',
  },
})
