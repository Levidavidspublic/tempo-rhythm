/**
 * @screen: settings-ai-keys (prototype P04; no v3 design file yet)
 * @summary: The person's own AI keys: add, test, remove. Only the last 4 characters are shown.
 * @queries: POST /api/ai-keys {op:list}
 * @mutations: POST /api/ai-keys {op:add|remove|test}
 * @auth: required
 */
import { AiKeys } from "@/components/settings/AiKeys";
import { SettingsScreen } from "@/components/settings/SettingsScreen";

export default function Page() {
  return (
    <div data-testid="ai-keys-page" className="tp-page tp-page--narrow" data-component="PageLayout">
      <SettingsScreen
        title="aik.title"
        sub="aik.sub"
        offline="aik.offline"
        loading="aik.loading"
        errorTitle="aik.errorTitle"
        errorBody="aik.loadError"
        bodyClassName="ig-body"
        stateClassName="ig-state"
        gate={false}
        notice={{ tone: "info", icon: "lock", title: "aik.nTitle", body: "aik.nBody" }}
      >
        <AiKeys />
      </SettingsScreen>
    </div>
  );
}
