import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  TASK_STATUS_KIND_LABEL,
  TASK_STATUS_KINDS,
  taskStatusListSchema,
  type TaskStatus,
  type TaskStatusKind,
} from '@whiteboard/core';
import { Button, Card, Field, Input, Select } from '@whiteboard/ui';
import { useState, type FormEvent } from 'react';

import { FormError } from '../../components/AuthShell';
import { api, errorText } from '../../lib/api';
import { PROJECT_COLORS } from './ProjectForm';
import { StatusDot } from './tasks/StatusDot';
import { useStatuses } from './tasks/queries';

/**
 * A project's task statuses, for its managers: add, rename, colour, move up or down, delete.
 * Each status behaves like one of the six kinds, which decides who may move tasks there and what
 * review does with it. Deleting a status first asks where its tasks go.
 */
export function ProjectStatusesCard({ projectId }: { projectId: string }) {
  const queryClient = useQueryClient();
  const statuses = useStatuses(projectId);
  const url = `/projects/${projectId}/statuses`;

  const change = useMutation({
    mutationFn: (request: {
      method: 'POST' | 'PATCH' | 'PUT' | 'DELETE';
      path?: string;
      body?: object;
    }) =>
      api(`${url}${request.path ?? ''}`, {
        method: request.method,
        body: request.body,
        schema: taskStatusListSchema,
      }),
    onSuccess: (list) => {
      queryClient.setQueryData(['statuses', projectId], list);
      void queryClient.invalidateQueries({ queryKey: ['tasks', projectId] });
      void queryClient.invalidateQueries({ queryKey: ['report', projectId] });
    },
  });

  const list = statuses.data ?? [];
  function move(index: number, by: -1 | 1) {
    const ids = list.map((s) => s.id);
    [ids[index], ids[index + by]] = [ids[index + by]!, ids[index]!];
    change.mutate({ method: 'PUT', path: '/order', body: { ids } });
  }

  return (
    <Card>
      <h2 className="font-semibold">Task statuses</h2>
      <p className="mt-1 text-sm text-muted">
        The columns of the task board, in order. Each one behaves like one of the six built-in
        steps, and every step keeps at least one status.
      </p>
      <ul aria-label="Task statuses" className="mt-2 divide-y divide-line">
        {list.map((status, i) => (
          <StatusRow
            key={status.id}
            status={status}
            others={list.filter((s) => s.id !== status.id)}
            first={i === 0}
            last={i === list.length - 1}
            busy={change.isPending}
            onRename={(name, color) =>
              change.mutate({ method: 'PATCH', path: `/${status.id}`, body: { name, color } })
            }
            onMove={(by) => move(i, by)}
            onDelete={(moveTo) =>
              change.mutate({
                method: 'DELETE',
                path: `/${status.id}?moveTo=${encodeURIComponent(moveTo)}`,
              })
            }
          />
        ))}
      </ul>
      <FormError message={errorText(change.error)} />
      <AddStatus
        busy={change.isPending}
        onAdd={(body) => change.mutate({ method: 'POST', body })}
      />
    </Card>
  );
}

function StatusRow({
  status,
  others,
  first,
  last,
  busy,
  onRename,
  onMove,
  onDelete,
}: {
  status: TaskStatus;
  others: TaskStatus[];
  first: boolean;
  last: boolean;
  busy: boolean;
  onRename: (name: string, color: string | null) => void;
  onMove: (by: -1 | 1) => void;
  onDelete: (moveTo: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const name = String(form.get('name') ?? '').trim();
    const color = String(form.get('color') ?? '') || null;
    if (name && (name !== status.name || color !== status.color)) onRename(name, color);
    setEditing(false);
  }

  return (
    <li className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
      {editing ? (
        <form onSubmit={onSubmit} className="flex flex-1 flex-wrap items-center gap-2">
          <Input
            name="name"
            aria-label={`New name for ${status.name}`}
            defaultValue={status.name}
            maxLength={60}
            autoFocus
            className="max-w-64"
          />
          <ColourSelect label={`Colour of ${status.name}`} defaultValue={status.color} />
          <Button type="submit">Save</Button>
          <Button variant="ghost" onClick={() => setEditing(false)}>
            Cancel
          </Button>
        </form>
      ) : deleting ? (
        <DeleteStatus
          status={status}
          others={others}
          busy={busy}
          onCancel={() => setDeleting(false)}
          onDelete={onDelete}
        />
      ) : (
        <span className="flex items-center gap-2">
          <StatusDot color={status.color} />
          <span className="font-medium">{status.name}</span>
          <span className="text-muted"> · behaves like {TASK_STATUS_KIND_LABEL[status.kind]}</span>
        </span>
      )}
      {!editing && !deleting && (
        <span className="flex items-center gap-1">
          <Button
            variant="ghost"
            aria-label={`Rename ${status.name}`}
            onClick={() => setEditing(true)}
          >
            Rename
          </Button>
          <Button
            variant="ghost"
            aria-label={`Move ${status.name} up`}
            disabled={first || busy}
            onClick={() => onMove(-1)}
          >
            ↑
          </Button>
          <Button
            variant="ghost"
            aria-label={`Move ${status.name} down`}
            disabled={last || busy}
            onClick={() => onMove(1)}
          >
            ↓
          </Button>
          <Button
            variant="ghost"
            aria-label={`Delete ${status.name}`}
            disabled={busy || others.length === 0}
            onClick={() => setDeleting(true)}
          >
            Delete
          </Button>
        </span>
      )}
    </li>
  );
}

/** Asks where the status's tasks go before it is deleted (they all move, none are lost). */
function DeleteStatus({
  status,
  others,
  busy,
  onCancel,
  onDelete,
}: {
  status: TaskStatus;
  others: TaskStatus[];
  busy: boolean;
  onCancel: () => void;
  onDelete: (moveTo: string) => void;
}) {
  const [moveTo, setMoveTo] = useState(others[0]?.id ?? '');
  return (
    <form
      className="flex flex-1 flex-wrap items-center gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        onDelete(moveTo);
      }}
    >
      <span>Delete {status.name}. Move its tasks to</span>
      <Select
        aria-label={`Move the tasks of ${status.name} to`}
        value={moveTo}
        onChange={(e) => setMoveTo(e.target.value)}
        className="w-48"
      >
        {others.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name}
          </option>
        ))}
      </Select>
      <Button type="submit" aria-label={`Confirm delete ${status.name}`} loading={busy}>
        Delete status
      </Button>
      <Button variant="ghost" onClick={onCancel}>
        Cancel
      </Button>
    </form>
  );
}

/** "No colour" or one of the project colours (the same palette as a project's colour). */
function ColourSelect({ label, defaultValue }: { label: string; defaultValue: string | null }) {
  return (
    <Select aria-label={label} name="color" defaultValue={defaultValue ?? ''} className="w-36">
      <option value="">No colour</option>
      {PROJECT_COLORS.map((c) => (
        <option key={c.value} value={c.value}>
          {c.name}
        </option>
      ))}
    </Select>
  );
}

function AddStatus({
  busy,
  onAdd,
}: {
  busy: boolean;
  onAdd: (body: { name: string; kind: TaskStatusKind; color: string | null }) => void;
}) {
  const [name, setName] = useState('');
  const [kind, setKind] = useState<TaskStatusKind>('doing');
  const [color, setColor] = useState('');

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (!name.trim()) return;
    onAdd({ name, kind, color: color || null });
    setName('');
  }

  return (
    <form onSubmit={onSubmit} className="mt-4 flex flex-wrap items-end gap-3">
      <div className="min-w-48 flex-1">
        <Field label="New status">
          <Input value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />
        </Field>
      </div>
      <div className="w-48">
        <Field label="Behaves like">
          <Select value={kind} onChange={(e) => setKind(e.target.value as TaskStatusKind)}>
            {TASK_STATUS_KINDS.map((k) => (
              <option key={k} value={k}>
                {TASK_STATUS_KIND_LABEL[k]}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <div className="w-36">
        <Field label="Colour">
          <Select value={color} onChange={(e) => setColor(e.target.value)}>
            <option value="">No colour</option>
            {PROJECT_COLORS.map((c) => (
              <option key={c.value} value={c.value}>
                {c.name}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <Button type="submit" disabled={!name.trim()} loading={busy}>
        Add status
      </Button>
    </form>
  );
}
