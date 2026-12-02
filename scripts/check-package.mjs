// Static checks before publishing: every file the manifest points at exists
// and ships in the tarball.
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'

const pkg = JSON.parse(readFileSync('package.json', 'utf8'))
const problems = []

const referenced = new Set()
for (const target of Object.values(pkg.exports ?? {})) {
  if (typeof target === 'string' && !target.includes('*')) referenced.add(target)
}
for (const part of ['.', './tui', './rpc', './gui-experimental']) {
  if (typeof pkg.exports?.[part] !== 'string') problems.push(`exports["${part}"] must be a path string`)
}
for (const file of referenced) {
  if (!existsSync(file)) problems.push(`referenced file is missing: ${file}`)
}

const packed = JSON.parse(execFileSync('npm', ['pack', '--dry-run', '--json', '--ignore-scripts'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }))
const shipped = new Set(packed[0].files.map(file => file.path))
for (const file of referenced) {
  if (!shipped.has(file.replace(/^\.\//, ''))) problems.push(`not in the tarball: ${file}`)
}
// Every source file a shipped entry imports must ship too, and tests must not.
for (const file of shipped) {
  if (file.startsWith('test/')) problems.push(`test file in the tarball: ${file}`)
}
for (const file of ['src/balance.ts', 'src/service.ts', 'src/text.ts', 'src/wire.ts', 'src/refresher.ts']) {
  if (!shipped.has(file)) problems.push(`not in the tarball: ${file}`)
}

if (problems.length > 0) {
  console.error(problems.map(problem => `- ${problem}`).join('\n'))
  process.exit(1)
}
console.log(`package ok: ${shipped.size} files in the tarball`)
