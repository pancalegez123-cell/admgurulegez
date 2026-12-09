import { useEffect, useState } from 'react';
import { FileText, Image as ImageIcon } from 'lucide-react';
import type { MediaFileRecord } from '../types/paud';
import { getAuthHeaders } from '../lib/api';
import { getSampleImageSrc } from '../lib/sampleAssets';

interface MediaThumbnailProps {
  file: MediaFileRecord;
  className?: string;
}

export function MediaThumbnail({ file, className = 'h-44 w-full' }: MediaThumbnailProps) {
  const sampleSrc = getSampleImageSrc(file.localPath);
  const [objectUrl, setObjectUrl] = useState<string | null>(sampleSrc);
  const [failed, setFailed] = useState(false);

  const isImage = file.mimeType.startsWith('image/');

  useEffect(() => {
    if (sampleSrc) {
      setObjectUrl(sampleSrc);
      return;
    }
    if (!isImage) {
      setObjectUrl(null);
      return;
    }

    let cancelled = false;
    let createdUrl: string | null = null;

    fetch(`/api/files/${file.id}/download`, {
      headers: getAuthHeaders(),
    })
      .then((res) => {
        if (!res.ok) throw new Error('Gagal memuat gambar');
        return res.blob();
      })
      .then((blob) => {
        if (cancelled) return;
        createdUrl = URL.createObjectURL(blob);
        setObjectUrl(createdUrl);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });

    return () => {
      cancelled = true;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [file.id, isImage, sampleSrc]);

  if (!isImage || failed || !objectUrl) {
    return (
      <div
        className={`${className} flex flex-col items-center justify-center gap-2 rounded-lg border border-[#E4DFD5] bg-[#F2EFE9] px-4 text-center text-[#5C645E] dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#A3AFA8]`}
      >
        {isImage ? (
          <ImageIcon className="h-6 w-6 text-[#2F6F5E] dark:text-[#57B89E]" />
        ) : (
          <FileText className="h-6 w-6 text-[#2F6F5E] dark:text-[#57B89E]" />
        )}
        <span className="max-w-full truncate text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">
          {file.fileName}
        </span>
      </div>
    );
  }

  return (
    <img
      src={objectUrl}
      alt={file.caption || file.fileName}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`${className} rounded-lg border border-[#E4DFD5] object-cover dark:border-[#2C342F]`}
    />
  );
}
