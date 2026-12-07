import { RequestError } from '@agentclientprotocol/sdk/unstable'

export const modes = [
  { id: 'agent', name: 'Agent' },
  { id: 'plan', name: 'Plan' }
]

function select(id, name, category, currentValue, options) {
  return { type: 'select', id, name, category, currentValue, options }
}

function defaultParams(model) {
  return Object.fromEntries(
    (model.variants?.find((variant) => variant.isDefault)?.params ?? []).map(({ id, value }) => [
      id,
      value
    ])
  )
}

function modelParams(model, overrides = {}) {
  return (model.parameters ?? [])
    .map((parameter) => {
      const defaults = defaultParams(model)
      const value = overrides[parameter.id] ?? defaults[parameter.id] ?? parameter.values[0]?.value
      return { id: parameter.id, value, parameter }
    })
    .filter(({ parameter, value }) => parameter.values.some((option) => option.value === value))
}

function category(id) {
  if (['effort', 'reasoning_effort', 'thinking'].includes(id)) {
    return 'thought_level'
  }
  return id
}

function paramOptions(model, overrides) {
  return modelParams(model, overrides).map(({ id, value, parameter }) =>
    select(
      id,
      parameter.displayName ?? parameter.id,
      category(id),
      value,
      parameter.values.map((entry) => ({
        value: entry.value,
        name: entry.displayName ?? entry.value
      }))
    )
  )
}

export function initialSelection(models, configuredModel) {
  const model =
    models.find(({ id }) => id === configuredModel) ??
    (!configuredModel ? (models.find(({ id }) => id === 'default') ?? models[0]) : undefined)
  if (!model) {
    throw RequestError.invalidParams(undefined, 'The configured Cursor SDK model is unavailable')
  }
  return { model: model.id, parameters: {}, mode: 'agent' }
}

export function modelCatalog(models) {
  return {
    models: models.map((model) => ({
      value: model.id,
      name: model.displayName,
      configOptions: paramOptions(model)
    }))
  }
}

export function configOptions(models, selection) {
  const model = models.find(({ id }) => id === selection.model)
  if (!model) {
    return []
  }
  return [
    select(
      'model',
      'Model',
      'model',
      model.id,
      models.map(({ id, displayName }) => ({ value: id, name: displayName }))
    ),
    select(
      'mode',
      'Mode',
      'mode',
      selection.mode,
      modes.map(({ id, name }) => ({ value: id, name }))
    ),
    ...paramOptions(model, selection.parameters)
  ]
}

export function setOption(models, selection, id, value) {
  const config = configOptions(models, selection).find((option) => option.id === id)
  if (!config?.options.some((option) => option.value === value)) {
    throw RequestError.invalidParams(undefined, 'Invalid Cursor SDK model option')
  }
  if (id === 'model') {
    return value === selection.model ? selection : { ...selection, model: value, parameters: {} }
  }
  if (id === 'mode') {
    return { ...selection, mode: value }
  }
  return { ...selection, parameters: { ...selection.parameters, [id]: value } }
}

/** Tokens in the selected `context` parameter (including the model's default); undefined when the model has none. */
export function contextWindow(models, selection) {
  const model = models.find(({ id }) => id === selection.model)
  const value = model && modelParams(model, selection.parameters).find(({ id }) => id === 'context')
  const match = /^(\d+(?:\.\d+)?)([km])?$/i.exec(value?.value ?? '')
  const unit = { k: 1e3, m: 1e6 }[match?.[2]?.toLowerCase()] ?? 1
  return match ? Math.round(Number(match[1]) * unit) : undefined
}

export function sdkModel(models, selection) {
  const model = models.find(({ id }) => id === selection.model)
  if (!model) {
    throw RequestError.invalidParams(undefined, 'The saved Cursor SDK model is unavailable')
  }
  const params = (model.parameters ?? []).flatMap(({ id, values }) => {
    const value = selection.parameters[id]
    return values.some((choice) => choice.value === value) ? [{ id, value }] : []
  })
  return { id: model.id, ...(params.length ? { params } : {}) }
}
