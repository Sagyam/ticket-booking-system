// Turns Vitest's JSON report into a Markdown table for the GitHub job summary,
// one row per test, so each race and idempotency guarantee is visible at a glance.
// Usage: node test-summary.mjs <vitest-results.json> <title>
import { readFileSync } from 'node:fs'

const [file, title = 'Tests'] = process.argv.slice(2)

let report
try {
  report = JSON.parse(readFileSync(file, 'utf8'))
} catch {
  console.log(`## ❌ ${title}\n\nNo test report was produced; see the job log.\n`)
  process.exit(0)
}

const icon = { passed: '✅', failed: '❌', skipped: '⏭️', pending: '⏭️', todo: '📝' }
const tests = report.testResults.flatMap((suite) => suite.assertionResults)
const passed = tests.filter((t) => t.status === 'passed').length
const ok = report.success && passed === tests.length

const rows = tests.map((t) => {
  const name = [...t.ancestorTitles, t.title].join(' › ').replaceAll('|', '\\|')
  const seconds = ((t.duration ?? 0) / 1000).toFixed(2)
  return `| ${icon[t.status] ?? '❔'} | ${name} | ${seconds} s |`
})

console.log(
  [
    `## ${ok ? '✅' : '❌'} ${title}: ${passed}/${tests.length} passed`,
    '',
    '| | Test | Time |',
    '|---|---|---:|',
    ...rows,
    '',
  ].join('\n'),
)
