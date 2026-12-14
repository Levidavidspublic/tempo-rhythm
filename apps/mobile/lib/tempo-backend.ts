import {
  createTempoBackend,
  type TempoClient,
} from '../../../packages/utils/src/tempo-backend';
import type { TaskLike } from './v3/tasks';

/** The Expo session provider supplies its SDK client and owns PKCE storage. */
export function createMobileBackend(client: TempoClient) {
  const backend = createTempoBackend(client);
  return {
    ...backend,
    startGoogle: () => backend.startGoogle('tempo-rhythm://auth/callback'),
    async tasks(uid: string): Promise<TaskLike[]> {
      const rows = await backend.list(uid, 'tasks');
      return rows.map((row) => ({
        ...row,
        energy: row.energy ?? undefined,
        flexibility: row.flexibility ?? undefined,
        timeEstimate: row.timeEstimate ?? undefined,
        dueAt: row.dueAt ?? undefined,
        completedAt: row.completedAt ?? undefined,
        projectName: row.projectName ?? undefined,
        repeatCfgId: row.repeatCfgId ?? undefined,
      }));
    },
  };
}
