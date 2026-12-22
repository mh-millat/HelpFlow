const api = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';

export async function uploadTicketAttachment(path: string, file: File): Promise<void> {
  const form = new FormData();
  form.append('file', file);
  const response = await fetch(`${api}${path}`, {
    method: 'POST',
    credentials: 'include',
    body: form,
  });
  const payload = (await response.json().catch(() => ({}))) as { message?: string | string[] };
  if (!response.ok)
    throw new Error(
      Array.isArray(payload.message)
        ? payload.message.join(', ')
        : (payload.message ?? 'Attachment upload failed.'),
    );
}

export async function downloadTicketAttachment(path: string, fileName: string): Promise<void> {
  const response = await fetch(`${api}${path}`, { credentials: 'include' });
  if (!response.ok) {
    const payload = (await response.json().catch(() => ({}))) as { message?: string | string[] };
    throw new Error(
      Array.isArray(payload.message)
        ? payload.message.join(', ')
        : (payload.message ?? 'Attachment download failed.'),
    );
  }
  const url = URL.createObjectURL(await response.blob());
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  anchor.click();
  URL.revokeObjectURL(url);
}
