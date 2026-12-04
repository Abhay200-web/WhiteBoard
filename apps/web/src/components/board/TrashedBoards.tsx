import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { boardListSchema, boardSchema } from '@whiteboard/core';
import { Button } from '@whiteboard/ui';

import { useAuth } from '../../auth/AuthProvider';
import { api, errorText } from '../../lib/api';
import { canManageProject, useProject } from '../../pages/projects/useProject';
import { trashDay } from './TrashPanel';

export const trashedBoardsKey = (projectId: string) => ['trashed-boards', projectId] as const;

/**
 * The project's boards in the trash, shown in a board's trash panel. A restored board goes back to
 * its place on the board it was on. Only the project's managers and admins may restore (the Host
 * checks too). Nothing is shown while there are none.
 */
export function TrashedBoards({ projectId }: { projectId: string }) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const project = useProject(projectId);
  const trashed = useQuery({
    queryKey: trashedBoardsKey(projectId),
    queryFn: () => api(`/projects/${projectId}/boards/trash`, { schema: boardListSchema }),
  });
  const restore = useMutation({
    mutationFn: (id: string) =>
      api(`/boards/${id}/restore`, { method: 'POST', schema: boardSchema }),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: trashedBoardsKey(projectId) }),
        queryClient.invalidateQueries({ queryKey: ['board'] }),
      ]),
  });
  const canRestore = !!project.data && canManageProject(user, project.data);
  const error = errorText(trashed.error) ?? errorText(restore.error);

  if (!error && !trashed.data?.length) return null;
  return (
    <section aria-label="Boards in the trash" className="flex flex-col gap-2">
      <h3 className="text-xs font-semibold text-muted">Boards in this project</h3>
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      <ul className="flex flex-col gap-2">
        {trashed.data?.map((board) => (
          <li key={board.id} className="flex flex-col gap-1 rounded-lg border border-line p-2">
            <p className="text-sm font-medium">
              <span aria-hidden="true">▣ </span>
              {board.title}
            </p>
            <p className="text-xs text-muted">Deleted: {trashDay(board.trashedAt ?? 0)}</p>
            {canRestore && (
              <Button
                variant="ghost"
                aria-label={`Restore board ${board.title}`}
                loading={restore.isPending && restore.variables === board.id}
                onClick={() => restore.mutate(board.id)}
              >
                Restore board
              </Button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
