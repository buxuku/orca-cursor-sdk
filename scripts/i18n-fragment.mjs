#!/usr/bin/env node
// Keeps our locale strings out of the patch: en.json is large and edited upstream daily, so line-based hunks there conflict often.
import { readFileSync, writeFileSync } from 'node:fs'

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'))
const writeJson = (path, value) => writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`)

function extract(base, next) {
  const out = {}
  for (const [key, value] of Object.entries(next)) {
    if (!(key in base)) {
      out[key] = value
    } else if (isObject(value) && isObject(base[key])) {
      const nested = extract(base[key], value)
      if (Object.keys(nested).length > 0) {
        out[key] = nested
      }
    } else if (JSON.stringify(value) !== JSON.stringify(base[key])) {
      out[key] = value
    }
  }
  return out
}

function merge(target, fragment) {
  for (const [key, value] of Object.entries(fragment)) {
    if (isObject(value) && isObject(target[key])) {
      merge(target[key], value)
    } else {
      target[key] = value
    }
  }
}

const [mode, first, second, third] = process.argv.slice(2)
if (mode === 'extract' && first && second && third) {
  writeJson(third, extract(readJson(first), readJson(second)))
} else if (mode === 'merge' && first && second) {
  const target = readJson(first)
  merge(target, readJson(second))
  writeJson(first, target)
} else {
  console.error(
    'usage: i18n-fragment.mjs extract <base-en.json> <modified-en.json> <fragment.json>\n' +
      '       i18n-fragment.mjs merge <en.json> <fragment.json>'
  )
  process.exit(2)
}
