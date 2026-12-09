
import { render, screen, fireEvent } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import ProjectImageUpload from './ProjectImageUpload';

test('rejects empty image files before uploading', () => {
  const onUploaded = vi.fn();

  render(
    <ProjectImageUpload
      projectId="1"
      onUploaded={onUploaded}
    />
  );

  const emptyImage = new File(
    [],
    'empty.png',
    { type: 'image/png' }
  );

  fireEvent.change(
    screen.getByLabelText('Choose an image'),
    {
      target: { files: [emptyImage] },
    }
  );

  expect(screen.getByRole('alert'))
    .toHaveTextContent(
      'The selected image is empty. Choose another image.'
    );

  expect(
    screen.getByRole('button', { name: 'Upload Image' })
  ).toBeDisabled();

  expect(
    screen.queryByAltText('Selected project preview')
  ).not.toBeInTheDocument();

  expect(onUploaded).not.toHaveBeenCalled();
});
