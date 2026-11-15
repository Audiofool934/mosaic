import { expect, test } from 'claude-code/testing'

import { FJORD_PROBLEMS } from '../hooks/look'

const BACKDROP = {
  plugin: 'mosaic-stone',
  component: 'Backdrop',
  requestId: 'backdrop',
  props: {
    scene: 'fjord',
    plugin: 'mosaic-stone',
    glass: { blur: 16, tint: '#2E3440', opacity: 0.6 },
  },
} as const

test('the session start sets the Nord colours and the fjord backdrop in one call', async ($, on) => {
  const sets: unknown[] = []
  on('theme.set', (_, e) => {
    sets.push(e)
    return { value: { isDrawn: true, requestId: 'backdrop' } }
  })
  on('session.start', (_, e) => ({ cwd: e.cwd }))

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  expect(sets.length).toBe(1)
  const set = sets[0] as { colors?: object; backdrop?: { scene?: string } }
  expect(set.backdrop?.scene).toBe('fjord')
  expect(Object.keys(set.colors ?? {}).length > 0).toBe(true)
})

test('a window that was not attached at start gets the theme at the next prompt', async ($, on) => {
  let sets = 0
  on('theme.set', () =>
    sets++ === 0
      ? { value: { isDrawn: false, reason: 'no window is attached' } }
      : { value: { isDrawn: true, requestId: 'backdrop' } },
  )
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('prompt.submit', (_, e) => e)

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.prompt.submit({ text: 'one' } as never)
  await $.prompt.submit({ text: 'two' } as never)

  expect(sets).toBe(2)
})

test('the colours hold nothing that would stop the desktop painting them', () => {
  expect(FJORD_PROBLEMS.filter(line => line.startsWith("Desktop won't paint"))).toEqual([])
})

test('the desktop draws the fjord scene behind the chat', async $ => {
  const ui = await $.ui.mount({ ...BACKDROP, surface: 'desktop' } as never)
  const svg = await ui.find({ type: 'Svg' } as never)
  expect(svg).toBeDefined()
  await ui.unmount()
})

test('a backdrop of another plugin goes on to the engine', async ($, on) => {
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)
    return <Text>engine</Text>
  })

  const ui = await $.ui.mount({
    ...BACKDROP,
    props: { ...BACKDROP.props, scene: 'fjord', plugin: 'theme-examples' },
    surface: 'desktop',
  } as never)
  expect((await ui.find({ type: 'Text', text: /engine/ }))?.text).toBe('engine')
  await ui.unmount()
})
