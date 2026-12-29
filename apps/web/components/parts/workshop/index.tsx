"use client";
import { useFlow } from "../../flow/ui";
import { collect } from "../../../lib/dashboards/data";
import { Studio } from "./Studio";
export default function Workshop() {
  const { rows, day, cal, mock } = useFlow();
  if (mock) return <p>Sign in to save your work.</p>;
  return <Studio data={collect({ ...rows, agents: [], approvals: [], artifacts: [] }, day, cal)} />;
}
