import { useEffect, useRef, useState } from 'react';
import { renderAsync } from 'docx-preview';

interface DocxPreviewSheetProps {
  docxBlob: Blob | null;
  loading: boolean;
  error: string | null;
}

export function DocxPreviewSheet({ docxBlob, loading, error }: DocxPreviewSheetProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [renderError, setRenderError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const container = hostRef.current;
    if (!container) return;

    if (!docxBlob) {
      container.innerHTML = '';
      setRenderError(null);
      return;
    }

    setRenderError(null);

    async function paint() {
      if (!container || !docxBlob) return;
      try {
        container.innerHTML = '';
        const buffer = await docxBlob.arrayBuffer();
        if (cancelled) return;
        await renderAsync(buffer, container, undefined, {
          className: 'docx',
          inWrapper: true,
          ignoreWidth: false,
          ignoreHeight: false,
          ignoreFonts: false,
          breakPages: true,
          useBase64URL: true,
          renderHeaders: true,
          renderFooters: true,
          renderFootnotes: true,
        });
      } catch (err) {
        if (!cancelled) {
          setRenderError(
            err instanceof Error
              ? err.message
              : 'Gagal menampilkan pratinjau visual DOCX, namun file tetap dapat diunduh.'
          );
        }
      }
    }

    paint();
    return () => {
      cancelled = true;
    };
  }, [docxBlob]);

  if (loading) {
    return (
      <div className="mx-auto max-w-4xl rounded-xl border border-[#E4DFD5] bg-[#FFFFFF] p-12 text-center dark:border-[#2C342F] dark:bg-[#181D1A]">
        <p className="font-display text-base font-semibold text-[#1F2421] dark:text-[#EDF1EE]">
          Menyiapkan pratinjau dokumen dari template DOCX...
        </p>
        <p className="mt-1 text-xs text-[#5C645E] dark:text-[#A3AFA8]">
          Mengisi seluruh placeholder sesuai data satuan PAUD dan anak didik.
        </p>
      </div>
    );
  }

  if (error || renderError) {
    return (
      <div className="mx-auto max-w-4xl rounded-xl border border-[#FCA5A5] bg-[#FEF2F2] p-8 text-center dark:border-red-800/70 dark:bg-red-950/50">
        <p className="text-sm font-semibold text-[#991B1B] dark:text-red-200">
          Pratinjau Dokumen Belum Dapat Ditampilkan
        </p>
        <p className="mt-1 text-xs text-[#991B1B] dark:text-red-200">{error || renderError}</p>
      </div>
    );
  }

  return (
    <div className="print-only-sheet docx-preview-host mx-auto max-w-5xl overflow-x-auto rounded-xl border border-[#E4DFD5] bg-[#F2EFE9]/60 p-2 sm:p-4 dark:border-[#2C342F] dark:bg-[#181D1A]">
      <div ref={hostRef} />
    </div>
  );
}
