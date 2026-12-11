'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Field, Input } from '@/components/ui/form';
import { toast } from '@/components/ui/toaster';

export function DeleteBuildingButton({
  pgId,
  pgName,
  buildingName,
}: {
  pgId: string;
  pgName: string;
  buildingName: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [confirmInput, setConfirmInput] = useState('');

  const exactMatch = confirmInput.trim() === pgName.trim();

  function close() {
    setOpen(false);
    setConfirmInput('');
  }

  async function handleConfirmDelete() {
    if (!exactMatch) return;
    try {
      const res = await fetch(`/api/admin/submissions/${encodeURIComponent(pgId)}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirmName: confirmInput.trim() }),
      });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        toast('error', res.status === 401 ? 'Session expired — please sign in again.' : data.error ?? 'Could not delete building.');
        return;
      }
      toast('success', 'Building deleted successfully.');
      setOpen(false);
      router.push('/admin');
      router.refresh();
    } catch {
      toast('error', 'Connection error. Please try deleting again.');
    }
  }

  return (
    <>
      <Button type="button" variant="danger" onClick={() => setOpen(true)}>
        <Trash2 className="size-4" aria-hidden />
        Delete Building
      </Button>

      <ConfirmDialog
        open={open}
        title="Delete This Building?"
        description="Are you sure you want to permanently delete this PG building? This action will remove all associated building information, rooms, photographs and videos. This action cannot be undone."
        confirmLabel="Permanently Delete"
        tone="danger"
        confirmDisabled={!exactMatch}
        onConfirm={handleConfirmDelete}
        onClose={close}
      >
        <div className="space-y-3 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-950">
          <p className="font-semibold">Building to be deleted:</p>
          <p>
            <span className="font-bold">{pgName}</span>
            {buildingName ? ` — ${buildingName}` : ''}
          </p>
        </div>

        <Field
          label={`Type "${pgName}" to confirm permanent deletion`}
          htmlFor="confirm-delete-pg-name"
          required
        >
          <Input
            id="confirm-delete-pg-name"
            type="text"
            autoComplete="off"
            value={confirmInput}
            onChange={(e) => setConfirmInput(e.target.value)}
            placeholder={pgName}
          />
        </Field>
      </ConfirmDialog>
    </>
  );
}
