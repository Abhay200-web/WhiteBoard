import { Button } from '@whiteboard/ui';
import { useEffect, useState } from 'react';

import { fetchFileBlob } from '../../lib/files';
import { saveBlob } from '../FilePreview';

/**
 * A Google Drive file on a board. Pictures show in the card; other files show their name and a
 * Download button. The bytes come through the Host, with the signed-in person's token.
 */
export function DriveBody({
  fileId,
  name,
  mimeType,
}: {
  fileId: string;
  name: string;
  mimeType: string;
}) {
  const isImage = mimeType.startsWith('image/');
  const path = `/drive/files/${fileId}/content`;
  const [url, setUrl] = useState<string>();
  const [failed, setFailed] = useState<string | null>(null);

  useEffect(() => {
    if (!isImage) return;
    const controller = new AbortController();
    let made: string | undefined;
    fetchFileBlob(path, controller.signal)
      .then((blob) => {
        made = URL.createObjectURL(blob);
        setUrl(made);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed('Could not load this picture from Drive');
      });
    return () => {
      controller.abort();
      if (made) URL.revokeObjectURL(made);
    };
  }, [isImage, path]);

  if (isImage) {
    if (url) return <img src={url} alt={name} className="h-full w-full object-contain" />;
    return (
      <p className="flex h-full w-full items-center justify-center px-3 text-center text-muted">
        {failed ?? 'Loading…'}
      </p>
    );
  }

  return (
    <div className="flex h-full w-full flex-col justify-center gap-1 px-3">
      <p className="truncate font-semibold">{name}</p>
      <p className="truncate text-[10.8px] text-muted">{mimeType}</p>
      <div>
        <Button
          variant="ghost"
          onClick={() =>
            fetchFileBlob(path)
              .then((blob) => saveBlob(blob, name))
              .catch(() => setFailed('Could not download this file from Drive'))
          }
        >
          Download
        </Button>
      </div>
      {failed && <p className="text-[10.8px] text-danger">{failed}</p>}
    </div>
  );
}
