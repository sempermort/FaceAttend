export async function startCamera(video, {
  facingMode = 'user'
} = {}) {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error(
    'Camera API unavailable. Use HTTPS and a supported browser.');
  const stream = await navigator.mediaDevices.getUserMedia({
    video: {
      facingMode
    },
    audio: false
  });
  video.srcObject = stream;
  await video.play();
  return stream;
}
export function stopCamera(stream) {
  stream?.getTracks().forEach(track => track.stop());
}