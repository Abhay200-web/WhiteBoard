import { useQuery } from '@tanstack/react-query';
import { boardDetailSchema, type BoardDetail } from '@whiteboard/core';
import { cn, Spinner } from '@whiteboard/ui';
import { Link, useParams } from 'react-router';

import { BoardCanvas } from '../../components/board/BoardCanvas';
import { TopBarTrail } from '../../layouts/TopBarTrail';
import { useAuth } from '../../auth/AuthProvider';
import { api, errorText } from '../../lib/api';
import { colorFor, useLiveBoard } from '../../lib/boardSync';
import { paleFor } from '../../lib/tiles';
import { useProject } from '../projects/useProject';

/**
 * The board's trail in the top bar, each step after a 16 px square in its tile's colour: the
 * project's own colour for its main board (as on Home), the pale one of its tile for the others.
 */
function BoardTrail({ board }: { board: BoardDetail }) {
  const projectColor = useProject(board.projectId).data?.color;
  return (
    <TopBarTrail>
      <nav aria-label="Board trail" className="flex min-w-0 items-center gap-2">
        {board.breadcrumbs.map((crumb, i) => (
          <span key={crumb.id} className="flex min-w-0 items-center gap-2">
            <span aria-hidden="true" className="text-faint">
              /
            </span>
            <span
              aria-hidden="true"
              className="size-4 shrink-0 rounded-[3.5px]"
              style={{
                background:
                  (i === 0 && projectColor) || paleFor(i === 0 ? board.projectId : crumb.id),
              }}
            />
            {crumb.id === board.id ? (
              <span aria-current="page" className="truncate text-[#767c86]">
                {crumb.title}
              </span>
            ) : (
              <Link to={`/boards/${crumb.id}`} className="truncate hover:underline">
                {crumb.title}
              </Link>
            )}
          </span>
        ))}
      </nav>
    </TopBarTrail>
  );
}

/** One board, live: its trail, who else is here, and the canvas. */
export function BoardPage({ boardId }: { boardId: string }) {
  const { user } = useAuth();
  const detail = useQuery({
    queryKey: ['board', boardId],
    queryFn: () => api(`/boards/${boardId}`, { schema: boardDetailSchema }),
  });
  const live = useLiveBoard(boardId, {
    name: user?.name ?? '',
    color: colorFor(user?.id ?? ''),
  });

  if (detail.isError) {
    return (
      <p role="alert" className="p-6 text-sm text-danger">
        {errorText(detail.error)}
      </p>
    );
  }
  if (!detail.data || !live) {
    return (
      <div className="flex items-center gap-2 p-6 text-sm text-muted">
        <Spinner /> Opening board…
      </div>
    );
  }

  const board = detail.data;
  const status = !live.online
    ? 'Offline: your changes are kept on this PC and sent when the Host is back'
    : live.synced
      ? 'Live'
      : 'Connecting…';

  return (
    <>
      <BoardTrail board={board} />
      <BoardCanvas
        boardId={board.id}
        projectId={board.projectId}
        title={board.title}
        doc={live.doc}
        items={board.items}
        parent={board.breadcrumbs.at(-2)}
        status={
          <span
            aria-label="Connection"
            title={status}
            className="flex items-center gap-1.5 text-[10.8px] text-[#767c86]"
          >
            <span
              aria-hidden="true"
              className={cn(
                'size-1.5 rounded-full',
                live.online && live.synced ? 'bg-success' : 'bg-faint',
              )}
            />
            {status}
          </span>
        }
        aside={
          <>
            {live.peers.length > 0 && (
              <ul aria-label="Also on this board" className="mr-1 flex items-center -space-x-1">
                {live.peers.map((p) => (
                  <li
                    key={p.name + p.color}
                    title={p.name}
                    className="flex size-6 items-center justify-center rounded-full text-[10px] font-semibold text-white ring-2 ring-bg"
                    style={{ background: p.color }}
                  >
                    <span aria-hidden="true">{p.name.slice(0, 1).toUpperCase()}</span>
                    <span className="sr-only">{p.name}</span>
                  </li>
                ))}
              </ul>
            )}
            <Link
              to={`/projects/${board.projectId}`}
              className="rounded-md px-2 py-1 font-medium hover:bg-black/5"
            >
              Tasks
            </Link>
            <Link
              to={`/projects/${board.projectId}/dashboard`}
              className="rounded-md px-2 py-1 font-medium hover:bg-black/5"
            >
              Dashboard
            </Link>
          </>
        }
      />
    </>
  );
}

/** `/boards/:boardId`: any board the person can see. */
export function BoardRoute() {
  const { boardId } = useParams();
  return <BoardPage key={boardId} boardId={boardId!} />;
}

/** `/projects/:id/canvas`: the project's main board (created on the first visit). */
export function ProjectCanvasRoute() {
  const { id } = useParams();
  const root = useQuery({
    queryKey: ['project-root-board', id],
    queryFn: () => api(`/projects/${id}/boards/root`, { schema: boardDetailSchema }),
  });
  if (root.isError) {
    return (
      <p role="alert" className="p-6 text-sm text-danger">
        {errorText(root.error)}
      </p>
    );
  }
  if (!root.data) {
    return (
      <div className="p-6">
        <Spinner />
      </div>
    );
  }
  return <BoardPage key={root.data.id} boardId={root.data.id} />;
}
