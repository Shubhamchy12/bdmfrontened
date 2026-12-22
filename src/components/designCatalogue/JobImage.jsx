import { useEffect, useRef, useState } from 'react';
import catalogueImportService from '../../services/catalogueImportService.js';

// Review images live in a private folder on the server and need the login token, so they are
// downloaded as blobs. Each image is fetched once (only when it scrolls near the screen) and
// reused until the import dialog closes.
const cache = new Map(); // key -> object URL
const pending = new Map(); // key -> Promise<object URL>

export function clearImageCache() {
  cache.forEach((url) => URL.revokeObjectURL(url));
  cache.clear();
  pending.clear();
}

export default function JobImage({ jobId, imageId, thumb = true, alt = '', className = '', style, onClick, fit = 'cover' }) {
  const key = `${jobId}/${imageId}/${thumb ? 't' : 'f'}`;
  const holder = useRef(null);
  const [src, setSrc] = useState(() => cache.get(key) || '');
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (cache.has(key)) { setSrc(cache.get(key)); return undefined; }
    setSrc('');
    setFailed(false);
    let alive = true;
    const load = () => {
      let request = pending.get(key);
      if (!request) {
        request = catalogueImportService.imageBlob(jobId, imageId, thumb)
          .then((blob) => { const url = URL.createObjectURL(blob); cache.set(key, url); return url; })
          .finally(() => pending.delete(key));
        pending.set(key, request);
      }
      request.then((url) => { if (alive) setSrc(url); }).catch(() => { if (alive) setFailed(true); });
    };
    const el = holder.current;
    if (!el || typeof IntersectionObserver === 'undefined') { load(); return () => { alive = false; }; }
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) { observer.disconnect(); load(); }
    }, { rootMargin: '400px' });
    observer.observe(el);
    return () => { alive = false; observer.disconnect(); };
  }, [key, jobId, imageId, thumb]);

  return (
    <div ref={holder} className={`bg-gray-100 overflow-hidden flex items-center justify-center ${className}`} style={style} onClick={onClick}>
      {src
        ? <img src={src} alt={alt} className={`w-full h-full ${fit === 'contain' ? 'object-contain' : 'object-cover'}`} draggable={false} />
        : <span className="text-xs text-gray-400">{failed ? 'Image not available' : 'Loading...'}</span>}
    </div>
  );
}
