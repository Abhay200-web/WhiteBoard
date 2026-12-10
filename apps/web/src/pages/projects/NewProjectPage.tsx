import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { boardTemplateListSchema, projectDetailSchema, type FileInfo } from '@whiteboard/core';
import type { RichTextDoc } from '@whiteboard/editor';
import { Button, Card, Field, FileUploader, Select } from '@whiteboard/ui';
import { useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate } from 'react-router';

import { useAuth } from '../../auth/AuthProvider';
import { FormError } from '../../components/AuthShell';
import { api, ApiError } from '../../lib/api';
import { uploadFile } from '../../lib/files';
import { formatFileSize } from './format';
import {
  ProjectDetailsFields,
  ProjectLookFields,
  ProjectTextFields,
  readProjectForm,
} from './ProjectForm';

/** Create-project flow: name, client, dates, brief, instructions and reference files. */
export function NewProjectPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [brief, setBrief] = useState<RichTextDoc | null>(null);
  const [instructions, setInstructions] = useState<RichTextDoc | null>(null);
  const [uploaded, setUploaded] = useState<FileInfo[]>([]);
  const [error, setError] = useState<string | null>(null);

  const create = useMutation({
    mutationFn: async (body: unknown) => {
      const project = await api('/projects', {
        method: 'POST',
        body,
        schema: projectDetailSchema,
      });
      // The project exists now; attach the files best-effort so a failed one never blocks it.
      await Promise.allSettled(
        uploaded.map((file) =>
          api(`/projects/${project.id}/files`, {
            method: 'POST',
            body: { fileId: file.id, kind: 'reference' },
          }),
        ),
      );
      return project;
    },
    onSuccess: async (project) => {
      await queryClient.invalidateQueries({ queryKey: ['projects'] });
      void navigate(`/projects/${project.id}`);
    },
  });

  const [templateId, setTemplateId] = useState('');
  const templates = useQuery({
    queryKey: ['board-templates'],
    queryFn: () => api('/board-templates', { schema: boardTemplateListSchema }),
  });

  if (user?.role === 'guest') return <Navigate to="/projects" replace />;

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = readProjectForm(event.currentTarget, brief, instructions);
    if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? 'Check the form');
    setError(null);
    create.mutate({ ...parsed.data, ...(templateId && { templateId }) });
  }

  return (
    <div className="mx-auto w-full max-w-2xl">
      <Link to="/projects" className="text-muted hover:text-text">
        ← Back to projects
      </Link>
      <h1 className="mt-2 font-serif text-[19.8px] font-semibold">New project</h1>
      <form onSubmit={onSubmit} noValidate className="mt-6 flex flex-col gap-6">
        <Card className="flex flex-col gap-4">
          <ProjectDetailsFields />
        </Card>

        <Card className="flex flex-col gap-4">
          <ProjectLookFields />
        </Card>

        <Card className="flex flex-col gap-4">
          <ProjectTextFields onBrief={setBrief} onInstructions={setInstructions} />
        </Card>

        <Card className="flex flex-col gap-4">
          <Field label="Main board starts as">
            <Select value={templateId} onChange={(e) => setTemplateId(e.target.value)}>
              <option value="">Blank board</option>
              {templates.data?.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </Select>
          </Field>
        </Card>

        <Card>
          <h2 className="mb-3 font-medium">Reference files</h2>
          <FileUploader
            upload={uploadFile}
            onUploaded={(info) => setUploaded((all) => [...all, info])}
          />
          {uploaded.length > 0 && (
            <ul aria-label="Files to attach" className="mt-3 text-muted">
              {uploaded.map((f) => (
                <li key={f.id}>
                  {f.name} ({formatFileSize(f.size)})
                </li>
              ))}
            </ul>
          )}
        </Card>

        <FormError
          message={error ?? (create.error instanceof ApiError ? create.error.message : null)}
        />
        <div className="flex gap-2">
          <Button type="submit" loading={create.isPending}>
            Create project
          </Button>
          <Link
            to="/projects"
            className="inline-flex h-9 items-center rounded-md px-4 hover:bg-surface-2"
          >
            Cancel
          </Link>
        </div>
      </form>
    </div>
  );
}
