function encodeFrame(image: CanvasImageSource, width: number, height: number) {
  if (!width || !height) throw new Error("No video frame");
  const canvas = document.createElement("canvas");
  const scale = Math.min(1, 880 / width, 640 / height);
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas unavailable");
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.82);
}

export function localFrame(video: HTMLVideoElement | null) {
  if (!video || video.readyState < 2) return;
  try {
    return encodeFrame(video, video.videoWidth, video.videoHeight);
  } catch {
    return undefined;
  }
}

export async function uploadedFrame(file: File) {
  const image = await createImageBitmap(file);
  try {
    return encodeFrame(image, image.width, image.height);
  } finally {
    image.close();
  }
}

// Region Capture crops the authorized tab to this reader's player before any
// pixels are read. Choosing a different tab or window cannot save that surface.
type RegionTrack = MediaStreamTrack & {
  cropTo: (target: unknown) => Promise<void>;
};
function cropApi() {
  return (
    window as Window & {
      CropTarget?: { fromElement: (element: Element) => Promise<unknown> };
    }
  ).CropTarget;
}
export function canCapturePlayer() {
  return (
    typeof window !== "undefined" &&
    !!cropApi() &&
    !!navigator.mediaDevices?.getDisplayMedia
  );
}

export async function capturePlayer(element: HTMLElement, signal: AbortSignal) {
  const crop = cropApi();
  if (!crop) throw new Error("Region Capture unavailable");
  const stream = await navigator.mediaDevices.getDisplayMedia({
    video: { displaySurface: "browser" },
    audio: false,
    preferCurrentTab: true,
    selfBrowserSurface: "include",
  } as DisplayMediaStreamOptions);
  const stop = () => stream.getTracks().forEach((track) => track.stop());
  const video = document.createElement("video");
  const timeout = AbortSignal.timeout(12000);
  const active = AbortSignal.any([signal, timeout]);
  active.addEventListener("abort", stop, { once: true });
  try {
    active.throwIfAborted();
    const track = stream.getVideoTracks()[0] as RegionTrack | undefined;
    if (!track?.cropTo) throw new Error("Region Capture unavailable");
    await track.cropTo(await crop.fromElement(element));
    active.throwIfAborted();
    video.muted = true;
    video.playsInline = true;
    video.srcObject = stream;
    await video.play();
    active.throwIfAborted();
    await new Promise<void>((resolve, reject) => {
      const abort = () => reject(active.reason);
      active.addEventListener("abort", abort, { once: true });
      video.requestVideoFrameCallback(() => {
        active.removeEventListener("abort", abort);
        resolve();
      });
    });
    active.throwIfAborted();
    return encodeFrame(video, video.videoWidth, video.videoHeight);
  } finally {
    active.removeEventListener("abort", stop);
    stop();
    video.srcObject = null;
  }
}
