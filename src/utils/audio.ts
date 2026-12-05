export function readAudioFile(file: File): Promise<{ dataUrl: string; durationSec?: number }> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('audio/')) {
      reject(new Error('Please select a valid audio file (MP3, WAV, OGG).'));
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the audio file.'));
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!dataUrl) {
        reject(new Error('Empty audio file.'));
        return;
      }

      const audio = new Audio();
      const finalize = (durationSec?: number) => {
        resolve({ dataUrl, durationSec });
      };

      audio.addEventListener(
        'loadedmetadata',
        () => {
          const d = Number.isFinite(audio.duration) ? audio.duration : undefined;
          finalize(d);
        },
        { once: true }
      );
      audio.addEventListener('error', () => finalize(undefined), { once: true });
      audio.src = dataUrl;
    };
    reader.readAsDataURL(file);
  });
}

export function readImageFileWithDimensions(
  file: File
): Promise<{ dataUrl: string; width: number; height: number }> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('Please select a valid image file.'));
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the image file.'));
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!dataUrl) {
        reject(new Error('Empty image data.'));
        return;
      }

      const img = new Image();
      img.onerror = () => reject(new Error('Could not load the selected image.'));
      img.onload = () => {
        resolve({
          dataUrl,
          width: img.naturalWidth || 128,
          height: img.naturalHeight || 128,
        });
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  });
}

export function formatDuration(seconds?: number): string {
  if (seconds === undefined || !Number.isFinite(seconds)) return '0:00';
  const total = Math.max(0, Math.round(seconds));
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}
