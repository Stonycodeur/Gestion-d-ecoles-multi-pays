import { attachmentDisposition, safeContentType } from './safe-download';

describe('safe downloads of user-uploaded files', () => {
  it('serves active content as an opaque download', () => {
    for (const t of ['text/html', 'TEXT/HTML; charset=utf-8', 'image/svg+xml', 'application/xhtml+xml', 'text/javascript', 'application/x-msdownload', '', undefined, 'text/html\r\nSet-Cookie: x=1'])
      expect(safeContentType(t as string)).toBe('application/octet-stream');
  });
  it('keeps the ordinary document types', () => {
    expect(safeContentType('application/pdf')).toBe('application/pdf'); expect(safeContentType('Image/PNG; foo=bar')).toBe('image/png');
  });
  it('always forces a download and cannot be used to inject headers or break the quoting', () => {
    const d = attachmentDisposition('a"b\r\nSet-Cookie: x=1;/../é.html');
    expect(d.startsWith('attachment; filename="')).toBe(true); expect(d).not.toMatch(/[\r\n]/); expect(d.split('"').length).toBe(3);
    expect(d).toContain("filename*=UTF-8''");
  });
});
