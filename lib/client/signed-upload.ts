export function uploadFileViaSignedUrl(
  signedUrl: string,
  file: File,
  onProgress: (pct: number) => void,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', signedUrl);
    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable && ev.total > 0) {
        onProgress(Math.min(100, Math.round((ev.loaded / ev.total) * 100)));
      }
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress(100);
        resolve();
      } else {
        reject(new Error(`Upload failed (${xhr.status}).`));
      }
    };
    xhr.onerror = () =>
      reject(new Error('Network error during upload. Check your connection and try again.'));
    const formData = new FormData();
    formData.append('cacheControl', '3600');
    formData.append('', file);
    xhr.send(formData);
  });
}

export async function signAndUploadBuildingPhoto(params: {
  pgId: string;
  editToken: string;
  file: File;
  replacing?: boolean;
  onProgress: (pct: number) => void;
}) {
  const signRes = await fetch('/api/uploads/sign', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      pgId: params.pgId,
      editToken: params.editToken,
      scope: 'building',
      kind: 'photo',
      filename: params.file.name,
      mimeType: params.file.type,
      fileSize: params.file.size,
      replacing: params.replacing,
    }),
  });
  const signData = (await signRes.json()) as {
    signedUrl?: string;
    path?: string;
    mediaId?: string;
    error?: string;
  };
  if (!signRes.ok || !signData.signedUrl || !signData.path || !signData.mediaId) {
    throw new Error(signData.error ?? 'Could not prepare upload.');
  }

  await uploadFileViaSignedUrl(signData.signedUrl, params.file, params.onProgress);

  return {
    id: signData.mediaId,
    kind: 'photo' as const,
    storagePath: signData.path,
    originalFilename: params.file.name,
    mimeType: params.file.type,
    fileSize: params.file.size,
    uploadedAt: new Date().toISOString(),
  };
}
