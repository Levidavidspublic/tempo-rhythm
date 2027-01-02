/**
 * @screen: jobs
 * @summary: Work the coach does in the background. Only the Workspace draws it (components/flow/Jobs.tsx).
 * @queries: none here
 * @mutations: none here
 * @auth: required
 */
export default function Page() {
  // BetaEntry replaces this with the Workspace. The older shell has no Jobs screen.
  return <p>Jobs open in the Workspace.</p>;
}
