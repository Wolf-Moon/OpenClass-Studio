// Limits apply to binary files, not the larger Base64 strings sent over IPC.
export const imageLimit = 50 * 1024 * 1024;
export const fontLimit = 100 * 1024 * 1024;

export function base64ByteLength(payload: string) {
  return (payload.length / 4) * 3 - (payload.endsWith('==') ? 2 : payload.endsWith('=') ? 1 : 0);
}
