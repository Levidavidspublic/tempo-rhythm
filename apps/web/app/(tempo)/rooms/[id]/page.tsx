/**
 * @screen: room (prototype P14; no v3 design file yet)
 * @summary: One Agent Hub room: messages, agents with a status word and dot, @ list in the message box, Stop per working agent.
 * @queries: POST /api/rooms {op:get} (every 2 s while an agent works)
 * @mutations: POST /api/rooms {op:post}, {op:stop}
 * @auth: required
 */
import { RoomScreen } from "@/components/rooms/RoomView";

type Params = { id: string };

export default async function Page({ params }: { params: Promise<Params> }) {
  const { id } = await params;
  return (
    <div data-testid="room-page" className="tp-page tp-page--narrow" data-component="PageLayout">
      <RoomScreen id={id} />
    </div>
  );
}
