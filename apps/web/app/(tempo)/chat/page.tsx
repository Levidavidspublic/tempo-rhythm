/**
 * @screen: universal-chat (prototype P05; no v3 design file yet)
 * @summary: Chat with a model menu and a Fast / Think / Super thinking switch. Each answer shows model · intensity · "your key".
 * @queries: POST /api/chat {op:models}, {op:threads}, {op:open}
 * @mutations: POST /api/chat {op:ask} (saves the chat), {op:archive}, {op:unarchive}
 * @auth: required
 */
import { UniversalChat } from "@/components/chat/UniversalChat";

export default function Page() {
  return (
    <div
      data-testid="universal-chat-page"
      className="tp-page tp-page--narrow"
      data-component="PageLayout"
    >
      <UniversalChat />
    </div>
  );
}
