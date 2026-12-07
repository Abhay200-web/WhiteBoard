import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  personListSchema,
  projectDetailSchema,
  type ProjectDetail,
  type ProjectMemberRole,
} from '@whiteboard/core';
import { Button, Card, Field, Input, Select } from '@whiteboard/ui';
import { useState, type FormEvent } from 'react';

import { FormError } from '../../components/AuthShell';
import { api, ApiError } from '../../lib/api';
import { ROLE_LABEL } from './format';

/** Adding someone, or bringing back someone removed earlier (`restore`). */
type AddBody = {
  userId: string;
  role: ProjectMemberRole;
  restore: boolean;
  expiresAt?: number;
};

function AddMember({ project }: { project: ProjectDetail }) {
  const queryClient = useQueryClient();
  const [userId, setUserId] = useState('');
  const [role, setRole] = useState<ProjectMemberRole>('artist');
  const [until, setUntil] = useState('');
  const people = useQuery({
    queryKey: ['people'],
    queryFn: () => api('/people', { schema: personListSchema }),
  });
  const removed = useQuery({
    queryKey: ['removed-people', project.id],
    queryFn: () => api(`/projects/${project.id}/removed-people`, { schema: personListSchema }),
  });
  const add = useMutation({
    mutationFn: ({ restore, ...body }: AddBody) =>
      api(`/projects/${project.id}/members${restore ? '/restore' : ''}`, {
        method: 'POST',
        body,
        schema: projectDetailSchema,
      }),
    onSuccess: async () => {
      setUserId('');
      setUntil('');
      await queryClient.invalidateQueries({ queryKey: ['project', project.id] });
      await queryClient.invalidateQueries({ queryKey: ['projects'] });
      await queryClient.invalidateQueries({ queryKey: ['people'] });
      await queryClient.invalidateQueries({ queryKey: ['removed-people', project.id] });
    },
  });

  const onProject = new Set(project.members.map((m) => m.userId));
  const candidates = (people.data ?? []).filter((p) => !onProject.has(p.id));
  const returning = removed.data ?? [];
  const picked = [...candidates, ...returning].find((p) => p.id === userId);
  const restore = returning.some((p) => p.id === userId);
  // Freelancers (guests) can only be artists; one who comes back needs a new end date.
  const effectiveRole: ProjectMemberRole = picked?.role === 'guest' ? 'artist' : role;
  const needsDate = restore && picked?.role === 'guest';

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (!userId || (needsDate && !until)) return;
    add.mutate({
      userId,
      role: effectiveRole,
      restore,
      ...(needsDate && { expiresAt: new Date(`${until}T23:59:59`).getTime() }),
    });
  }

  return (
    <form onSubmit={onSubmit} className="mt-4 flex flex-wrap items-end gap-3">
      <div className="min-w-48 flex-1">
        <Field label="Add a person">
          <Select value={userId} onChange={(e) => setUserId(e.target.value)}>
            <option value="">Choose...</option>
            {candidates.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({p.role === 'guest' ? 'freelancer' : p.role})
              </option>
            ))}
            {returning.length > 0 && (
              <optgroup label="Removed earlier">
                {returning.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} · {p.email} ({p.role === 'guest' ? 'freelancer' : p.role})
                  </option>
                ))}
              </optgroup>
            )}
          </Select>
        </Field>
      </div>
      {needsDate && (
        <div className="w-44">
          <Field label="Access until">
            <Input
              type="date"
              required
              min={new Date().toISOString().slice(0, 10)}
              value={until}
              onChange={(e) => setUntil(e.target.value)}
            />
          </Field>
        </div>
      )}
      <div className="w-36">
        <Field label="Project role">
          <Select
            value={effectiveRole}
            disabled={picked?.role === 'guest'}
            onChange={(e) => setRole(e.target.value as ProjectMemberRole)}
          >
            <option value="artist">{ROLE_LABEL.artist}</option>
            <option value="manager">{ROLE_LABEL.manager}</option>
          </Select>
        </Field>
      </div>
      <Button type="submit" disabled={!userId || (needsDate && !until)} loading={add.isPending}>
        {restore ? 'Bring back' : 'Add to project'}
      </Button>
      <FormError message={add.error instanceof ApiError ? add.error.message : null} />
    </form>
  );
}

export function ProjectMembersCard({
  project,
  canManage,
}: {
  project: ProjectDetail;
  canManage: boolean;
}) {
  const queryClient = useQueryClient();
  const remove = useMutation({
    mutationFn: (userId: string) =>
      api(`/projects/${project.id}/members/${userId}`, { method: 'DELETE' }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['project', project.id] });
      await queryClient.invalidateQueries({ queryKey: ['projects'] });
    },
  });

  return (
    <Card>
      <h2 className="font-semibold">People</h2>
      <ul aria-label="Project members" className="mt-2 divide-y divide-line">
        {project.members.map((m) => (
          <li key={m.userId} className="flex items-center justify-between gap-3 py-2 text-sm">
            <span>
              <span className="font-medium">{m.name}</span>
              <span className="text-muted"> · {m.email}</span>
            </span>
            <span className="flex items-center gap-2">
              <span className="text-muted">{ROLE_LABEL[m.role]}</span>
              {canManage && (
                <Button
                  variant="ghost"
                  aria-label={`Remove ${m.name}`}
                  loading={remove.isPending && remove.variables === m.userId}
                  onClick={() => remove.mutate(m.userId)}
                >
                  Remove
                </Button>
              )}
            </span>
          </li>
        ))}
      </ul>
      <FormError message={remove.error instanceof ApiError ? remove.error.message : null} />
      {canManage && <AddMember project={project} />}
    </Card>
  );
}
