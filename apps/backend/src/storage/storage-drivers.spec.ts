import { LocalStorageDriver } from './local-storage.driver.js';
import { S3StorageDriver } from './s3-storage.driver.js';
import { attachmentDisposition } from './storage-driver.js';
import { cleanFileName } from '../collaboration/attachment.mapper.js';

describe('LocalStorageDriver links', () => {
  const driver = new LocalStorageDriver(
    '/tmp/x',
    'a-secret-that-is-long-enough-123456',
  );
  const tokenOf = (url: string) => url.split('/').pop()!;

  it('accepts its own link for the right operation only', async () => {
    const { url } = await driver.presignUpload(
      'files/2026/12/abc',
      { contentType: 'text/plain', sizeBytes: 3 },
      300,
    );
    const token = tokenOf(url);
    expect(driver.verify(token, 'put')).toMatchObject({
      k: 'files/2026/12/abc',
      size: 3,
    });
    expect(driver.verify(token, 'get')).toBeNull();
  });

  it('rejects tampered, foreign and expired links', async () => {
    const url = await driver.presignDownload(
      'files/2026/12/abc',
      { contentType: 'text/plain', fileName: 'a.txt' },
      300,
    );
    const [body, mac] = tokenOf(url).split('.');
    const forged = Buffer.from(
      JSON.parse(Buffer.from(body!, 'base64url').toString()) &&
        JSON.stringify({
          k: 'files/2026/12/other',
          op: 'get',
          exp: 9999999999,
        }),
    ).toString('base64url');
    expect(driver.verify(`${forged}.${mac}`, 'get')).toBeNull();
    const other = new LocalStorageDriver(
      '/tmp/x',
      'another-secret-that-is-long-enough-1',
    );
    expect(other.verify(tokenOf(url), 'get')).toBeNull();
    const expired = driver.sign({
      k: 'files/a',
      op: 'get',
      exp: Math.floor(Date.now() / 1000) - 1,
    });
    expect(driver.verify(expired, 'get')).toBeNull();
  });

  it('never resolves a path outside its folder', () => {
    expect(() => driver.filePath('../etc/passwd')).toThrow();
    expect(() => driver.filePath('files/../../x')).toThrow();
  });
});

describe('S3StorageDriver', () => {
  it('signs short-lived upload links that fix type and size', async () => {
    const driver = new S3StorageDriver({
      endpoint: 'https://example-account.r2.example.com',
      region: 'auto',
      bucket: 'inteflow-files',
      accessKeyId: 'AKIDEXAMPLE',
      secretAccessKey: 'secret',
      forcePathStyle: true,
    });
    const { url, headers } = await driver.presignUpload(
      'files/2026/12/abc',
      { contentType: 'application/pdf', sizeBytes: 42 },
      300,
    );
    const parsed = new URL(url);
    expect(parsed.pathname).toBe('/inteflow-files/files/2026/12/abc');
    expect(parsed.searchParams.get('X-Amz-Expires')).toBe('300');
    expect(parsed.searchParams.get('X-Amz-SignedHeaders')).toContain(
      'content-length',
    );
    expect(parsed.searchParams.get('X-Amz-SignedHeaders')).toContain(
      'content-type',
    );
    expect(headers).toEqual({ 'Content-Type': 'application/pdf' });

    const download = new URL(
      await driver.presignDownload(
        'files/2026/12/abc',
        { contentType: 'application/pdf', fileName: 'Plan.pdf' },
        300,
      ),
    );
    expect(download.searchParams.get('response-content-disposition')).toContain(
      'attachment;',
    );
  });
});

describe('file names', () => {
  it('strips paths and control characters and keeps the extension', () => {
    expect(cleanFileName('C:\\Users\\me\\report.pdf')).toBe('report.pdf');
    expect(cleanFileName('../../a\u0000b.txt')).toBe('ab.txt');
    const long = cleanFileName(`${'x'.repeat(300)}.docx`);
    expect(long).toHaveLength(200);
    expect(long.endsWith('.docx')).toBe(true);
    expect(attachmentDisposition('a"b.txt')).toContain('filename="a_b.txt"');
  });
});
