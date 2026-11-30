import type { Project, ProjectInput, User, Comment } from './types';
import type { ProjectMedia } from './types';
export class ApiError extends Error { constructor(public status: number, message: string) { super(message); } }
export const tokenKey = 'idealoop_token';
export async function request<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
  const token = sessionStorage.getItem(tokenKey);
  let response: Response;
  try {
    response = await fetch(`/api${endpoint}`, { ...options, headers: {
      ...(options.body && !(options.body instanceof FormData)
        ? { 'Content-Type': 'application/json' }
        : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}), ...options.headers,
    } });
  } catch (error) {
    if ((error as {name?: string})?.name === 'AbortError') throw error;
    throw new Error('Unable to reach IdeaLoop. Please try again.');
  }
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    if (response.status === 401 && token && !endpoint.startsWith('/auth/')) {
      sessionStorage.removeItem(tokenKey);
      window.dispatchEvent(new Event('session-expired'));
    }
    throw new ApiError(response.status, data?.error?.message || `Request failed (${response.status}). Please try again.`);
  }
  return response.status === 204 ? undefined as T : response.json();
}
export const login = (email: string, password: string) => request<{user: User; token: string}>('/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) });
export const register = (username: string, email: string, password: string) => request<{user: User; token: string}>('/auth/register', { method: 'POST', body: JSON.stringify({ username, email, password }) });
export const me = (signal?: AbortSignal) => request<{user: User}>('/users/me', { signal });

export type PublicUser = Pick<
  User,
  'id' | 'username' | 'bio' | 'avatar_url'
>;

export const getPublicUser = (id: number, signal?: AbortSignal) =>
  request<{ user: PublicUser }>(`/users/${id}`, { signal });

export interface ProjectDiscoveryOptions {
  offset?: number;
  q?: string;
  sort?: 'newest' | 'oldest';
  seekingCollaborators?: boolean;
}
export function getProjects({offset = 0, q, sort, seekingCollaborators}: ProjectDiscoveryOptions = {}, signal?: AbortSignal) {
  const params = new URLSearchParams({limit: '20', offset: String(offset)});
  if (q?.trim()) params.set('q', q.trim());
  if (sort) params.set('sort', sort);
  if (seekingCollaborators !== undefined) params.set('seeking_collaborators', String(seekingCollaborators));
  return request<{projects: Project[]; pagination: {limit: number; offset: number; has_more: boolean}}>(`/projects?${params}`, {signal});
}
export const getProject = async (id: string, signal?: AbortSignal) => (await request<{project: Project}>(`/projects/${id}`, { signal })).project;
export const createProject = async (data: ProjectInput) => (await request<{project: Project}>('/projects', { method: 'POST', body: JSON.stringify(data) })).project;
export const updateProject = async (id: string, data: ProjectInput) => (await request<{project: Project}>(`/projects/${id}`, { method: 'PATCH', body: JSON.stringify(data) })).project;
export const deleteProject = (id: string) => request<void>(`/projects/${id}`, { method: 'DELETE' });

export const getProjectMedia = (id: string, signal?: AbortSignal) =>
  request<{ media: ProjectMedia[] }>(`/projects/${id}/media`, { signal });

export async function uploadProjectImage(id: string, image: File) {
  const formData = new FormData();
  formData.append('image', image);

  const response = await request<{ media: ProjectMedia }>(
    `/projects/${id}/media`,
    {
      method: 'POST',
      body: formData,
    }
  );

  return response.media;
}


export interface ProjectTag {
  id: number;
  name: string;
}

export interface ProjectSkill {
  id: number;
  name: string;
  category: string | null;
}

export interface ProjectAssociations {
  tags: ProjectTag[];
  skills: ProjectSkill[];
}


export const getAvailableProjectTags = (signal?: AbortSignal) =>
  request<{ tags: ProjectTag[] }>('/projects/tags/catalog', { signal });

export const getAvailableSkills = (signal?: AbortSignal) =>
  request<{ skills: ProjectSkill[] }>('/users/skills/catalog', { signal });


export const getProjectTags = (id: string, signal?: AbortSignal) =>
  request<ProjectAssociations>(`/projects/${id}/tags`, { signal });

export const saveProjectTags = (
  id: string,
  tagIds: number[],
  skillIds: number[]
) =>
  request<ProjectAssociations>(`/projects/${id}/tags`, {
    method: 'PUT',
    body: JSON.stringify({
      tag_ids: tagIds,
      skill_ids: skillIds
    })
  });


export const getComments = (id: string, offset = 0, signal?: AbortSignal) => request<{comments: Comment[]; pagination: {limit: number; offset: number}}>(`/projects/${id}/comments?limit=20&offset=${offset}`, { signal });
export const getComment = (project: string, id: number) => request<{comment: Comment}>(`/projects/${project}/comments/${id}`);
export const saveComment = (project: string, content: string, id?: number, parent_comment_id?: number) => request<{comment: Comment}>(`/projects/${project}/comments${id ? `/${id}` : ''}`, { method: id ? 'PATCH' : 'POST', body: JSON.stringify(id ? {content} : {content, parent_comment_id}) });
export const deleteComment = (project: string, id: number) => request<void>(`/projects/${project}/comments/${id}`, {method: 'DELETE'});
export function safeUrl(value: string | null): boolean {
  try { const url = new URL(value || ''); return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password && value!.length <= 512; } catch { return false; }
}
export async function uploadProjectImage(
  projectId: string,
  image: File
): Promise<ProjectMedia> {
  const token = sessionStorage.getItem(tokenKey);

  const formData = new FormData();
  formData.append('image', image);

  let response: Response;

  try {
    response = await fetch(
      `/api/projects/${encodeURIComponent(projectId)}/media`,
      {
        method: 'POST',
        headers: token
          ? { Authorization: `Bearer ${token}` }
          : {},
        body: formData,
      }
    );
  } catch (error) {
    if ((error as { name?: string })?.name === 'AbortError') {
      throw error;
    }

    throw new Error('Unable to reach IdeaLoop. Please try again.');
  }

  if (!response.ok) {
    const data = await response.json().catch(() => null);

    if (response.status === 401 && token) {
      sessionStorage.removeItem(tokenKey);
      window.dispatchEvent(new Event('session-expired'));
    }

    throw new ApiError(
      response.status,
      data?.error?.message ||
        `Request failed (${response.status}). Please try again.`
    );
  }

  const data = await response.json() as { media: ProjectMedia };

  return data.media;
}