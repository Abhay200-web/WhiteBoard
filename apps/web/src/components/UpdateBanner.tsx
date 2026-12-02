import { useMutation, useQuery } from '@tanstack/react-query';
import { updateManifestSchema, type UpdateManifest } from '@whiteboard/core';
import { Button } from '@whiteboard/ui';

import { useHostInfo } from '../auth/guards';
import { api, getHostUrl } from '../lib/api';
import { desktopBridge, desktopErrorText } from '../lib/desktop';
import { APP_VERSION, isCompatibleRelease } from '../lib/version';

/**
 * Shown when this copy of the app is a different release from the Host. When the owner has
 * uploaded the Host's installer for that release, the desktop app can install it here; a browser
 * gets the download link.
 */
export function UpdateBanner() {
  const info = useHostInfo();
  const hostVersion = info.data?.serverVersion;
  const mismatch = Boolean(hostVersion) && !isCompatibleRelease(hostVersion!);
  const offer = useQuery({
    queryKey: ['host-update'],
    queryFn: () => api('/host/update', { schema: updateManifestSchema }),
    enabled: mismatch,
    retry: false,
  });
  if (!hostVersion || !mismatch) return null;
  const update = offer.data?.version === hostVersion ? offer.data : null;
  return (
    <div role="alert" className="bg-accent px-4 py-1.5 text-center text-sm text-accent-fg">
      Update needed: this app is version {APP_VERSION} but the Host runs {hostVersion}.{' '}
      {update ? (
        <InstallOffer update={update} />
      ) : (
        'Reload the page. If the message stays, install the same version as the Host.'
      )}
    </div>
  );
}

function InstallOffer({ update }: { update: UpdateManifest }) {
  const bridge = desktopBridge();
  const install = useMutation({
    mutationFn: async () => {
      const res = await fetch(`${getHostUrl()}/host/update/file`);
      if (!res.ok) throw new Error('The Host did not send its installer.');
      const bytes = await res.arrayBuffer();
      const digest = await crypto.subtle.digest('SHA-256', bytes);
      const hex = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join(
        '',
      );
      if (hex !== update.sha256) {
        throw new Error("The download does not match the Host's installer. Try again.");
      }
      await bridge!.installUpdate(bytes, update.version, update.sha256).catch((err: unknown) => {
        throw new Error(desktopErrorText(err), { cause: err });
      });
    },
  });

  if (!bridge) {
    return (
      <a href={`${getHostUrl()}/host/update/file`} className="font-medium underline">
        Download version {update.version} from the Host
      </a>
    );
  }
  return (
    <>
      <Button variant="secondary" onClick={() => install.mutate()} loading={install.isPending}>
        Install version {update.version}
      </Button>
      {install.error && <span className="ml-2">{install.error.message}</span>}
    </>
  );
}
