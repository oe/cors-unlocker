import { expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Switch } from '../../src/components/ui/switch';

it('exposes its name, checked state and compact size', () => {
  render(<Switch aria-label="CORS repair" checked size="sm" />);
  const control = screen.getByRole('switch', { name: 'CORS repair' });
  expect(control).toBeChecked();
  expect(control).toHaveAttribute('data-size', 'sm');
});

it('reports a user toggle', async () => {
  const changed = vi.fn();
  const user = userEvent.setup();
  render(<Switch aria-label="CORS repair" onCheckedChange={changed} />);
  await user.click(screen.getByRole('switch', { name: 'CORS repair' }));
  expect(changed.mock.calls[0][0]).toBe(true);
});

it('ignores clicks when disabled', async () => {
  const changed = vi.fn();
  const user = userEvent.setup();
  render(<Switch aria-label="CORS repair" disabled onCheckedChange={changed} />);
  await user.click(screen.getByRole('switch', { name: 'CORS repair' }));
  expect(changed).not.toHaveBeenCalled();
});
