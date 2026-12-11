const HTML_ESCAPE_MAP: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

export function sanitizeText(input: string): string {
  return input.replace(/[&<>"']/g, (char) => HTML_ESCAPE_MAP[char] || char).trim();
}

const ALLOWED_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'application/pdf',
  'text/plain',
  'text/csv',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/zip',
]);

const BLOCKED_EXTENSIONS = new Set([
  'exe',
  'bat',
  'cmd',
  'sh',
  'ps1',
  'msi',
  'dll',
  'js',
  'mjs',
  'cjs',
  'vbs',
  'scr',
  'com',
  'jar',
  'php',
  'py',
]);

export function validateUploadedFile(file: {
  originalname: string;
  mimetype: string;
  size: number;
}, maxBytes: number): { valid: boolean; reason?: string } {
  const ext = file.originalname.split('.').pop()?.toLowerCase() || '';
  if (BLOCKED_EXTENSIONS.has(ext)) {
    return { valid: false, reason: `Executable or script file (.${ext}) is forbidden.` };
  }
  if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
    return { valid: false, reason: `Unsupported file type: ${file.mimetype}` };
  }
  if (file.size <= 0 || file.size > maxBytes) {
    return { valid: false, reason: `File size must be between 1 byte and ${maxBytes} bytes.` };
  }
  return { valid: true };
}
