import { describe, it, expect, beforeAll, beforeEach, afterEach } from 'vitest'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

// Regression: every edit to a fully read CRLF file was denied as "CHANGED on disk".
// Claude Code reports a Read result with LF line endings whatever the file uses, and
// the hook hashed the raw CRLF bytes, so the two could never match.

const ROOT = fileURLToPath(new URL('..', import.meta.url))
// The hook runs the compiled guard, so the test must not see a stale dist.
beforeAll(() => {
  execFileSync(process.execPath, [join(ROOT, 'node_modules', 'typescript', 'bin', 'tsc'), '-p', join(ROOT, 'tsconfig.json')])
}, 60_000)

let work: string
beforeEach(() => {
  work = mkdtempSync(join(tmpdir(), 'lcm-crlf-'))
})
afterEach(() => {
  rmSync(work, { recursive: true, force: true })
})

/** Read `seenAs` (what the transcript records), then ask the real hook about an Edit. */
function guardVerdict(onDisk: string, seenAs: string): string {
  const file = join(work, 'target.ts')
  const transcript = join(work, 'session.jsonl')
  writeFileSync(file, onDisk)
  const lines = seenAs.split('\n').length
  writeFileSync(
    transcript,
    JSON.stringify({
      timestamp: new Date().toISOString(),
      toolUseResult: { type: 'text', file: { filePath: file, content: seenAs, numLines: lines, startLine: 1, totalLines: lines } },
    }) + '\n',
  )
  return execFileSync(process.execPath, [join(ROOT, 'hooks', 'guard-edit.mjs')], {
    input: JSON.stringify({ tool_name: 'Edit', tool_input: { file_path: file }, session_id: 'crlf', transcript_path: transcript }),
    env: { ...process.env, LOSSLESS_CONTEXT_DIR: join(work, 'ctx'), LOSSLESS_GUARD: '', LOSSLESS_COORD: '' },
    encoding: 'utf8',
  })
}

describe('guard and line endings', () => {
  const LF = 'export const a = 1\nexport const b = 2\n'
  const CRLF = LF.replace(/\n/g, '\r\n')

  it('allows an edit to a CRLF file the model fully read', () => {
    expect(guardVerdict(CRLF, LF)).toBe('')
  })
  it('allows an edit to an LF file the model fully read', () => {
    expect(guardVerdict(LF, LF)).toBe('')
  })
  it('allows it when the recorded content kept its CRLFs', () => {
    expect(guardVerdict(CRLF, CRLF)).toBe('')
  })
  it('still denies when a CRLF file really changed', () => {
    expect(guardVerdict(CRLF.replace('b = 2', 'b = 3'), LF)).toContain('CHANGED on disk')
  })
})
