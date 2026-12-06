const path = require("node:path");
module.exports = {
  testDir: path.resolve("tests/e2e/screens"),
  testMatch: process.env.TEMPO_JOURNEY_SPEC,
  workers: 1, retries: 0, forbidOnly: true, preserveOutput: "never",
  outputDir: process.env.TEMPO_TEST_OUTPUT,
  reporter: [[path.join(__dirname,"reporter.cjs")]],
  use: {baseURL: process.env.PLAYWRIGHT_BASE_URL, browserName:"chromium",
    trace:"off", screenshot:"off", video:"off"},
};
