import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiErrorSchema, updateManifestSchema, type UpdateManifest } from '@whiteboard/core';
import { Button, Card, Field, Input } from '@whiteboard/ui';
import { useState, type FormEvent } from 'react';

import { FormError } from '../../components/AuthShell';
import { api, ApiError, getHostUrl, getToken, setToken, errorText } from '../../lib/api';

/**
 * The installer the desktop apps get from this Host (C4.3). The owner uploads the Windows
 * installer of a release once; the update banner then offers it to every other PC.
 */
export function UpdateCard() {
  const queryClient = useQueryClient();
  const offer = useQuery({
    queryKey: ['host-update'],
    queryFn: () => api('/host/update', { schema: updateManifestSchema }),
    retry: false,
  });

  const publish = useMutation({
    mutationFn: ({ file, version }: { file: File; version: string }) =>
      uploadInstaller(file, version),
    onSuccess: (manifest) => queryClient.setQueryData(['host-update'], manifest),
  });
  const remove = useMutation({
    mutationFn: () => api('/host/update', { method: 'DELETE' }),
    onSuccess: () => queryClient.setQueryData(['host-update'], null),
  });

  return (
    <Card>
      <h2 className="font-semibold">Client update</h2>
      <p className="mt-1 text-sm text-muted">
        The Windows installer of the new release. Other PCs offer it when this Host runs that
        release. Upload it after you update this Host.
      </p>
      <Current manifest={offer.data ?? null} />
      <UploadForm
        busy={publish.isPending}
        onPublish={(file, version) => publish.mutate({ file, version })}
      />
      <FormError message={errorText(publish.error, remove.error)} />
      {offer.data && (
        <Button
          variant="ghost"
          className="mt-3"
          loading={remove.isPending}
          onClick={() => remove.mutate()}
        >
          Remove the installer
        </Button>
      )}
    </Card>
  );
}

function Current({ manifest }: { manifest: UpdateManifest | null }) {
  if (!manifest) {
    return <p className="mt-3 text-sm">No installer is published.</p>;
  }
  return (
    <p className="mt-3 text-sm">
      Published: version <strong>{manifest.version}</strong> (
      {(manifest.size / 1024 / 1024).toFixed(1)} MB), uploaded{' '}
      {new Date(manifest.uploadedAt).toLocaleDateString()}.
    </p>
  );
}

function UploadForm({
  busy,
  onPublish,
}: {
  busy: boolean;
  onPublish: (file: File, version: string) => void;
}) {
  const [version, setVersion] = useState('');
  const [file, setFile] = useState<File | null>(null);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (file) onPublish(file, version.trim());
  }

  return (
    <form onSubmit={onSubmit} className="mt-4 flex flex-col gap-3">
      <Field label="Release version" hint="For example 0.2.0">
        <Input
          value={version}
          onChange={(e) => setVersion(e.target.value)}
          placeholder="0.2.0"
          maxLength={20}
        />
      </Field>
      <Field label="Installer (.msi)">
        <input
          type="file"
          accept=".msi"
          aria-label="Installer (.msi)"
          onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          className="text-sm"
        />
      </Field>
      <Button type="submit" disabled={!file || !version.trim()} loading={busy}>
        Publish installer
      </Button>
    </form>
  );
}

/** Uploads the installer as the body of `POST /host/update?version=`. */
async function uploadInstaller(file: File, version: string): Promise<UpdateManifest> {
  const body = new FormData();
  body.append('file', file, file.name);
  const token = getToken();
  let res: Response;
  try {
    res = await fetch(`${getHostUrl()}/host/update?version=${encodeURIComponent(version)}`, {
      method: 'POST',
      headers: token ? { authorization: `Bearer ${token}` } : undefined,
      body,
    });
  } catch {
    throw new ApiError(0, 'unreachable', 'Cannot reach the Host. Check the connection.');
  }
  const json: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    if (res.status === 401 && token) setToken(null);
    const error = apiErrorSchema.safeParse(json);
    throw new ApiError(
      res.status,
      error.success ? error.data.error : 'http_error',
      error.success ? error.data.message : `Upload failed (${res.status})`,
    );
  }
  return updateManifestSchema.parse(json);
}
