import type { Reporter, TestCase, TestResult, FullConfig, Suite } from '@playwright/test/reporter';
import { mkdirSync, writeFileSync } from 'node:fs';
// Persist each completed test even if the host prevents child-process cleanup.
export default class LiveReporter implements Reporter {
  private results: unknown[] = [];
  private total = 0;
  private failed = false;
  onBegin(_config: FullConfig, suite: Suite) {
    this.total = suite.allTests().length;
  }
  onTestEnd(test: TestCase, result: TestResult) {
    this.failed ||= !['passed', 'skipped'].includes(result.status);
    this.results.push({
      title: test.title,
      status: result.status,
      durationMs: result.duration,
      errors: result.errors.map((e) => e.message),
    });
    mkdirSync('outputs', { recursive: true });
    writeFileSync(
      process.env.M0_REPORT_PATH ?? 'outputs/test-results.json',
      JSON.stringify(
        {
          recordedAt: new Date().toISOString(),
          source: 'Playwright onTestEnd',
          results: this.results,
        },
        null,
        2,
      ),
    );
    // Opt-in workaround for this host's teardown hang, never used before all test results arrive.
    if (process.env.M0_FINISH_AFTER_RESULTS === '1' && this.results.length === this.total) {
      console.log('All test results persisted; host workaround skips runner teardown.');
      setTimeout(() => process.exit(this.failed ? 1 : 0), 250);
    }
  }
}
