import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, test, vi } from 'vitest';
import Comments from './Comments';
import { AuthProvider } from '../auth';
import { tokenKey } from '../api';

afterEach(() => {
  vi.restoreAllMocks();
  sessionStorage.removeItem(tokenKey);
});

const comment = {
  id: 1,
  user_id: 1,
  project_id: 1,
  parent_comment_id: null,
  content: 'Original',
  created_at: null,
  updated_at: null,
};

test('renders missing-parent context and guest login prompt', async () => {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async input =>
    new Response(
      JSON.stringify(
        String(input).endsWith('/comments/99')
          ? { comment: { ...comment, content: 'Parent context' } }
          : { comments: [{ ...comment, parent_comment_id: 99 }] }
      )
    )
  );

  render(
    <MemoryRouter>
      <AuthProvider>
        <Comments project="1" />
      </AuthProvider>
    </MemoryRouter>
  );

  await userEvent.click(
    await screen.findByText('View parent comment #99')
  );

  expect(await screen.findByText('Parent context'))
    .toBeInTheDocument();

  expect(screen.getByText('Sign in to comment'))
    .toBeInTheDocument();

  expect(screen.queryByText('Edit comment'))
    .not.toBeInTheDocument();
});

test('preserves failed comment drafts and cancels destructive actions', async () => {
  sessionStorage.setItem(tokenKey, 'token');

  const confirm = vi.spyOn(window, 'confirm')
    .mockReturnValue(false);

  const fetcher = vi.spyOn(globalThis, 'fetch')
    .mockImplementation(async (input, init) => {
      if (String(input).endsWith('/users/me')) {
        return new Response(
          JSON.stringify({
            user: { id: 1, username: 'Alice' },
          })
        );
      }

      if (init?.method === 'POST') {
        return new Response(
          '{"error":{"message":"Slow down"}}',
          { status: 429 }
        );
      }

      return new Response(
        JSON.stringify({ comments: [comment] })
      );
    });

  render(
    <MemoryRouter>
      <AuthProvider>
        <Comments project="1" />
      </AuthProvider>
    </MemoryRouter>
  );

  await userEvent.click(
    await screen.findByText('Delete comment')
  );

  expect(confirm).toHaveBeenCalled();

  expect(
    fetcher.mock.calls.some(
      ([, init]) => init?.method === 'DELETE'
    )
  ).toBe(false);

  await userEvent.type(
    screen.getByLabelText('Your comment'),
    'Keep my draft'
  );

  await userEvent.click(
    screen.getByText('Save comment')
  );

  expect(await screen.findByRole('alert'))
    .toHaveTextContent('Slow down');

  expect(screen.getByLabelText('Your comment'))
    .toHaveValue('Keep my draft');
});

test('loads later comment pages without discarding earlier comments', async () => {
  const fetcher = vi.spyOn(globalThis, 'fetch')
    .mockImplementation(async input =>
      new Response(
        JSON.stringify({
          comments: String(input).includes('offset=20')
            ? [
                {
                  ...comment,
                  id: 21,
                  content: 'Last comment',
                },
              ]
            : Array.from({ length: 20 }, (_, i) => ({
                ...comment,
                id: i + 1,
                content: `Comment ${i + 1}`,
              })),
        })
      )
    );

  render(
    <MemoryRouter>
      <AuthProvider>
        <Comments project="1" />
      </AuthProvider>
    </MemoryRouter>
  );

  await userEvent.click(
    await screen.findByText('Load more comments')
  );

  expect(await screen.findByText('Last comment'))
    .toBeInTheDocument();

  expect(screen.getByText('Comment 1'))
    .toBeInTheDocument();

  expect(screen.queryByText('Load more comments'))
    .not.toBeInTheDocument();

  expect(
    fetcher.mock.calls.some(
      ([url]) => String(url).includes('offset=20')
    )
  ).toBe(true);
});

test('does not resubmit a successful reply when refreshing comments fails', async () => {
  sessionStorage.setItem(tokenKey, 'token');

  let replySaved = false;
  let refreshFailed = false;

  const reply = {
    ...comment,
    id: 2,
    parent_comment_id: 1,
    content: 'My test reply',
  };

  const fetcher = vi.spyOn(globalThis, 'fetch')
    .mockImplementation(async (input, init) => {
      const url = String(input);

      if (
        url.endsWith('/users/me') ||
        url.endsWith('/users/1')
      ) {
        return new Response(
          JSON.stringify({
            user: { id: 1, username: 'Alice' },
          })
        );
      }

      if (init?.method === 'POST') {
        replySaved = true;

        return new Response(
          JSON.stringify({ comment: reply }),
          { status: 201 }
        );
      }

      if (replySaved && !refreshFailed) {
        refreshFailed = true;

        return new Response(
          JSON.stringify({
            error: {
              message: 'Unable to refresh comments',
            },
          }),
          { status: 503 }
        );
      }

      return new Response(
        JSON.stringify({
          comments: replySaved
            ? [comment, reply]
            : [comment],
        })
      );
    });

  render(
    <MemoryRouter>
      <AuthProvider>
        <Comments project="1" />
      </AuthProvider>
    </MemoryRouter>
  );

  await userEvent.click(
    await screen.findByRole('button', { name: 'Reply' })
  );

  await userEvent.type(
    screen.getByLabelText('Your reply'),
    'My test reply'
  );

  await userEvent.click(
    screen.getByLabelText('Your reply')
      .closest('form')!
      .querySelector('button')!
  );

  expect(await screen.findByRole('alert'))
    .toHaveTextContent('Unable to refresh comments');

  expect(screen.queryByLabelText('Your reply'))
    .not.toBeInTheDocument();

  await userEvent.click(
    screen.getByRole('button', {
      name: 'Retry comments',
    })
  );

  expect(await screen.findByText('My test reply'))
    .toBeInTheDocument();

  expect(screen.queryByRole('alert'))
    .not.toBeInTheDocument();

  expect(
    fetcher.mock.calls.filter(
      ([, init]) => init?.method === 'POST'
    )
  ).toHaveLength(1);
});
