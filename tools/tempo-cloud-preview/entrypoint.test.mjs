import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {createRequire} from "node:module";
import {test} from "node:test";
import {fileURLToPath} from "node:url";
import {checkAttended} from "./attended.mjs";
import {checkState,main} from "./run.mjs";

const origin="https://fixture.example.invalid";
test("missing fixture, missing identity and bypass fail before network access",async()=>{
  await assert.rejects(main(["notes","2155"],{}),/TEMPO_E2E_STORAGE_STATE/);
  await assert.rejects(main(["notes","2155"],{TEMPO_E2E_STORAGE_STATE:"/nonexistent"}),/TEMPO_E2E_FIXTURE_UID/);
  await assert.rejects(main(["notes","2155"],{TEMPO_E2E_STORAGE_STATE:"/nonexistent",TEMPO_E2E_FIXTURE_UID:"test",TEMPO_E2E_AUTH_BYPASS:"1"}),/bypass/);
});
test("empty and cross-origin storage states are ineligible",()=>{
  assert.throws(()=>checkState({cookies:[],origins:[]},origin),/fixture/);
  assert.throws(()=>checkState({cookies:[{domain:"example.invalid"}],origins:[{origin:"https://else.invalid"}]},origin),/fixture/);
});
test("operator journeys require a visible browser and distinct designated identities",()=>{
  assert.throws(()=>checkAttended("first-setup",{}),/display/);
  assert.throws(()=>checkAttended("private-notes",{DISPLAY:":10",TEMPO_E2E_FIXTURE_UID:"one",TEMPO_E2E_SECOND_UID:"one"}),/distinct/);
  assert.doesNotThrow(()=>checkAttended("private-notes",{DISPLAY:":10",TEMPO_E2E_FIXTURE_UID:"one",TEMPO_E2E_SECOND_UID:"two"}));
});
test("a skipped, missing or extra test cannot satisfy the quick lane",()=>{
  const Reporter=createRequire(import.meta.url)("./reporter.cjs");
  const check=states=>{
    const reporter=new Reporter();
    reporter.onBegin({}, {allTests:()=>states.map(status=>({expectedStatus:"passed",results:[{status}]}))});
    return reporter.onEnd({status:"passed"}).status;
  };
  assert.equal(check(["passed","passed"]),"passed");
  for(const states of [["skipped","passed"],[],["passed"],["passed","passed","passed"]]) assert.equal(check(states),"failed");
});
test("a sealed anonymous state can be reopened by independent child workers",()=>{
  const bridge=fileURLToPath(new URL("./state-bridge.py",import.meta.url));
  const program=`
import fcntl, os, subprocess, sys
path=os.environ["TEMPO_E2E_STORAGE_STATE"]
assert path.startswith("/proc/") and "/fd/" in path
assert "memfd:tempo-preview-session" in os.readlink(path)
with open(path,"rb") as stream:
    assert fcntl.fcntl(stream.fileno(),fcntl.F_GET_SEALS) & fcntl.F_SEAL_WRITE
for _ in range(2):
    subprocess.run([sys.executable,"-c","import os;assert open(os.environ['TEMPO_E2E_STORAGE_STATE']).read()=='rotation-marker'"],check=True)
`;
  const run=spawnSync("python3",[bridge,"python3","-c",program],{input:"rotation-marker",encoding:"utf8"});
  assert.equal(run.status,0,run.stderr);
});
