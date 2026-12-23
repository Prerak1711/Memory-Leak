import { validateAllScenarios } from '../src/shared/scenarios';

const results = validateAllScenarios();
let failed = false;

for (const res of results) {
  if (res.valid) {
    console.log(`PASS: ${res.slug}`);
  } else {
    failed = true;
    console.error(`FAIL: ${res.slug}`);
    for (const err of res.errors) {
      console.error(`  - ${err}`);
    }
  }
}

if (failed) {
  process.exit(1);
}
console.log(`Validated ${results.length} scenarios successfully.`);
