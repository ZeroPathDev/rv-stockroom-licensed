import { createPublicKey, verify } from 'node:crypto';
import { readFileSync } from 'node:fs';

const vendorKey = createPublicKey(readFileSync(new URL('./license-public.pem', import.meta.url)));

// A license is `<base64url JSON payload>.<base64url Ed25519 signature>`, issued by the vendor.
export function loadLicense(raw) {
  if (typeof raw !== 'string' || !raw.includes('.')) throw new Error('LICENSE_KEY is required');
  const [payload, signature] = raw.trim().split('.');
  if (!verify(null, Buffer.from(payload), vendorKey, Buffer.from(signature, 'base64url'))) {
    throw new Error('LICENSE_KEY signature is not valid');
  }
  const license = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
  if (new Date(license.expires) < new Date()) throw new Error('LICENSE_KEY has expired');
  return license;
}
