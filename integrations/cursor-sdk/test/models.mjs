import assert from 'node:assert/strict'
import { test } from 'node:test'
import { configOptions, initialSelection, sdkModel, setOption } from '../models.mjs'

test('model options round-trip through SDK parameters, including an explicit Fast off', () => {
  const models = [
    {
      id: 'model-a',
      displayName: 'Model A',
      parameters: [
        { id: 'effort', values: [{ value: 'low' }, { value: 'high' }] },
        { id: 'fast', values: [{ value: 'false' }, { value: 'true' }] }
      ],
      variants: [{ isDefault: true, params: [{ id: 'fast', value: 'true' }] }]
    },
    { id: 'model-b', displayName: 'Model B' }
  ]
  const initial = initialSelection(models)
  const fast = configOptions(models, initial).find(({ id }) => id === 'fast')
  assert.equal(fast.currentValue, 'true')
  const effort = setOption(models, initial, 'effort', 'high')
  const settings = setOption(models, effort, 'fast', 'false')
  assert.deepEqual(sdkModel(models, settings), {
    id: 'model-a',
    params: [
      { id: 'effort', value: 'high' },
      { id: 'fast', value: 'false' }
    ]
  })
  assert.throws(() => setOption(models, settings, 'effort', 'unsupported'))
  assert.deepEqual(sdkModel(models, setOption(models, settings, 'model', 'model-b')), {
    id: 'model-b'
  })
})
