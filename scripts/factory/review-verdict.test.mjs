import assert from "node:assert/strict";
import test from "node:test";
import { createHash } from "node:crypto";
import { classifyIndependentReview, codeRabbitVerdict, parseIndependentReview } from "./review-verdict.mjs";
import { ticketDigest } from "./hash-ticket.mjs";

const head = "a".repeat(40);
const previous = "b".repeat(40);
const review = (state, commit_id = head, login = "coderabbitai[bot]") => ({
  state,
  commit_id,
  user: { login },
});

test("only a CodeRabbit approval for the head passes", () => {
  assert.equal(codeRabbitVerdict([], head), "WAIT");
  assert.equal(codeRabbitVerdict([review("COMMENTED")], head), "WAIT");
  assert.equal(codeRabbitVerdict([review("DISMISSED")], head), "REVOKED");
  assert.equal(codeRabbitVerdict([review("APPROVED", previous)], head), "WAIT");
  assert.equal(codeRabbitVerdict([review("APPROVED", head, "another-bot")], head), "WAIT");
  assert.equal(codeRabbitVerdict([review("APPROVED"), review("COMMENTED")], head), "APPROVE");
  assert.equal(codeRabbitVerdict([review("APPROVED"), review("DISMISSED")], head), "REVOKED");
});

test("later commentary does not clear a change request", () => {
  const reviews = [review("APPROVED"), review("CHANGES_REQUESTED"), review("COMMENTED")];
  assert.equal(codeRabbitVerdict(reviews, head), "REJECT");
  assert.equal(codeRabbitVerdict([...reviews, review("APPROVED")], head), "APPROVE");
});

test("the independent review must carry a structured verdict for the exact head", () => {
  const evidence = { head, verdict: "APPROVE", reason: "Verified the scoped diff." };
  assert.deepEqual(parseIndependentReview(JSON.stringify(evidence), head), evidence);
  const rejected = { ...evidence, verdict: "REJECT" };
  assert.deepEqual(parseIndependentReview(JSON.stringify(rejected), head), rejected);
  for (const bad of [
    { ...evidence, head: previous },
    { ...evidence, verdict: "COMMENTED" },
    { ...evidence, reason: "   " },
    { ...evidence, reason: "x".repeat(501) },
    { ...evidence, extra: true },
  ]) {
    assert.equal(parseIndependentReview(JSON.stringify(bad), head), null);
  }
  assert.equal(parseIndependentReview("success", head), null);
  assert.equal(parseIndependentReview(undefined, head), null);
  assert.equal(parseIndependentReview(JSON.stringify(evidence), "bad"), null);
  const scope = "Review the current-head diff against closing ticket(s) #1 (SHA-256: " + "c".repeat(64) + ").";
  const bound = { ...evidence, scope };
  assert.deepEqual(parseIndependentReview(JSON.stringify(bound), head, scope), bound);
  assert.equal(parseIndependentReview(JSON.stringify(bound), head, scope.replace("1", "2")), null);
  assert.equal(parseIndependentReview(JSON.stringify(evidence), head, scope), null);
  assert.equal(parseIndependentReview(JSON.stringify({ ...bound, extra: true }), head, scope), null);
});

test("ticket digest matches JSON.stringify of title and body", () => {
  const title = "Ticket";
  const body = 'Line\n"quoted"';
  assert.equal(
    ticketDigest(title, body),
    createHash("sha256").update(JSON.stringify([title, body])).digest("hex"),
  );
});

test("a missing verdict waits (NONE); only a bound approval approves", () => {
  const scope = "scope line";
  const ok = { head, verdict: "APPROVE", reason: "Verified.", scope };
  assert.equal(classifyIndependentReview(JSON.stringify(ok), head, scope).state, "APPROVE");
  for (const output of [undefined, "", "success", "null", "[]", JSON.stringify({ ...ok, head: previous }), JSON.stringify({ head, reason: "x", scope })]) {
    assert.equal(classifyIndependentReview(output, head, scope).state, "NONE", String(output));
  }
  assert.equal(classifyIndependentReview(JSON.stringify({ ...ok, verdict: "REJECT" }), head, scope).state, "REJECT");
  assert.equal(classifyIndependentReview(JSON.stringify({ ...ok, scope: "other" }), head, scope).state, "REJECT");
  assert.equal(classifyIndependentReview(JSON.stringify(ok), "bad", scope).state, "NONE");
});
