/**
 * @screen: project-detail
 * @source: docs/design/v3/screens/web/project-detail.html
 * @queries: users.getProfile, tasks.list({ projectId })
 * @mutations: tasks.create, tasks.toggleCompletion, tasks.update (rename), tasks.remove (Undo)
 * @auth: required
 */
import { ProjectDetailScreen } from "@/components/projects/ProjectDetailScreen";
import { TaskViewsScreen } from "@/components/tasks/TaskViewsScreen";

type Params = { id: string };

export default async function Page({ params }: { params: Promise<Params> }) {
  const { id } = await params;
  if (
    process.env.NODE_ENV !== "production" &&
    process.env.NEXT_PUBLIC_TEMPO_E2E_AUTH_BYPASS === "1" &&
    process.env.TEMPO_E2E_AUTH_BYPASS === "1"
  ) {
    return <TaskViewsScreen view="project" projectSlug={id} />;
  }
  return <ProjectDetailScreen projectSlug={id} />;
}
