import type {
  DoseLog,
  PatientProfile,
  ReminderSettings,
  StoredMedicine,
  StoredPrescription,
  StoredReminder,
} from '../services/db';

export interface PillSyncBackupData {
  schemaVersion: 1;
  exportedAt: string;
  profiles: PatientProfile[];
  prescriptions: StoredPrescription[];
  medicines: StoredMedicine[];
  reminders: StoredReminder[];
  doseLogs: DoseLog[];
  reminderSettings: ReminderSettings | null;
}

export interface PillSyncBackupEnvelope {
  format: 'pillsync-encrypted-backup';
  version: 1;
  createdAt: string;
  payload: string;
}

const BACKUP_SALT = 'PillSync_Portable_Backup_Salt_v1';

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function deriveBackupKey(passphrase: string): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const keyMaterial = await globalThis.crypto.subtle.importKey(
    'raw',
    enc.encode(passphrase),
    { name: 'PBKDF2' },
    false,
    ['deriveKey']
  );
  return globalThis.crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: enc.encode(BACKUP_SALT),
      iterations: 100000,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

/**
 * Encrypt a PillSync user snapshot with a user-supplied passphrase into a portable JSON string.
 */
export async function sealBackupPayload(
  data: PillSyncBackupData,
  passphrase: string
): Promise<string> {
  const cleanPass = passphrase.trim();
  if (cleanPass.length < 4) {
    throw new Error('Passphrase must be at least 4 characters.');
  }

  const key = await deriveBackupKey(cleanPass);
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(JSON.stringify(data));
  const ciphertext = await globalThis.crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    encoded
  );

  const envelope: PillSyncBackupEnvelope = {
    format: 'pillsync-encrypted-backup',
    version: 1,
    createdAt: new Date().toISOString(),
    payload: `ENC_AES_GCM:${bytesToBase64(iv)}:${bytesToBase64(new Uint8Array(ciphertext))}`,
  };

  return JSON.stringify(envelope, null, 2);
}

/**
 * Decrypt and validate a portable PillSync backup JSON string using the backup passphrase.
 */
export async function unsealBackupPayload(
  rawJson: string,
  passphrase: string
): Promise<PillSyncBackupData> {
  const cleanPass = passphrase.trim();
  if (!cleanPass) {
    throw new Error('Enter the backup passphrase to restore.');
  }

  let envelope: PillSyncBackupEnvelope;
  try {
    envelope = JSON.parse(rawJson);
  } catch {
    throw new Error('Backup file is not valid JSON.');
  }

  if (
    !envelope ||
    envelope.format !== 'pillsync-encrypted-backup' ||
    typeof envelope.payload !== 'string' ||
    !envelope.payload.startsWith('ENC_AES_GCM:')
  ) {
    throw new Error('Unrecognized PillSync backup file format.');
  }

  const parts = envelope.payload.split(':');
  if (parts.length !== 3) {
    throw new Error('Backup payload is corrupted.');
  }

  let decryptedBuffer: ArrayBuffer;
  try {
    const iv = base64ToBytes(parts[1]);
    const cipherBytes = base64ToBytes(parts[2]);
    const key = await deriveBackupKey(cleanPass);
    decryptedBuffer = await globalThis.crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: iv as Uint8Array<ArrayBuffer> },
      key,
      cipherBytes as Uint8Array<ArrayBuffer>
    );
  } catch {
    throw new Error('Incorrect passphrase or corrupted backup file.');
  }

  const parsed = JSON.parse(new TextDecoder().decode(decryptedBuffer)) as PillSyncBackupData;
  if (
    !parsed ||
    parsed.schemaVersion !== 1 ||
    !Array.isArray(parsed.profiles) ||
    !Array.isArray(parsed.prescriptions) ||
    !Array.isArray(parsed.medicines) ||
    !Array.isArray(parsed.reminders)
  ) {
    throw new Error('Backup contents failed schema validation.');
  }

  return parsed;
}
