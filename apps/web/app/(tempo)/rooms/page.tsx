/**
 * @screen: rooms (prototype P14; no v3 design file yet)
 * @summary: Agent Hub rooms. The list of your rooms and the "New room" form (pick Coach, Conductor, Executor tools, a webhook agent).
 * @queries: POST /api/rooms {op:list}, {op:options}
 * @mutations: POST /api/rooms {op:create}, {op:add_agent}
 * @auth: required
 */
import { RoomsScreen } from "@/components/rooms/RoomList";

export default function Page() {
  return (
    <div data-testid="rooms-page" className="tp-page tp-page--narrow" data-component="PageLayout">
      {process.env.NEXT_PUBLIC_TEMPO_PART_ROOMS === "1" && <a href="/rooms/life">Rooms for each part of life</a>}
      <RoomsScreen />
    </div>
  );
}
