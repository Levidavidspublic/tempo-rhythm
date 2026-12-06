import { InsforgeToday } from "@/components/today/InsforgeToday";
import { TodayScreen } from "@/components/today/TodayScreen";
import { DATA_BACKEND } from "@/lib/backend-flag";

export default function TodayPage() {
  return DATA_BACKEND === "insforge" ? <InsforgeToday /> : <TodayScreen />;
}
