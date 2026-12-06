module.exports = class StrictJourney {
  onBegin(_config, suite) { this.tests=suite.allTests(); }
  onEnd(result) {
    const ok=result.status==="passed" && this.tests?.length===2 && this.tests.every(test=>
      test.expectedStatus==="passed" && test.results.length===1 && test.results[0].status==="passed");
    return {status:ok ? "passed" : "failed"};
  }
};
