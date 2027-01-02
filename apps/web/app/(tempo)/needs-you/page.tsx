/**
 * @screen: needs-you (prototype P15; no v3 design file yet)
 * @summary: Needs you. Every card an agent waits on, across rooms, plus Executor jobs waiting for a yes. Approve or decline each.
 * @queries: POST /api/rooms {op:needs_you}
 * @mutations: POST /api/rooms {op:decide}, {op:decide_job}
 * @auth: required
 */
import { NeedsYouScreen } from "@/components/rooms/NeedsYou";

export default function Page() {
  return (
    <div
      data-testid="needs-you-page"
      className="tp-page tp-page--narrow"
      data-component="PageLayout"
    >
      <NeedsYouScreen />
    </div>
  );
}
