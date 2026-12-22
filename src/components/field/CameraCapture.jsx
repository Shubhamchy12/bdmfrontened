import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Button, Modal, Space } from 'antd';
import { CameraOutlined, RedoOutlined, SwapOutlined } from '@ant-design/icons';
import { cameraSupported, compressImage, secureContext } from '../../utils/fieldDevice.js';

/**
 * Live camera capture for attendance selfies and visit photos.
 *
 * Uses the camera stream directly so the picture is taken now, not picked from the gallery.
 * Only when the browser has no camera API does it fall back to the file picker with
 * `capture`, which on phones still opens the camera.
 *
 * liveOnly: attendance selfies. Never offers the file picker (on a desktop that would be a
 * gallery/file chooser), so the only way through is a live camera frame.
 *
 * onCapture(file: File) is called with a compressed JPEG.
 */
export default function CameraCapture({ open, title = 'Take a selfie', facing = 'user', onCapture, onCancel, okText = 'Use this photo', liveOnly = false }) {
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const fileRef = useRef(null);
  const [mode, setMode] = useState(facing);
  const [error, setError] = useState('');
  const [preview, setPreview] = useState(null); // { url, blob }
  const [starting, setStarting] = useState(false);

  const stop = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  }, []);

  const start = useCallback(async (facingMode) => {
    stop();
    setError('');
    if (!secureContext()) { setError('The camera only works on a secure (https) address.'); return; }
    if (!cameraSupported()) {
      // Normal photos fall back to the file picker; a live-only selfie cannot.
      if (liveOnly) setError('This browser cannot open the camera. Use Chrome or Safari on a phone or a computer with a camera.');
      return;
    }
    setStarting(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode, width: { ideal: 1280 }, height: { ideal: 960 } },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }
    } catch (e) {
      setError(e?.name === 'NotAllowedError'
        ? 'Camera permission is blocked. Allow the camera for this site in your browser settings, then try again.'
        : e?.name === 'NotFoundError'
          ? 'No camera was found on this device. Attendance needs a live selfie from a device with a camera.'
          : 'The camera could not be started. Close other apps using it and try again.');
    } finally {
      setStarting(false);
    }
  }, [stop, liveOnly]);

  useEffect(() => {
    if (open) { setPreview(null); setMode(facing); start(facing); }
    return stop;
  }, [open, facing, start, stop]);

  useEffect(() => () => { if (preview?.url) URL.revokeObjectURL(preview.url); }, [preview]);

  const snap = async () => {
    const video = videoRef.current;
    if (!video?.videoWidth) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    // Selfies are shown mirrored; store them the way the camera sees them.
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    // Burn the capture time into the picture, so a photo is evidence of when it was taken.
    const stamp = new Date().toLocaleString('en-IN');
    ctx.font = `${Math.round(canvas.width / 32)}px sans-serif`;
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillRect(0, canvas.height - canvas.width / 18, canvas.width, canvas.width / 18);
    ctx.fillStyle = '#fff';
    ctx.fillText(stamp, 12, canvas.height - canvas.width / 60);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85));
    if (!blob) return;
    stop();
    setPreview({ url: URL.createObjectURL(blob), blob });
  };

  const pickFile = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setPreview({ url: URL.createObjectURL(file), blob: file });
  };

  const accept = async () => {
    if (!preview) return;
    const file = await compressImage(preview.blob, { name: `${mode === 'user' ? 'selfie' : 'photo'}-${Date.now()}.jpg` });
    onCapture?.(file);
  };

  const retake = () => { setPreview(null); start(mode); };
  const flip = () => { const next = mode === 'user' ? 'environment' : 'user'; setMode(next); start(next); };

  return (
    <Modal
      open={open}
      title={title}
      onCancel={() => { stop(); onCancel?.(); }}
      destroyOnHidden
      centered
      width={480}
      footer={preview ? (
        <Space>
          <Button icon={<RedoOutlined />} onClick={retake}>Retake</Button>
          <Button type="primary" onClick={accept}>{okText}</Button>
        </Space>
      ) : null}
    >
      {error && (
        <Alert
          className="mb-3"
          type="error"
          showIcon
          message={error}
          action={cameraSupported() && secureContext() ? <Button size="small" onClick={() => start(mode)}>Try again</Button> : null}
        />
      )}
      {liveOnly && !preview && !error && (
        <p className="mb-2 text-xs text-gray-500">Take a live photo now. Photos from the gallery are not accepted for attendance.</p>
      )}
      {preview ? (
        <img src={preview.url} alt="Captured" className="w-full rounded-lg" />
      ) : cameraSupported() && !error ? (
        <div className="relative overflow-hidden rounded-lg bg-black">
          <video
            ref={videoRef}
            playsInline
            muted
            className="block w-full"
            style={{ transform: mode === 'user' ? 'scaleX(-1)' : 'none', minHeight: 240 }}
          />
          <div className="absolute inset-x-0 bottom-3 flex items-center justify-center gap-3">
            <Button shape="circle" icon={<SwapOutlined />} onClick={flip} aria-label="Switch camera" />
            <Button type="primary" size="large" shape="round" icon={<CameraOutlined />} loading={starting} onClick={snap}>
              Capture
            </Button>
          </div>
        </div>
      ) : liveOnly ? null : (
        <div className="text-center">
          <p className="mb-3 text-sm text-gray-500">Open the camera to take the photo.</p>
          <input ref={fileRef} type="file" accept="image/*" capture={mode} className="hidden" onChange={pickFile} />
          <Button type="primary" size="large" icon={<CameraOutlined />} onClick={() => fileRef.current?.click()}>Open camera</Button>
        </div>
      )}
    </Modal>
  );
}
