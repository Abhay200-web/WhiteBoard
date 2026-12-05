import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Person, ProjectDetail, SessionUser } from '@whiteboard/core';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { mockHost, OWNER, renderApp } from '../../test/render';
import { server } from '../../test/setup';

const MEMBER: SessionUser = {
  ...OWNER,
  id: 'u2',
  email: 'mia@studio.test',
  name: 'Mia',
  role: 'member',
};
const GUEST: SessionUser = {
  ...OWNER,
  id: 'u3',
  email: 'fred@free.test',
  name: 'Fred',
  role: 'guest',
};

const DEADLINE = new Date('2027-03-01T12:00:00').getTime();

// A string body, not a Blob: msw cannot send jsdom's Blob as a response on Node 22.
const IMAGE = { 'content-type': 'image/png' };

const summary = (over: Record<string, unknown> = {}) => ({
  id: 'p1',
  name: 'Logo for Client X',
  clientName: 'Client X',
  status: 'draft',
  startDate: null,
  deadline: DEADLINE,
  budget: null,
  color: null,
  coverFileId: null,
  coverX: 50,
  coverY: 50,
  createdBy: 'u2',
  createdAt: 1,
  memberCount: 1,
  myRole: 'manager',
  ...over,
});

const detail = (over: Record<string, unknown> = {}): ProjectDetail =>
  ({
    ...summary(),
    brief: {
      type: 'doc',
      content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Make it bold' }] }],
    },
    instructions: null,
    members: [{ userId: 'u2', name: 'Mia', email: 'mia@studio.test', role: 'manager' }],
    ...over,
  }) as ProjectDetail;

beforeEach(() => {
  URL.createObjectURL = vi.fn(() => 'blob:test');
  URL.revokeObjectURL = vi.fn();
  // Project pages also show the Tasks section; its own tests live in tasks/tasks.test.tsx.
  server.use(
    http.get('*/projects/p1/statuses', () => HttpResponse.json([])),
    http.get('*/projects/p1/tasks', () => HttpResponse.json([])),
  );
});

describe('projects list', () => {
  it('shows my projects and a New project button for staff', async () => {
    mockHost({}, MEMBER);
    server.use(
      http.get('*/projects', () =>
        HttpResponse.json([
          summary(),
          summary({ id: 'p2', name: 'Packaging', myRole: 'artist', memberCount: 3 }),
        ]),
      ),
    );
    renderApp('/projects', 'tok');
    const list = await screen.findByRole('list', { name: 'Projects' });
    expect(within(list).getByText('Logo for Client X')).toBeInTheDocument();
    expect(within(list).getByText('3 people')).toBeInTheDocument();
    expect(within(list).getByText('You: Artist')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'New project' })).toHaveAttribute(
      'href',
      '/projects/new',
    );
  });

  it('switches to a compact list and remembers the choice', async () => {
    mockHost({}, MEMBER);
    server.use(
      http.get('*/projects', () =>
        HttpResponse.json([
          summary(),
          summary({ id: 'p2', name: 'Packaging', myRole: 'artist', memberCount: 3 }),
        ]),
      ),
    );
    const user = userEvent.setup();
    const { unmount } = renderApp('/projects', 'tok');
    await screen.findByRole('list', { name: 'Projects' });
    expect(screen.getByRole('button', { name: 'Grid' })).toHaveAttribute('aria-pressed', 'true');
    await user.click(screen.getByRole('button', { name: 'List' }));
    expect(screen.getByRole('button', { name: 'List' })).toHaveAttribute('aria-pressed', 'true');
    const list = screen.getByRole('list', { name: 'Projects' });
    expect(within(list).getByText('Packaging')).toBeInTheDocument();
    expect(within(list).getByText('3 people')).toBeInTheDocument();
    expect(localStorage.getItem('projects.view')).toBe('list');
    unmount();

    renderApp('/projects', 'tok');
    await screen.findByRole('list', { name: 'Projects' });
    expect(screen.getByRole('button', { name: 'List' })).toHaveAttribute('aria-pressed', 'true');
    localStorage.removeItem('projects.view');
  });

  it('shows an empty message and no create button for freelancers', async () => {
    mockHost({}, GUEST);
    server.use(http.get('*/projects', () => HttpResponse.json([])));
    renderApp('/projects', 'tok');
    expect(await screen.findByText(/You are not on any project yet/)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'New project' })).not.toBeInTheDocument();
  });

  it('sends freelancers away from the create page', async () => {
    mockHost({}, GUEST);
    server.use(http.get('*/projects', () => HttpResponse.json([])));
    const { router } = renderApp('/projects/new', 'tok');
    await screen.findByText(/You are not on any project yet/);
    expect(router.state.location.pathname).toBe('/projects');
  });
});

describe('create project', () => {
  it('creates a project with a brief and dates, attaches uploaded files and opens it', async () => {
    mockHost({}, MEMBER);
    let created: Record<string, unknown> | null = null;
    let attached: unknown = null;
    server.use(
      // `*` also matches slashes, so the more specific URL must be registered first.
      http.post('*/projects/p1/files', async ({ request }) => {
        attached = await request.json();
        return HttpResponse.json([], { status: 201 });
      }),
      http.post('*/files', () =>
        HttpResponse.json(
          {
            id: 'f1',
            name: 'ref.png',
            mimeType: 'image/png',
            size: 2048,
            sha256: 'a'.repeat(64),
            hasThumbnail: false,
            uploadedBy: 'u2',
            createdAt: 1,
          },
          { status: 201 },
        ),
      ),
      http.post('*/projects', async ({ request }) => {
        created = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json(detail({ status: 'draft' }), { status: 201 });
      }),
      http.get('*/projects/p1', () => HttpResponse.json(detail())),
      http.get('*/projects/p1/files', () => HttpResponse.json([])),
      http.get('*/people', () => HttpResponse.json([])),
      http.get('*/projects', () => HttpResponse.json([])),
    );
    const user = userEvent.setup();
    const { router } = renderApp('/projects/new', 'tok');

    await user.type(await screen.findByLabelText('Project name'), 'Logo for Client X');
    await user.type(screen.getByLabelText('Client (optional)'), 'Client X');
    await user.type(screen.getByLabelText('Deadline'), '2027-03-01');
    await user.click(screen.getByRole('textbox', { name: 'Brief' }));
    await user.keyboard('Make it bold');
    await user.upload(
      screen.getByLabelText(/Choose files/),
      new File(['x'.repeat(2048)], 'ref.png', { type: 'image/png' }),
    );
    expect(await screen.findByRole('list', { name: 'Files to attach' })).toHaveTextContent(
      'ref.png',
    );

    await user.click(screen.getByRole('button', { name: 'Create project' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/projects/p1'));

    expect(created).toMatchObject({
      name: 'Logo for Client X',
      clientName: 'Client X',
      instructions: null,
      deadline: new Date('2027-03-01T23:59:59').getTime(),
    });
    expect(JSON.stringify((created as unknown as { brief: unknown }).brief)).toContain(
      'Make it bold',
    );
    expect(attached).toEqual({ fileId: 'f1', kind: 'reference' });
    expect(await screen.findByRole('heading', { name: 'Logo for Client X' })).toBeInTheDocument();
  });

  it('needs a name and valid dates before calling the Host', async () => {
    mockHost({}, MEMBER);
    const user = userEvent.setup();
    renderApp('/projects/new', 'tok');
    await user.click(await screen.findByRole('button', { name: 'Create project' }));
    expect(await screen.findByText('Name is required')).toBeInTheDocument();

    await user.type(screen.getByLabelText('Project name'), 'X');
    await user.type(screen.getByLabelText('Start date'), '2027-05-01');
    await user.type(screen.getByLabelText('Deadline'), '2027-04-01');
    await user.click(screen.getByRole('button', { name: 'Create project' }));
    expect(
      await screen.findByText('The deadline cannot be before the start date'),
    ).toBeInTheDocument();
  });

  it('shows the Host error when creating fails', async () => {
    mockHost({}, MEMBER);
    server.use(
      http.post('*/projects', () =>
        HttpResponse.json(
          { error: 'forbidden', message: 'You do not have access to this' },
          { status: 403 },
        ),
      ),
    );
    const user = userEvent.setup();
    renderApp('/projects/new', 'tok');
    await user.type(await screen.findByLabelText('Project name'), 'X');
    await user.click(screen.getByRole('button', { name: 'Create project' }));
    expect(await screen.findByText('You do not have access to this')).toBeInTheDocument();
  });
});

describe('project overview', () => {
  const PEOPLE: Person[] = [
    { id: 'u2', name: 'Mia', email: 'mia@studio.test', role: 'member' },
    { id: 'u3', name: 'Fred', email: 'fred@free.test', role: 'guest' },
  ];

  function mockProject(project: ProjectDetail, files: unknown[] = []) {
    server.use(
      http.get('*/projects/p1', () => HttpResponse.json(project)),
      http.get('*/projects/p1/files', () => HttpResponse.json(files)),
      http.get('*/people', () => HttpResponse.json(PEOPLE)),
    );
  }

  it('shows details, the brief, people and status controls to the manager', async () => {
    mockHost({}, MEMBER);
    mockProject(detail());
    renderApp('/projects/p1', 'tok');
    expect(await screen.findByRole('heading', { name: 'Logo for Client X' })).toBeInTheDocument();
    expect(screen.getByLabelText('Project status')).toHaveTextContent('Draft');
    expect(screen.getByText('Make it bold')).toBeInTheDocument();
    expect(
      screen.getByText(
        new Date(DEADLINE).toLocaleDateString(undefined, {
          year: 'numeric',
          month: 'short',
          day: 'numeric',
        }),
      ),
    ).toBeInTheDocument();
    const members = screen.getByRole('list', { name: 'Project members' });
    expect(within(members).getByText('Mia')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Mark as active' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Mark as delivered' })).not.toBeInTheDocument();
  });

  it('changes the status', async () => {
    mockHost({}, MEMBER);
    let current = detail();
    server.use(
      http.get('*/projects/p1', () => HttpResponse.json(current)),
      http.get('*/projects/p1/files', () => HttpResponse.json([])),
      http.get('*/people', () => HttpResponse.json([])),
      http.get('*/projects', () => HttpResponse.json([])),
      http.post('*/projects/p1/status', async ({ request }) => {
        const { status } = (await request.json()) as { status: string };
        current = detail({ status });
        return HttpResponse.json(current);
      }),
    );
    const user = userEvent.setup();
    renderApp('/projects/p1', 'tok');
    await user.click(await screen.findByRole('button', { name: 'Mark as active' }));
    await waitFor(() =>
      expect(screen.getByLabelText('Project status')).toHaveTextContent('Active'),
    );
    expect(screen.getByRole('button', { name: 'Send to review' })).toBeInTheDocument();
  });

  it('edits the project details from a prefilled dialog', async () => {
    mockHost({}, MEMBER);
    let current = detail();
    let sent: Record<string, unknown> | null = null;
    server.use(
      http.get('*/projects/p1', () => HttpResponse.json(current)),
      http.get('*/projects/p1/files', () => HttpResponse.json([])),
      http.get('*/people', () => HttpResponse.json([])),
      http.get('*/projects', () => HttpResponse.json([])),
      http.patch('*/projects/p1', async ({ request }) => {
        sent = (await request.json()) as Record<string, unknown>;
        current = detail({ name: sent.name, clientName: sent.clientName });
        return HttpResponse.json(current);
      }),
    );
    const user = userEvent.setup();
    renderApp('/projects/p1', 'tok');
    await user.click(await screen.findByRole('button', { name: 'Edit project' }));
    const dialog = screen.getByRole('dialog', { name: 'Edit project' });
    const name = within(dialog).getByLabelText('Project name');
    expect(name).toHaveValue('Logo for Client X');
    expect(within(dialog).getByLabelText('Deadline')).toHaveValue('2027-03-01');
    expect(within(dialog).getByRole('textbox', { name: 'Brief' })).toHaveTextContent(
      'Make it bold',
    );

    await user.clear(name);
    await user.type(name, 'Logo v2');
    await user.clear(within(dialog).getByLabelText('Client (optional)'));
    await user.click(within(dialog).getByRole('button', { name: 'Save changes' }));

    expect(await screen.findByRole('heading', { name: 'Logo v2' })).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(sent).toMatchObject({
      name: 'Logo v2',
      clientName: null,
      deadline: new Date('2027-03-01T23:59:59').getTime(),
    });
    expect(JSON.stringify((sent as unknown as { brief: unknown }).brief)).toContain('Make it bold');
  });

  it('keeps the edit dialog open and shows the Host error when saving fails', async () => {
    mockHost({}, MEMBER);
    mockProject(detail());
    server.use(
      http.patch('*/projects/p1', () =>
        HttpResponse.json(
          { error: 'forbidden', message: 'Only a project manager can do this' },
          { status: 403 },
        ),
      ),
    );
    const user = userEvent.setup();
    renderApp('/projects/p1', 'tok');
    await user.click(await screen.findByRole('button', { name: 'Edit project' }));
    const dialog = screen.getByRole('dialog', { name: 'Edit project' });
    await user.click(within(dialog).getByRole('button', { name: 'Save changes' }));
    expect(
      await within(dialog).findByText('Only a project manager can do this'),
    ).toBeInTheDocument();
  });

  it('adds a person (freelancers can only be artists) and removes one', async () => {
    mockHost({}, MEMBER);
    let current = detail();
    let added: unknown = null;
    server.use(
      http.get('*/projects/p1', () => HttpResponse.json(current)),
      http.get('*/projects/p1/files', () => HttpResponse.json([])),
      http.get('*/people', () => HttpResponse.json(PEOPLE)),
      http.get('*/projects', () => HttpResponse.json([])),
      http.post('*/projects/p1/members', async ({ request }) => {
        added = await request.json();
        current = detail({
          members: [
            ...current.members,
            { userId: 'u3', name: 'Fred', email: 'fred@free.test', role: 'artist' },
          ],
        });
        return HttpResponse.json(current, { status: 201 });
      }),
      http.delete('*/projects/p1/members/u3', () => {
        current = detail();
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const user = userEvent.setup();
    renderApp('/projects/p1', 'tok');
    await screen.findByRole('option', { name: /Fred/ });
    await user.selectOptions(screen.getByLabelText('Add a person'), 'u3');
    expect(screen.getByLabelText('Project role')).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Add to project' }));
    expect(await screen.findByRole('button', { name: 'Remove Fred' })).toBeInTheDocument();
    expect(added).toEqual({ userId: 'u3', role: 'artist' });

    await user.click(screen.getByRole('button', { name: 'Remove Fred' }));
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Remove Fred' })).not.toBeInTheDocument(),
    );
  });

  it('shows an artist the project without any management controls', async () => {
    mockHost({}, GUEST);
    mockProject(
      detail({
        myRole: 'artist',
        members: [
          { userId: 'u2', name: 'Mia', email: 'mia@studio.test', role: 'manager' },
          { userId: 'u3', name: 'Fred', email: 'fred@free.test', role: 'artist' },
        ],
      }),
      [
        {
          fileId: 'f1',
          kind: 'reference',
          addedBy: 'u2',
          addedAt: 1,
          name: 'brief.pdf',
          mimeType: 'application/pdf',
          size: 4096,
          hasThumbnail: false,
        },
      ],
    );
    renderApp('/projects/p1', 'tok');
    expect(await screen.findByRole('heading', { name: 'Logo for Client X' })).toBeInTheDocument();
    expect(screen.getByText('Your role').nextSibling).toHaveTextContent('Artist');
    expect(screen.queryByRole('button', { name: 'Mark as active' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Edit project' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Add a person')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Remove/ })).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Choose files/)).not.toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'brief.pdf' })).toBeInTheDocument();
  });

  it('opens a file preview and lets the manager remove the file', async () => {
    mockHost({}, MEMBER);
    let files = [
      {
        fileId: 'f1',
        kind: 'reference',
        addedBy: 'u2',
        addedAt: 1,
        name: 'ref.png',
        mimeType: 'image/png',
        size: 4096,
        hasThumbnail: false,
      },
    ];
    server.use(
      http.get('*/projects/p1', () => HttpResponse.json(detail())),
      http.get('*/projects/p1/files', () => HttpResponse.json(files)),
      http.get('*/people', () => HttpResponse.json([])),
      http.post('*/files/f1/link', () =>
        HttpResponse.json({ url: '/files/f1/stream?expires=1&sig=x', expiresAt: 1 }),
      ),
      http.delete('*/projects/p1/files/f1', () => {
        files = [];
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const user = userEvent.setup();
    renderApp('/projects/p1', 'tok');
    await user.click(await screen.findByRole('button', { name: 'ref.png' }));
    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByRole('img', { name: 'ref.png' })).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Close' }));

    await user.click(screen.getByRole('button', { name: 'Remove file ref.png' }));
    expect(await screen.findByText('No files yet.')).toBeInTheDocument();
  });

  it('explains when the project is not found', async () => {
    mockHost({}, MEMBER);
    server.use(
      http.get('*/projects/nope', () =>
        HttpResponse.json({ error: 'not_found', message: 'Project not found' }, { status: 404 }),
      ),
    );
    renderApp('/projects/nope', 'tok');
    expect(await screen.findByRole('heading', { name: 'Project not found' })).toBeInTheDocument();
  });
});

describe('project covers', () => {
  const fileInfo = (id: string, hasThumbnail: boolean) => ({
    id,
    name: `${id}.png`,
    mimeType: hasThumbnail ? 'image/png' : 'application/pdf',
    size: 2048,
    sha256: 'a'.repeat(64),
    hasThumbnail,
    uploadedBy: 'u2',
    createdAt: 1,
  });

  it('creates a project with a cover picture and a colour, refusing a file that is no picture', async () => {
    mockHost({}, MEMBER);
    let created: Record<string, unknown> | null = null;
    const uploads = [fileInfo('doc', false), fileInfo('cover', true)];
    server.use(
      http.get('*/files/cover/thumbnail', () => new HttpResponse('x', { headers: IMAGE })),
      http.post('*/files', () => HttpResponse.json(uploads.shift(), { status: 201 })),
      http.post('*/projects', async ({ request }) => {
        created = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json(detail(), { status: 201 });
      }),
      http.get('*/projects/p1', () => HttpResponse.json(detail())),
      http.get('*/projects/p1/files', () => HttpResponse.json([])),
      http.get('*/people', () => HttpResponse.json([])),
      http.get('*/projects', () => HttpResponse.json([])),
    );
    const user = userEvent.setup();
    const { router } = renderApp('/projects/new', 'tok');

    await user.type(await screen.findByLabelText('Project name'), 'Covered');
    const pick = screen.getByLabelText(/Choose a file/);
    await user.upload(pick, new File(['x'], 'doc.png', { type: 'image/png' }));
    expect(await screen.findByText(/Use a PNG, JPEG/)).toBeInTheDocument();
    await user.upload(pick, new File(['x'], 'cover.png', { type: 'image/png' }));
    expect(await screen.findByRole('img', { name: 'Cover picture' })).toBeInTheDocument();
    expect(screen.queryByText(/Use a PNG, JPEG/)).not.toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'None' })).toBeChecked();
    await user.click(screen.getByRole('radio', { name: 'Teal' }));

    await user.click(screen.getByRole('button', { name: 'Create project' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/projects/p1'));
    expect(created).toMatchObject({ name: 'Covered', coverFileId: 'cover', color: '#1f9fa6' });
  });

  it('centres the cover picture where the two sliders say, and sends that position', async () => {
    mockHost({}, MEMBER);
    let created: Record<string, unknown> | null = null;
    server.use(
      http.get('*/files/cover/thumbnail', () => new HttpResponse('x', { headers: IMAGE })),
      http.post('*/files', () => HttpResponse.json(fileInfo('cover', true), { status: 201 })),
      http.post('*/projects', async ({ request }) => {
        created = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json(detail(), { status: 201 });
      }),
      http.get('*/projects/p1', () => HttpResponse.json(detail())),
      http.get('*/projects/p1/files', () => HttpResponse.json([])),
      http.get('*/people', () => HttpResponse.json([])),
      http.get('*/projects', () => HttpResponse.json([])),
    );
    const user = userEvent.setup();
    const { router } = renderApp('/projects/new', 'tok');

    await user.type(await screen.findByLabelText('Project name'), 'Framed');
    await user.upload(
      screen.getByLabelText(/Choose a file/),
      new File(['x'], 'cover.png', { type: 'image/png' }),
    );
    const preview = await screen.findByRole('img', { name: 'Cover picture' });
    expect(preview).toHaveStyle({ objectPosition: '50% 50%' });
    fireEvent.change(screen.getByLabelText('Cover position across'), { target: { value: '20' } });
    fireEvent.change(screen.getByLabelText('Cover position down'), { target: { value: '80' } });
    expect(preview).toHaveStyle({ objectPosition: '20% 80%' });

    await user.click(screen.getByRole('button', { name: 'Create project' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/projects/p1'));
    expect(created).toMatchObject({ coverFileId: 'cover', coverX: 20, coverY: 80 });
  });

  it('shows the cover on the project card', async () => {
    mockHost({}, MEMBER);
    server.use(
      http.get('*/files/f9/thumbnail', () => new HttpResponse('x', { headers: IMAGE })),
      http.get('*/projects', () =>
        HttpResponse.json([
          summary({ coverFileId: 'f9' }),
          summary({ id: 'p2', name: 'Plain', color: '#d64545' }),
        ]),
      ),
    );
    renderApp('/projects', 'tok');
    expect(await screen.findByRole('img', { name: 'Logo for Client X cover' })).toHaveAttribute(
      'src',
      'blob:test',
    );
    expect(screen.queryByRole('img', { name: 'Plain cover' })).not.toBeInTheDocument();
  });

  it('keeps the colour and removes the cover from the edit dialog', async () => {
    mockHost({}, MEMBER);
    let current = detail({ coverFileId: 'f9', color: '#8b5cc7' });
    let sent: Record<string, unknown> | null = null;
    server.use(
      http.get('*/files/f9/thumbnail', () => new HttpResponse('x', { headers: IMAGE })),
      http.post('*/files/f9/link', () =>
        HttpResponse.json({ url: '/files/f9/content?link=abc', expiresAt: Date.now() + 60_000 }),
      ),
      http.get('*/projects/p1', () => HttpResponse.json(current)),
      http.get('*/projects/p1/files', () => HttpResponse.json([])),
      http.get('*/people', () => HttpResponse.json([])),
      http.get('*/projects', () => HttpResponse.json([])),
      http.patch('*/projects/p1', async ({ request }) => {
        sent = (await request.json()) as Record<string, unknown>;
        current = detail({ coverFileId: null, color: '#8b5cc7' });
        return HttpResponse.json(current);
      }),
    );
    const user = userEvent.setup();
    renderApp('/projects/p1', 'tok');
    expect(await screen.findByRole('img', { name: 'Logo for Client X cover' })).toHaveAttribute(
      'src',
      expect.stringContaining('/files/f9/content?link=abc'),
    );

    await user.click(screen.getByRole('button', { name: 'Edit project' }));
    const dialog = screen.getByRole('dialog', { name: 'Edit project' });
    expect(within(dialog).getByRole('radio', { name: 'Purple' })).toBeChecked();
    await user.click(within(dialog).getByRole('button', { name: 'Remove cover' }));
    expect(within(dialog).queryByRole('img', { name: 'Cover picture' })).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Save changes' }));

    await waitFor(() => expect(sent).toMatchObject({ coverFileId: null, color: '#8b5cc7' }));
    await waitFor(() =>
      expect(
        screen.queryByRole('img', { name: 'Logo for Client X cover' }),
      ).not.toBeInTheDocument(),
    );
  });
});
