import { expect, test } from 'claude-code/testing'

// The Backdrop props as both engine shapes carry them: `scene` on newer engines, `id` on older ones.
const BACKDROP = {
  plugin: 'mosaic-stone',
  component: 'Backdrop',
  requestId: 'backdrop',
  props: {
    scene: 'mosaic-stone',
    plugin: 'mosaic-stone',
    glass: { blur: 14, tint: '#12303f', opacity: 0.55 },
  },
} as const

test('the session start sets the stone backdrop', async ($, on) => {
  const sets: unknown[] = []
  on('theme.set', (_, e) => {
    sets.push(e)
    return { value: { isDrawn: true, requestId: 'backdrop' } }
  })
  on('session.start', (_, e) => ({ cwd: e.cwd }))

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  expect(sets.length).toBe(1)
  expect(JSON.stringify(sets[0])).toContain('"mosaic-stone"')
})

test('the desktop draws the stone scene behind the chat', async $ => {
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
    props: { ...BACKDROP.props, scene: 'lagoon', plugin: 'theme-examples' },
    surface: 'desktop',
  } as never)
  expect((await ui.find({ type: 'Text', text: /engine/ }))?.text).toBe('engine')
  await ui.unmount()
})
