import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { driveConnectionSchema, driveTestSchema } from '@whiteboard/core';
import { Button, Card } from '@whiteboard/ui';
import { useState, type ChangeEvent } from 'react';

import { FormError } from '../../components/AuthShell';
import { api, errorText } from '../../lib/api';

/**
 * Google Drive, owner only: the service account key file, a connection test, and removing the key.
 * The key is read in the browser and sent to the Host; the Host keeps it and never shows it again.
 */
export function DriveCard() {
  const queryClient = useQueryClient();
  const [fileError, setFileError] = useState<string | null>(null);
  const [tested, setTested] = useState<string | null>(null);
  const status = useQuery({
    queryKey: ['drive'],
    queryFn: () => api('/host/drive', { schema: driveConnectionSchema }),
  });
  const save = useMutation({
    mutationFn: (key: unknown) =>
      api('/host/drive/key', { method: 'PUT', body: key, schema: driveConnectionSchema }),
    onSuccess: (next) => {
      queryClient.setQueryData(['drive'], next);
      setTested(null);
    },
  });
  const remove = useMutation({
    mutationFn: () => api('/host/drive/key', { method: 'DELETE', schema: driveConnectionSchema }),
    onSuccess: (next) => {
      queryClient.setQueryData(['drive'], next);
      setTested(null);
    },
  });
  const test = useMutation({
    mutationFn: () => api('/host/drive/test', { method: 'POST', schema: driveTestSchema }),
    onSuccess: (result) =>
      setTested(
        result.sharedItems === 0
          ? 'Connected, but no folder is shared with this account yet.'
          : `Connected: ${result.sharedItems} item${result.sharedItems === 1 ? '' : 's'} shared with this account.`,
      ),
  });

  async function onFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setFileError(null);
    let key: unknown;
    try {
      key = JSON.parse(await file.text());
    } catch {
      setFileError('That file is not a JSON key file from Google');
      return;
    }
    save.mutate(key);
  }

  const connected = status.data?.connected === true;

  return (
    <Card className="max-w-xl">
      <h2 className="font-semibold">Google Drive</h2>
      {status.data && connected && (
        <p className="mt-2 text-sm">
          Connected as <span className="font-mono">{status.data.serviceAccountEmail}</span>. Share
          the company&rsquo;s Drive folders with this address, and everyone in the app will see
          them.
        </p>
      )}
      {status.data && !connected && (
        <p className="mt-2 text-sm text-muted">
          Not connected yet. In Google Cloud, create a service account and download its JSON key
          file, then choose that file here.
        </p>
      )}
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <label className="text-sm">
          <span className="sr-only">Service account key file</span>
          <input
            type="file"
            accept=".json,application/json"
            aria-label="Service account key file"
            onChange={onFile}
            disabled={save.isPending}
            className="text-sm"
          />
        </label>
        {connected && (
          <>
            <Button variant="secondary" loading={test.isPending} onClick={() => test.mutate()}>
              Test connection
            </Button>
            <Button variant="ghost" loading={remove.isPending} onClick={() => remove.mutate()}>
              Remove key
            </Button>
          </>
        )}
      </div>
      {tested && <p className="mt-3 text-sm">{tested}</p>}
      <FormError
        message={fileError ?? errorText(status.error, save.error, remove.error, test.error)}
      />
    </Card>
  );
}
