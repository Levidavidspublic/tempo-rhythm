/**
 * @screen: settings-profile (docs/design/v3/screens/web/settings-profile.html)
 * @data: users.getProfile; saves users.updateMyProfile, preferences.update({ locale })
 * @auth: required
 */
import { DATA_BACKEND } from "@/lib/backend-flag";
import { InsforgeProfileSignOut } from "@/components/account/InsforgeProfileSignOut";
import { ProfileForm } from "@/components/account/ProfileForm";
import { SettingsScreen } from "@/components/settings/SettingsScreen";

export default function Page() {
  return (
    <div data-testid="settings-profile" className="tp-page tp-page--narrow" data-component="PageLayout">
      <SettingsScreen
        gate={DATA_BACKEND !== "insforge"}
        title="set.profile.title"
        sub="set.profile.sub"
        offline="set.profile.offline"
        loading="set.profile.loading"
        errorTitle="set.profile.errorTitle"
        errorBody="set.profile.errorBody"
        bodyClassName="sp-body"
        stateClassName="sp-state"
      >
        {DATA_BACKEND === "insforge" ? <InsforgeProfileSignOut /> : <ProfileForm />}
      </SettingsScreen>
    </div>
  );
}
