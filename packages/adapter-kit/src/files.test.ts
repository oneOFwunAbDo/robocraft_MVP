import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { localPath, mediaType, shareableFile } from './files.js';

describe('shareableFile', () => {
  it('sends files from a Downloads folder only', async () => {
    const root = await mkdtemp(join(tmpdir(), 'friday-share-'));
    await mkdir(join(root, 'Downloads'));
    const ok = join(root, 'Downloads', 'app.apk');
    const secret = join(root, '.env');
    await writeFile(ok, 'x');
    await writeFile(secret, 'KEY=1');
    await expect(shareableFile(ok)).resolves.toMatch(/Downloads\/app\.apk$/);
    await expect(shareableFile(secret)).rejects.toThrow(/Downloads folder/);
    await expect(shareableFile(join(root, 'Downloads', '..', '.env'))).rejects.toThrow(
      /Downloads folder/,
    );
    await expect(shareableFile(join(root, 'Downloads', 'missing.pdf'))).rejects.toThrow(/No file/);
  });
});

describe('localPath and mediaType', () => {
  it('reads Windows paths the way WSL sees them', () => {
    expect(localPath('C:\\Users\\me\\Downloads\\a b.pdf')).toBe(
      '/mnt/c/Users/me/Downloads/a b.pdf',
    );
    expect(localPath('/home/me/Downloads/x.png')).toBe('/home/me/Downloads/x.png');
  });

  it('knows common file types', () => {
    expect(mediaType('photo.JPG')).toBe('image/jpeg');
    expect(mediaType('app.apk')).toBe('application/vnd.android.package-archive');
    expect(mediaType('mystery.bin')).toBe('application/octet-stream');
  });
});
