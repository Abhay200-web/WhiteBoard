import { type CardReply, type ProjectMember } from '@whiteboard/core';
import { Fragment, useState } from 'react';
import type { Card } from '@whiteboard/core';

import { useAuth } from '../../auth/AuthProvider';
import { api, errorText } from '../../lib/api';
import { FormError } from '../AuthShell';
import { initials } from '../../lib/tiles';
import { formatAgo, formatDateTime } from '../../pages/projects/format';
import { CommentBox } from '../../pages/projects/tasks/TaskActivity';
import { useProject } from '../../pages/projects/useProject';

type CommentCard = Extract<Card, { kind: 'comment' }>;

/**
 * The thread on a comment card. Replies are stored in the board's live document, so everyone on
 * the board sees them at once. The people @-mentioned are told by the Host (`/boards/:id/mentions`)
 * before the reply is saved, so a failed notification keeps the reply text for another try.
 */
export function CommentBody({
  card,
  boardId,
  projectId,
  onThread,
}: {
  card: CommentCard;
  boardId: string;
  projectId: string;
  onThread: (thread: CardReply[]) => void;
}) {
  const { user } = useAuth();
  const project = useProject(projectId);
  const members: ProjectMember[] = project.data?.members ?? [];
  const [editing, setEditing] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  /** Tells the newly @-mentioned people; the Host checks they are on the project. */
  async function tellMentioned(body: string, mentionIds: string[]) {
    if (mentionIds.length === 0) return;
    await api(`/boards/${boardId}/mentions`, { method: 'POST', body: { body, mentionIds } });
  }

  async function post(body: string, mentionIds: string[]) {
    if (!user) return;
    setError(null);
    try {
      await tellMentioned(body, mentionIds);
    } catch (err) {
      setError(errorText(err));
      throw err;
    }
    const reply: CardReply = {
      id: crypto.randomUUID(),
      authorId: user.id,
      authorName: user.name,
      body,
      mentions: mentionIds,
      createdAt: Date.now(),
      editedAt: null,
    };
    onThread([...card.thread, reply]);
  }

  async function saveEdit(reply: CardReply, body: string, mentionIds: string[]) {
    setError(null);
    // Only people newly mentioned by the edit are told; the others heard already.
    const newly = mentionIds.filter((id) => !reply.mentions.includes(id));
    try {
      await tellMentioned(body, newly);
    } catch (err) {
      setError(errorText(err));
      throw err;
    }
    onThread(
      card.thread.map((r) =>
        r.id === reply.id ? { ...r, body, mentions: mentionIds, editedAt: Date.now() } : r,
      ),
    );
    setEditing(null);
  }

  return (
    <div
      className="flex h-full flex-col gap-2 px-[17px] py-3.5"
      onPointerDown={(e) => e.stopPropagation()}
    >
      <ul className="min-h-0 flex-1 space-y-3 overflow-auto">
        {card.thread.map((reply) => (
          <li key={reply.id} className="flex gap-2">
            <span
              aria-hidden="true"
              className="flex size-6 shrink-0 items-center justify-center rounded-full bg-text text-[9.9px] font-semibold text-surface"
            >
              {initials(reply.authorName)}
            </span>
            <div className="min-w-0 flex-1">
              <p className="flex items-baseline gap-1.5">
                <span className="font-semibold">{reply.authorName}</span>
                <time
                  dateTime={new Date(reply.createdAt).toISOString()}
                  title={formatDateTime(reply.createdAt)}
                  className="text-[10.8px] text-faint"
                >
                  {formatAgo(reply.createdAt)}
                  {reply.editedAt !== null && ' (edited)'}
                </time>
              </p>
              {editing === reply.id ? (
                <CommentBox
                  members={members}
                  initial={reply.body}
                  initialMentions={reply.mentions}
                  label="Edit reply"
                  submit="Save"
                  onSend={(body, ids) => saveEdit(reply, body, ids)}
                  onCancel={() => setEditing(null)}
                />
              ) : (
                <p className="whitespace-pre-wrap">{withMentions(reply, members)}</p>
              )}
              {reply.authorId === user?.id && editing !== reply.id && (
                <button
                  type="button"
                  onClick={() => setEditing(reply.id)}
                  className="text-[10.8px] font-semibold text-select hover:underline"
                >
                  Edit
                </button>
              )}
            </div>
          </li>
        ))}
      </ul>
      {user && <CommentBox members={members} label="Reply" submit="Reply" onSend={post} />}
      <FormError message={error} />
    </div>
  );
}

/** A reply's text with its "@Name" mentions in blue, as Milanote shows them. */
function withMentions(reply: CardReply, members: ProjectMember[]) {
  const names = members
    .filter((m) => reply.mentions.includes(m.userId))
    .map((m) => `@${m.name}`)
    .sort((a, b) => b.length - a.length);
  if (names.length === 0) return reply.body;
  const escaped = names.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  return reply.body
    .split(new RegExp(`(${escaped.join('|')})`))
    .map((part, i) => (
      <Fragment key={i}>
        {names.includes(part) ? <span className="font-medium text-select">{part}</span> : part}
      </Fragment>
    ));
}
