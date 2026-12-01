import { useQuery } from '@tanstack/react-query';
import { boardDetailSchema, type Card } from '@whiteboard/core';
import { Spinner } from '@whiteboard/ui';
import { useMemo } from 'react';
import { Link, useParams } from 'react-router';
import type * as Y from 'yjs';

import { DocumentEditor, type DocumentCard } from '../../components/board/DocumentDialog';
import { useAuth } from '../../auth/AuthProvider';
import { patchCard, readCards } from '../../lib/cards';
import { api, errorText } from '../../lib/api';
import { colorFor, useDocVersion, useLiveBoard } from '../../lib/boardSync';

/** One document card on its own page: `/e/:boardId/:cardId`. It edits the board's live document. */
function DocumentPage({
  boardId,
  boardTitle,
  projectId,
  cardId,
  doc,
}: {
  boardId: string;
  boardTitle: string;
  projectId: string;
  cardId: string;
  doc: Y.Doc;
}) {
  const version = useDocVersion(doc);
  const card = useMemo(
    () =>
      readCards(doc).find((c: Card): c is DocumentCard => c.id === cardId && c.kind === 'document'),
    [doc, cardId, version],
  );
  return (
    <div className="flex max-w-3xl flex-col gap-4">
      <Link to={`/boards/${boardId}`} className="text-sm text-accent underline">
        Back to {boardTitle}
      </Link>
      {card ? (
        <DocumentEditor
          card={card}
          boardId={boardId}
          projectId={projectId}
          onChange={(patch) => patchCard(doc, cardId, patch)}
        />
      ) : (
        <p className="text-sm text-muted">This document is not on the board any more.</p>
      )}
    </div>
  );
}

/** `/e/:boardId/:cardId`: a document card on its own page. */
export function DocumentRoute() {
  const { boardId = '', cardId = '' } = useParams();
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
      <p role="alert" className="text-sm text-danger">
        {errorText(detail.error)}
      </p>
    );
  }
  if (!detail.data || !live) {
    return (
      <div className="flex items-center gap-2 text-sm text-muted">
        <Spinner /> Opening document…
      </div>
    );
  }
  return (
    <DocumentPage
      boardId={boardId}
      boardTitle={detail.data.title}
      projectId={detail.data.projectId}
      cardId={cardId}
      doc={live.doc}
    />
  );
}
