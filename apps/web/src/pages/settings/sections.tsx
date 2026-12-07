import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  boardSettingsSchema,
  boardTemplateListSchema,
  updateProfileRequestSchema,
  type UpdateProfileRequest,
} from '@whiteboard/core';
import { Button, Card, Field, Input, Select, Spinner } from '@whiteboard/ui';
import { useState, type FormEvent, type ReactNode } from 'react';
import { Link } from 'react-router';

import { useAuth } from '../../auth/AuthProvider';
import { useHostInfo } from '../../auth/guards';
import { ChangePasswordForm } from '../../components/ChangePasswordForm';
import { FormError } from '../../components/AuthShell';
import { api, ApiError, errorText, getHostUrl } from '../../lib/api';
import { readTheme, saveTheme, type Theme } from '../../lib/theme';

const TEMPLATES = ['board-templates'];
const BOARD_SETTINGS = ['board-settings'];

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex justify-between gap-4 py-2 text-sm">
      <dt className="text-muted">{label}</dt>
      <dd className="text-right">{children}</dd>
    </div>
  );
}

/** My display name and sign-in email. A second person's email is refused by the Host. */
function EditProfileForm({ name, email }: { name: string; email: string }) {
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const save = useMutation({
    mutationFn: (body: UpdateProfileRequest) => api('/auth/me', { method: 'PATCH', body }),
    onSuccess: async () => {
      setSaved(true);
      await queryClient.invalidateQueries({ queryKey: ['me'] });
    },
  });

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaved(false);
    const form = new FormData(event.currentTarget);
    const parsed = updateProfileRequestSchema.safeParse({
      name: String(form.get('name') ?? ''),
      email: String(form.get('email') ?? ''),
    });
    if (!parsed.success) {
      const emailWrong = parsed.error.issues[0]?.path[0] === 'email';
      return setError(emailWrong ? 'Enter a valid email' : 'Name is required');
    }
    setError(null);
    save.mutate(parsed.data);
  }

  return (
    <form onSubmit={onSubmit} noValidate className="mt-4 flex flex-col gap-3">
      <Field label="Display name">
        <Input name="name" defaultValue={name} autoComplete="name" />
      </Field>
      <Field label="Email">
        <Input name="email" type="email" defaultValue={email} autoComplete="email" />
      </Field>
      <FormError message={error ?? (save.error instanceof ApiError ? save.error.message : null)} />
      {saved && !error && <p className="text-sm text-success">Profile saved.</p>}
      <Button type="submit" variant="secondary" loading={save.isPending} className="self-start">
        Save profile
      </Button>
    </form>
  );
}

/** The template a new board starts from. Each choice saves at once. */
function NewBoardsCard() {
  const queryClient = useQueryClient();
  const templates = useQuery({
    queryKey: TEMPLATES,
    queryFn: () => api('/board-templates', { schema: boardTemplateListSchema }),
  });
  const settings = useQuery({
    queryKey: BOARD_SETTINGS,
    queryFn: () => api('/me/board-settings', { schema: boardSettingsSchema }),
  });
  const save = useMutation({
    mutationFn: (defaultTemplateId: string | null) =>
      api('/me/board-settings', {
        method: 'PUT',
        body: { defaultTemplateId },
        schema: boardSettingsSchema,
      }),
    onSuccess: (saved) => queryClient.setQueryData(BOARD_SETTINGS, saved),
  });

  if (!settings.data || !templates.data) return <Spinner />;
  return (
    <Card>
      <h2 className="font-semibold">New boards</h2>
      <p className="mt-1 text-sm text-muted">
        The template a new board starts from. You can still pick another one each time.
      </p>
      <div className="mt-4">
        <Field label="Start new boards as">
          <Select
            value={settings.data.defaultTemplateId ?? ''}
            disabled={save.isPending}
            onChange={(e) => save.mutate(e.target.value || null)}
          >
            <option value="">Blank board</option>
            {templates.data.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <div className="mt-2">
        <FormError message={errorText(save.error)} />
      </div>
    </Card>
  );
}

/** Light (the default), dark or the system's choice, kept on this PC or browser only. */
export function AppearanceCard() {
  const [theme, setTheme] = useState(readTheme);
  return (
    <Card>
      <h2 className="font-semibold">Appearance</h2>
      <p className="mt-1 text-sm text-muted">Saved on this computer only.</p>
      <div className="mt-3">
        <Field label="Theme">
          <Select
            value={theme}
            onChange={(e) => {
              const next = e.target.value as Theme;
              saveTheme(next);
              setTheme(next);
            }}
          >
            <option value="light">Light</option>
            <option value="dark">Dark</option>
            <option value="system">Match system</option>
          </Select>
        </Field>
      </div>
    </Card>
  );
}

export function AccountSection() {
  const { user } = useAuth();
  if (!user) return null;
  return (
    <div className="flex max-w-md flex-col gap-6">
      <Card>
        <h2 className="font-semibold">Profile</h2>
        <dl className="mt-2 divide-y divide-line">
          <Row label="Role">
            <span className="capitalize">{user.role}</span>
          </Row>
        </dl>
        <EditProfileForm name={user.name} email={user.email} />
      </Card>
      <AppearanceCard />
      <NewBoardsCard />
      <Card>
        <h2 className="mb-4 font-semibold">Change password</h2>
        <ChangePasswordForm />
      </Card>
    </div>
  );
}

export function ConnectionSection() {
  const host = useHostInfo();
  return (
    <Card className="max-w-md">
      <h2 className="font-semibold">Connection</h2>
      <dl className="mt-2 divide-y divide-line">
        <Row label="Host">{getHostUrl() || window.location.origin}</Row>
        <Row label="Workspace">{host.data?.workspaceName ?? '-'}</Row>
        <Row label="Host version">{host.data?.serverVersion ?? '-'}</Row>
        <Row label="Status">
          {host.isError ? (
            <span className="text-danger">Unreachable</span>
          ) : host.isPending ? (
            'Checking...'
          ) : (
            <span className="text-success">Connected</span>
          )}
        </Row>
      </dl>
      <Link to="/connect" className="mt-4 inline-block text-sm text-accent underline">
        Connect to a different Host
      </Link>
    </Card>
  );
}
