// Review evidence consumed by the trusted base-branch merge gate.
export function codeRabbitVerdict(reviews, head) {
  const review = reviews.findLast(
    ({ user, commit_id, state }) =>
      user?.login === "coderabbitai[bot]" &&
      commit_id === head &&
      ["APPROVED", "CHANGES_REQUESTED", "DISMISSED"].includes(state),
  );
  if (review?.state === "APPROVED") return "APPROVE";
  if (review?.state === "CHANGES_REQUESTED") return "REJECT";
  if (review?.state === "DISMISSED") return "REVOKED";
  return "WAIT";
}

export function parseIndependentReview(output, head, scope) {
  if (!/^[0-9a-f]{40}$/.test(head)) return null;
  let review;
  try {
    review = JSON.parse(output);
  } catch {
    return null;
  }
  const bound = typeof scope === "string";
  if (
    review?.head !== head ||
    !["APPROVE", "REJECT"].includes(review.verdict) ||
    typeof review.reason !== "string" ||
    !review.reason.trim() ||
    review.reason.length > 500 ||
    (bound
      ? typeof review.scope !== "string" || review.scope !== scope || Object.keys(review).length !== 4
      : Object.keys(review).length !== 3)
  ) {
    return null;
  }
  return review;
}
