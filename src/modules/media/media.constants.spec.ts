import { detectVideoContentType } from './media.constants';

const iso = (brand: string) =>
  Buffer.concat([
    Buffer.from([0, 0, 0, 0x18]),
    Buffer.from(`ftyp${brand}`, 'latin1'),
    Buffer.alloc(8),
  ]);

describe('detectVideoContentType', () => {
  it('recognises MP4 brands and QuickTime', () => {
    expect(detectVideoContentType(iso('isom'))).toBe('video/mp4');
    expect(detectVideoContentType(iso('mp42'))).toBe('video/mp4');
    expect(detectVideoContentType(iso('qt  '))).toBe('video/quicktime');
  });

  it('recognises WebM (EBML with DocType webm) but not other Matroska files', () => {
    const ebml = Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42, 0x82, 0x84]);
    expect(
      detectVideoContentType(
        Buffer.concat([ebml, Buffer.from('webm', 'latin1')]),
      ),
    ).toBe('video/webm');
    expect(
      detectVideoContentType(
        Buffer.concat([ebml, Buffer.from('matroska', 'latin1')]),
      ),
    ).toBeUndefined();
  });

  it('leaves image brands and other files alone', () => {
    expect(detectVideoContentType(iso('avif'))).toBeUndefined();
    expect(detectVideoContentType(iso('heic'))).toBeUndefined();
    expect(
      detectVideoContentType(Buffer.from('%PDF-1.7', 'latin1')),
    ).toBeUndefined();
    expect(detectVideoContentType(Buffer.alloc(3))).toBeUndefined();
  });
});
