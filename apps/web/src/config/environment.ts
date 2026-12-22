export interface WebEnvironment {
  NEXT_PUBLIC_API_URL: string;
}

export function parseWebEnvironment(
  input: Readonly<Record<string, string | undefined>>,
): WebEnvironment {
  const value = input.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';
  let parsed: URL;

  try {
    parsed = new URL(value);
  } catch {
    throw new Error('Invalid web environment configuration: NEXT_PUBLIC_API_URL');
  }

  if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password) {
    throw new Error('Invalid web environment configuration: NEXT_PUBLIC_API_URL');
  }

  return { NEXT_PUBLIC_API_URL: value.replace(/\/$/, '') };
}
