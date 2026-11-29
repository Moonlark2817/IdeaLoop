import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { expect, test } from 'vitest';
import ProjectCard from './ProjectCard';

const project = {id: 7, user_id: 1, title: 'Plant tracker', description: 'Tracks watering', project_url: null, is_seeking_collaborators: true, created_at: '2026-01-01'};

test('view link says which project it opens', () => {
  render(<MemoryRouter><ProjectCard project={project as never} /></MemoryRouter>);
  const link = screen.getByRole('link', {name: 'View project: Plant tracker'});
  expect(link).toHaveAttribute('href', '/projects/7');
});
