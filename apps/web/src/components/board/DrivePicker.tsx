import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { driveItemListSchema, driveItemSchema, type DriveItem } from '@whiteboard/core';
import { Button, Modal } from '@whiteboard/ui';
import { useState, type ChangeEvent } from 'react';

import { api, errorText } from '../../lib/api';
import { uploadToDrive } from '../../lib/files';
import { formatBytes } from '../../pages/settings/HostSection';

const FOLDER = 'application/vnd.google-apps.folder';
/** Google Docs, Sheets and the like: they have no file to show, so they are listed but not added. */
const isGoogleNative = (item: DriveItem) =>
  item.mimeType.startsWith('application/vnd.google-apps.') && item.mimeType !== FOLDER;

/**
 * Browse the folders shared with the Host's Drive account, and add a file to the board. The card
 * keeps a link to the file; the bytes stay in Drive and the Host streams them when they are shown.
 */
export function DrivePicker({
  onPick,
  onClose,
}: {
  onPick: (item: DriveItem) => void;
  onClose: () => void;
}) {
  const [path, setPath] = useState<{ id: string | null; name: string }[]>([
    { id: null, name: 'Shared with you' },
  ]);
  const here = path[path.length - 1]!;
  const queryClient = useQueryClient();
  const [newFolder, setNewFolder] = useState<string | null>(null);
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['drive-items', here.id] });
  const createFolder = useMutation({
    mutationFn: (name: string) =>
      api('/drive/folders', {
        method: 'POST',
        body: { parentId: here.id, name },
        schema: driveItemSchema,
      }),
    onSuccess: () => {
      setNewFolder(null);
      void refresh();
    },
  });
  const upload = useMutation({
    mutationFn: (file: File) =>
      uploadToDrive(here.id!, file, { onProgress: () => {}, signal: new AbortController().signal }),
    onSuccess: () => void refresh(),
  });
  function onFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file) upload.mutate(file);
  }
  const items = useQuery({
    queryKey: ['drive-items', here.id],
    queryFn: () =>
      api('/drive/items' + (here.id ? '?folderId=' + encodeURIComponent(here.id) : ''), {
        schema: driveItemListSchema,
      }),
  });

  return (
    <Modal title="Add from Google Drive" onClose={onClose}>
      <nav aria-label="Folder path" className="flex flex-wrap items-center gap-1 text-sm">
        {path.map((p, i) => (
          <span key={i} className="flex items-center gap-1">
            {i > 0 && <span className="text-muted">/</span>}
            <button
              type="button"
              className="text-accent hover:underline"
              onClick={() => setPath(path.slice(0, i + 1))}
            >
              {p.name}
            </button>
          </span>
        ))}
      </nav>

      {here.id !== null && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {newFolder === null ? (
            <Button variant="secondary" onClick={() => setNewFolder('')}>
              New folder
            </Button>
          ) : (
            <form
              className="flex items-center gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                if (newFolder.trim()) createFolder.mutate(newFolder.trim());
              }}
            >
              <input
                aria-label="New folder name"
                value={newFolder}
                onChange={(event) => setNewFolder(event.target.value)}
                className="rounded border border-line px-2 py-1 text-sm"
                autoFocus
              />
              <Button type="submit" loading={createFolder.isPending}>
                Create
              </Button>
            </form>
          )}
          <label className="text-sm">
            <span className="sr-only">Upload a file into this folder</span>
            <input
              type="file"
              aria-label="Upload a file into this folder"
              onChange={onFile}
              disabled={upload.isPending}
              className="text-sm"
            />
          </label>
        </div>
      )}
      {(createFolder.error || upload.error) && (
        <p role="alert" className="mt-2 text-sm text-danger">
          {errorText(createFolder.error, upload.error)}
        </p>
      )}
      {upload.isPending && <p className="mt-2 text-sm text-muted">Uploading…</p>}

      {items.isPending && <p className="mt-3 text-sm text-muted">Loading…</p>}
      {items.error && (
        <p role="alert" className="mt-3 text-sm text-danger">
          {errorText(items.error)}
        </p>
      )}
      {items.data && items.data.items.length === 0 && (
        <p className="mt-3 text-sm text-muted">Nothing in this folder.</p>
      )}
      {items.data && items.data.items.length > 0 && (
        <ul aria-label="Drive items" className="mt-3 flex max-h-96 flex-col gap-1 overflow-y-auto">
          {items.data.items.map((item) => (
            <li
              key={item.id}
              className="flex items-center gap-3 rounded px-2 py-1.5 hover:bg-surface-2"
            >
              {item.mimeType === FOLDER ? (
                <button
                  type="button"
                  className="flex-1 truncate text-left font-medium"
                  onClick={() => setPath([...path, { id: item.id, name: item.name }])}
                >
                  {item.name}
                </button>
              ) : (
                <span className="flex-1 truncate">{item.name}</span>
              )}
              {item.mimeType !== FOLDER && (
                <span className="text-xs text-muted">
                  {isGoogleNative(item)
                    ? 'Open in Drive'
                    : item.size !== null
                      ? formatBytes(item.size)
                      : ''}
                </span>
              )}
              {item.mimeType !== FOLDER && !isGoogleNative(item) && (
                <Button variant="secondary" onClick={() => onPick(item)}>
                  Add
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}
