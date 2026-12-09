import kolaseDaunImg from '@/src/assets/images/karya_anak_kolase_daun_1794752622326.jpg';
import balokJembatanImg from '@/src/assets/images/karya_anak_balok_jembatan_1794752623082.jpg';
import type { MediaFileRecord } from '../types/paud';

export function getSampleImageSrc(localPath: string | null): string | null {
  if (localPath === 'sample:kolase-daun') return kolaseDaunImg;
  if (localPath === 'sample:balok-jembatan') return balokJembatanImg;
  return null;
}

export function isSampleFile(file: MediaFileRecord): boolean {
  return Boolean(file.localPath && file.localPath.startsWith('sample:'));
}
