import { describe, it, expect, beforeAll } from 'vitest'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const json = (file: string) => JSON.parse(readFileSync(join(ROOT, file), 'utf8'))
const VERSION: string = json('package.json').version

beforeAll(() => {
  execFileSync(process.execPath, [join(ROOT, 'node_modules', 'typescript', 'bin', 'tsc'), '-p', join(ROOT, 'tsconfig.json')])
}, 60_000)

describe('one version everywhere', () => {
  it('the running server reports the package.json version', () => {
    const context = mkdtempSync(join(tmpdir(), 'lcm-version-'))
    try {
      const initialize = {
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '0' } },
      }
      // The server exits when stdin closes, after answering.
      const out = execFileSync(process.execPath, [join(ROOT, 'dist', 'index.js')], {
        input: JSON.stringify(initialize) + '\n',
        env: { ...process.env, LOSSLESS_CONTEXT_DIR: context },
        encoding: 'utf8',
        timeout: 20_000,
      })
      expect(JSON.parse(out.split('\n')[0]).result.serverInfo.version).toBe(VERSION)
    } finally {
      rmSync(context, { recursive: true, force: true })
    }
  })

  it('server.json (the MCP registry entry) matches', () => {
    const server = json('server.json')
    expect(server.version).toBe(VERSION)
    expect(server.packages.map((p: { version: string }) => p.version)).toEqual([VERSION])
  })

  it('the changelog leads with it', () => {
    const first = readFileSync(join(ROOT, 'CHANGELOG.md'), 'utf8').split(/^## /m)[1]
    expect(first.startsWith(`${VERSION} - `)).toBe(true)
  })
})
