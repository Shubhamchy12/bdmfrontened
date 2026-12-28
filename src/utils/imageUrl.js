/**
 * Convert a relative image path to a full URL.
 * Handles: /uploads/products/xyz.jpg → https://bdmbackened.onrender.com/uploads/products/xyz.jpg
 * Already absolute URLs (http/https) are returned as-is.
 * Empty/null values return empty string.
 */
import { UPLOAD_ORIGIN } from '../config/api.js';

const BACKEND_URL = UPLOAD_ORIGIN;

export function getImageUrl(path) {
  if (!path) return '';
  if (path.startsWith('http://') || path.startsWith('https://') || path.startsWith('data:')) return path;
  // Relative path like /uploads/products/xyz.jpg
  return `${BACKEND_URL}${path.startsWith('/') ? '' : '/'}${path}`;
}

export default getImageUrl;
