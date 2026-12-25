import { strict as assert } from 'node:assert'
import { readFileSync, readdirSync } from 'node:fs'
import test from 'node:test'
import { FanucPanel } from '../src/fanuc/panel'

const folder = new URL('../examples/icut4000/', import.meta.url)
const samples = readdirSync(folder)
  .sort()
  .map((name) => ({ name, text: readFileSync(new URL(name, folder), 'utf8').trim() }))

for (const [index, { name, text }] of samples.entries()) {
  // O1000 and above are subprograms of O0003.
  if (/O1\d{3}/.test(name)) continue
  test(name + ' runs from start to end and cuts the stock', () => {
    const s = new FanucPanel(samples)
    s.select(index)
    const { fault } = s.compile(text)
    assert.equal(fault, undefined, fault?.message)
    s.press('CYCLE START')
    for (let i = 0; i < 60000 && s.running; i++) s.tick(0.02)
    assert.equal(s.status, 'complete', s.alarm || s.holdReason)
    assert.equal(s.parts, 1)
    assert.ok(s.stock.removed > 1000, 'Removed ' + s.stock.removed)
    // Neither the vise nor the parallels are reached.
    assert.ok(s.stock.heights.every((z) => z >= -s.stock.blank.height))
    assert.deepEqual([s.modal.wcs, s.modal.h, s.modal.spindle, s.modal.coolant], [54, 0, 0, false])
  })
}
