import { notFound } from "next/navigation";
import { LocalAccountSettings } from "../../../components/settings/AccountRecovery";
import "../../../components/flow/flow.css";
import "../../../components/flow/areas/connected-accounts.css";

export default function LocalAccountsPage() {
  if (
    (process.env.TEMPO_LOCAL_ACCOUNTS ??
      (process.env.NODE_ENV !== "production" || process.env.VERCEL_ENV === "preview"
        ? "1"
        : "0")) !== "1"
  )
    notFound();
  return <LocalAccountSettings />;
}
