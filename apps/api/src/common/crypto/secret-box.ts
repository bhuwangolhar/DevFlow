import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

const ALGORITHM = 'aes-256-gcm';
const IV_BYTES = 12;
const TAG_BYTES = 16;

/**
 * For secrets the server must read back later, so hashing is not an option.
 * Stored as version.iv.tag.ciphertext; the version leaves room to rotate the scheme.
 */
export function createSecretBox(passphrase: string) {
  // Enough for a long random ENCRYPTION_KEY. A human password would need a slow KDF.
  const key = createHash('sha256').update(passphrase).digest();

  return {
    seal(plaintext: string): string {
      // A new IV every time: GCM breaks if one is reused with the same key.
      const iv = randomBytes(IV_BYTES);
      const cipher = createCipheriv(ALGORITHM, key, iv, { authTagLength: TAG_BYTES });
      const data = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
      const parts = [iv, cipher.getAuthTag(), data].map((part) => part.toString('base64url'));
      return ['v1', ...parts].join('.');
    },

    /** Throws if the value was altered or sealed with another key. */
    open(sealed: string): string {
      const [version, iv, tag, data] = sealed.split('.');
      if (version !== 'v1' || !iv || !tag || data === undefined) {
        throw new Error('Unknown secret format');
      }
      const decipher = createDecipheriv(ALGORITHM, key, Buffer.from(iv, 'base64url'), {
        // Without this, Node also accepts a shortened tag, which is far easier to forge.
        authTagLength: TAG_BYTES,
      });
      decipher.setAuthTag(Buffer.from(tag, 'base64url'));
      return Buffer.concat([
        decipher.update(Buffer.from(data, 'base64url')),
        decipher.final(),
      ]).toString('utf8');
    },
  };
}

export type SecretBox = ReturnType<typeof createSecretBox>;
