// @vitest-environment node
import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

// Home-screen widgets are RemoteViews, which only inflate these classes. Anything else (a plain
// <View> spacer, for example) builds fine but shows "Can't load widget" on the phone.
// https://developer.android.com/reference/android/widget/RemoteViews
const ALLOWED = new Set([
  'AdapterViewFlipper', 'AnalogClock', 'Button', 'Chronometer', 'FrameLayout', 'GridLayout', 'GridView',
  'ImageButton', 'ImageView', 'LinearLayout', 'ListView', 'ProgressBar', 'RelativeLayout', 'StackView',
  'TextClock', 'TextView', 'ViewFlipper', 'ViewStub', 'include',
])

const dir = join(process.cwd(), 'android/app/src/main/res/layout')
const layouts = readdirSync(dir).filter((f) => f.startsWith('widget_'))

describe('Android widget layouts', () => {
  it('finds the widget layouts', () => {
    expect(layouts.length).toBeGreaterThanOrEqual(8)
  })

  it.each(layouts)('%s only uses views a widget can show', (file) => {
    const xml = readFileSync(join(dir, file), 'utf-8')
    // Comments are matched first, so a tag mentioned inside one is skipped.
    const tags = [...xml.matchAll(/<!--[\s\S]*?-->|<([A-Za-z][\w.]*)/g)].flatMap((m) => m[1] ?? [])
    expect(tags.filter((t) => !ALLOWED.has(t))).toEqual([])
  })
})
