import { describe, expect, it } from 'vitest';
import { parseWebEnvironment } from './environment';

describe('web environment validation', () => {
  it('uses the local API URL by default and accepts a configured URL', () => {
    expect(parseWebEnvironment({}).NEXT_PUBLIC_API_URL).toBe('http://localhost:4000');
    expect(
      parseWebEnvironment({ NEXT_PUBLIC_API_URL: 'https://api.example.test/' }).NEXT_PUBLIC_API_URL,
    ).toBe('https://api.example.test');
  });

  it('rejects malformed URLs and URLs containing credentials', () => {
    expect(() => parseWebEnvironment({ NEXT_PUBLIC_API_URL: 'not-a-url' })).toThrow(
      'NEXT_PUBLIC_API_URL',
    );
    expect(() =>
      parseWebEnvironment({ NEXT_PUBLIC_API_URL: 'https://user:secret@api.example.test' }),
    ).toThrow('NEXT_PUBLIC_API_URL');
  });
});
