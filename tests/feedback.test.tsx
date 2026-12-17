import { describe, it, expect, beforeEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, act, waitFor } from '@testing-library/react';
import { ConfirmDialog } from '@/components/shared/ConfirmDialog';
import { Toaster } from '@/components/shared/Toaster';
import { useSonaraStore, confirmAction, toast } from '@/store/useSonaraStore';

beforeEach(() => {
  useSonaraStore.setState({ toasts: [], confirmRequest: null });
});

describe('ConfirmDialog', () => {
  it('resolves true when the confirm button is pressed', async () => {
    render(<ConfirmDialog />);
    let result: Promise<boolean>;
    act(() => {
      result = confirmAction({ title: 'Delete this journey?', confirmLabel: 'Delete journey', tone: 'danger' });
    });
    expect(screen.getByRole('alertdialog', { name: 'Delete this journey?' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Delete journey' }));
    await expect(result!).resolves.toBe(true);
  });

  it('resolves false on Escape and focuses Cancel first', async () => {
    render(<ConfirmDialog />);
    let result: Promise<boolean>;
    act(() => {
      result = confirmAction({ title: 'Clear your universe?' });
    });
    expect(document.activeElement?.textContent).toBe('Cancel');
    fireEvent.keyDown(window, { key: 'Escape' });
    await expect(result!).resolves.toBe(false);
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
  });
});

describe('Toaster', () => {
  it('shows a toast and removes it when dismissed', async () => {
    render(<Toaster />);
    act(() => toast.error('Spotify sync failed', 'Network error'));
    expect(screen.getByRole('alert').textContent).toContain('Spotify sync failed');
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss notification' }));
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
  });
});
