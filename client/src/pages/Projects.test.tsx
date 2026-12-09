import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { afterEach, expect, test, vi } from 'vitest';
import { AuthProvider } from '../auth';
import ProjectFeed from './ProjectFeed';
import ProjectDetails from './ProjectDetails';
import ProjectForm from './ProjectForm';
import { tokenKey } from '../api';

const project = {
  id: 1,
  user_id: 1,
  title: 'Test work',
  description: 'Description',
  project_url: 'javascript:alert(1)',
  is_seeking_collaborators: false,
  created_at: '2026-01-01'
};

function jsonResponse(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' }
  });
}

afterEach(() => {
  vi.restoreAllMocks();
  sessionStorage.removeItem(tokenKey);
});

test('feed handles pagination and failed requests', async () => {
  const fetcher = vi.spyOn(globalThis, 'fetch')
    .mockResolvedValue(jsonResponse({
      projects: Array.from(
        { length: 20 },
        (_, i) => ({ ...project, id: i + 1 })
      ),
      pagination: {
        limit: 20,
        offset: 0,
        has_more: true
      }
    }));

  render(
    <MemoryRouter>
      <ProjectFeed />
    </MemoryRouter>
  );

  await screen.findAllByText('Test work');

  fetcher.mockResolvedValue(
    jsonResponse({
      error: { message: 'Unavailable' }
    }, 503)
  );

  await userEvent.click(
    screen.getByRole('button', { name: 'Next' })
  );

  expect(await screen.findByRole('alert'))
    .toHaveTextContent('Unavailable');
});

test('guests cannot see ownership controls or unsafe links', async () => {
  vi.spyOn(globalThis, 'fetch')
    .mockImplementation(async input => {
      const url = String(input);

      if (url.endsWith('/projects/1/tags')) {
        return jsonResponse({
          tags: [{ id: 1, name: 'Animation' }],
          skills: [{
            id: 1,
            name: 'Digital Art',
            category: 'Creative'
          }]
        });
      }

      if (url.endsWith('/projects/1/media')) {
        return jsonResponse({
          media: [{
            id: 1,
            project_id: 1,
            media_url: '/uploads/project-images/test.png',
            media_type: 'image',
            display_order: 0,
            created_at: '2026-01-01'
          }]
        });
      }

      if (url.endsWith('/users/1')) {
        return jsonResponse({
          user: {
            id: 1,
            username: 'Alice',
            bio: null,
            avatar_url: null
          }
        });
      }

      if (url.includes('/comments?')) {
        return jsonResponse({
          comments: [],
          pagination: {
            limit: 20,
            offset: 0
          }
        });
      }

      if (url.endsWith('/projects/1')) {
        return jsonResponse({ project });
      }

      return jsonResponse({
        error: { message: 'Unexpected request' }
      }, 404);
    });

  render(
    <MemoryRouter initialEntries={['/projects/1']}>
      <AuthProvider>
        <Routes>
          <Route
            path="/projects/:id"
            element={<ProjectDetails />}
          />
        </Routes>
      </AuthProvider>
    </MemoryRouter>
  );

  await screen.findByText('Test work');

  expect(await screen.findByText('Alice'))
    .toBeInTheDocument();

  expect(await screen.findByText('Animation'))
    .toBeInTheDocument();

  expect(await screen.findByText('Digital Art'))
    .toBeInTheDocument();

  expect(
    await screen.findByAltText('Test work - Image 1')
  ).toHaveAttribute(
    'src',
    '/uploads/project-images/test.png'
  );

  expect(screen.queryByText('Edit Project'))
    .not.toBeInTheDocument();

  expect(screen.queryByText('Delete Project'))
    .not.toBeInTheDocument();

  expect(screen.queryByText('Upload Image'))
    .not.toBeInTheDocument();

  expect(screen.queryByText('Visit Project →'))
    .not.toBeInTheDocument();
});

test('project form validates whitespace and preserves data after a failed save', async () => {
  sessionStorage.setItem(tokenKey, 'token');

  const fetcher = vi.spyOn(globalThis, 'fetch')
    .mockImplementation(async input => {
      const url = String(input);

      if (url.endsWith('/users/me')) {
        return jsonResponse({
          user: { id: 1, username: 'Alice' }
        });
      }

      if (url.endsWith('/projects/tags/catalog')) {
        return jsonResponse({ tags: [] });
      }

      if (url.endsWith('/users/skills/catalog')) {
        return jsonResponse({ skills: [] });
      }

      return jsonResponse({
        error: { message: 'Try later' }
      }, 429);
    });

  render(
    <MemoryRouter>
      <AuthProvider>
        <ProjectForm />
      </AuthProvider>
    </MemoryRouter>
  );

  await waitFor(() => {
    expect(
      screen.getByRole('button', {
        name: 'Create Project'
      })
    ).toBeEnabled();
  });

  await userEvent.type(
    screen.getByLabelText('Project Title *'),
    '   '
  );

  await userEvent.type(
    screen.getByLabelText('Description *'),
    'Details'
  );

  await userEvent.click(
    screen.getByRole('button', {
      name: 'Create Project'
    })
  );

  expect(await screen.findByRole('alert'))
    .toHaveTextContent('title and description');

  expect(fetcher.mock.calls.some(
    ([input, options]) =>
      String(input).endsWith('/projects') &&
      options?.method === 'POST'
  )).toBe(false);

  await userEvent.clear(
    screen.getByLabelText('Project Title *')
  );

  await userEvent.type(
    screen.getByLabelText('Project Title *'),
    'My work'
  );

  await userEvent.click(
    screen.getByRole('button', {
      name: 'Create Project'
    })
  );

  expect(await screen.findByRole('alert'))
    .toHaveTextContent('Try later');

  expect(screen.getByLabelText('Project Title *'))
    .toHaveValue('My work');

  expect(screen.getByLabelText('Description *'))
    .toHaveValue('Details');

  expect(fetcher.mock.calls.some(
    ([input, options]) =>
      String(input).endsWith('/projects') &&
      options?.method === 'POST'
  )).toBe(true);
});


test('retries saving project associations without creating a duplicate project', async () => {
  sessionStorage.setItem(tokenKey, 'token');

  let associationAttempts = 0;

  const fetcher = vi.spyOn(globalThis, 'fetch')
    .mockImplementation(async (input, options) => {
      const url = String(input);
      const method = options?.method || 'GET';

      if (url.endsWith('/users/me')) {
        return jsonResponse({
          user: { id: 1, username: 'Alice' }
        });
      }

      if (url.endsWith('/projects/tags/catalog')) {
        return jsonResponse({ tags: [] });
      }

      if (url.endsWith('/users/skills/catalog')) {
        return jsonResponse({ skills: [] });
      }

      if (url.endsWith('/projects') && method === 'POST') {
        return jsonResponse({
          project: {
            ...project,
            title: 'My work',
            description: 'Details',
            project_url: null
          }
        }, 201);
      }

      if (
        url.endsWith('/projects/1') &&
        (method === 'PUT' || method === 'PATCH')
      ) {
        return jsonResponse({
          project: {
            ...project,
            title: 'My work',
            description: 'Details',
            project_url: null
          }
        });
      }

      if (
        url.endsWith('/projects/1/tags') &&
        method === 'PUT'
      ) {
        associationAttempts++;

        if (associationAttempts === 1) {
          return jsonResponse({
            error: { message: 'Try later' }
          }, 503);
        }

        return jsonResponse({
          tags: [],
          skills: []
        });
      }

      return jsonResponse({
        error: { message: 'Unexpected request' }
      }, 404);
    });

  render(
    <MemoryRouter initialEntries={['/projects/new']}>
      <AuthProvider>
        <Routes>
          <Route
            path="/projects/new"
            element={<ProjectForm />}
          />
          <Route
            path="/projects/:id"
            element={<p>Project saved successfully</p>}
          />
        </Routes>
      </AuthProvider>
    </MemoryRouter>
  );

  await waitFor(() => {
    expect(
      screen.getByRole('button', {
        name: 'Create Project'
      })
    ).toBeEnabled();
  });

  await userEvent.type(
    screen.getByLabelText('Project Title *'),
    'My work'
  );

  await userEvent.type(
    screen.getByLabelText('Description *'),
    'Details'
  );

  await userEvent.click(
    screen.getByRole('button', {
      name: 'Create Project'
    })
  );

  expect(await screen.findByRole('alert'))
    .toHaveTextContent(
      'Your project was saved, but its tags and skills could not be saved.'
    );

  expect(screen.getByLabelText('Project Title *'))
    .toHaveValue('My work');

  expect(screen.getByLabelText('Description *'))
    .toHaveValue('Details');

  await userEvent.click(
    screen.getByRole('button', {
      name: 'Retry Saving Project'
    })
  );

  expect(
    await screen.findByText('Project saved successfully')
  ).toBeInTheDocument();

  const createRequests = fetcher.mock.calls.filter(
    ([input, options]) =>
      String(input).endsWith('/projects') &&
      options?.method === 'POST'
  );

  const updateRequests = fetcher.mock.calls.filter(
    ([input, options]) =>
      String(input).endsWith('/projects/1') &&
      (options?.method === 'PUT' ||
        options?.method === 'PATCH')
  );

  expect(createRequests).toHaveLength(1);
  expect(updateRequests).toHaveLength(1);
  expect(associationAttempts).toBe(2);
});
