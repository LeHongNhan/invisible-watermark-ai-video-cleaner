import { describe, it, expect } from 'vitest';
import { defaultName, outputName, validateNames } from '../src/lib/names';
describe('Tên đầu ra', () => {
  it('dùng hậu tố mặc định và quản lý phần mở rộng', () => {
    expect(defaultName('video01.mov')).toBe('video01-clean');
    expect(outputName('video01.mov', '', 'mp4')).toBe('video01-clean.mp4');
    expect(outputName('a.mp4', 'Tên mới.mp4', 'webm')).toBe('Tên mới.webm');
  });
  it.each(['CON', 'lpt1.txt', 'bad/', 'bad\\name', 'bad:name', 'bad?', 'bad.', 'x'.repeat(256), 'nul.log'])('chặn tên Windows không hợp lệ: %s', name => {
    expect(() => outputName('a.mp4', name, 'mp4')).toThrow();
  });
  it('phát hiện tên trùng và giữ tên kết quả đã xuất', () => {
    const items = [{ id: '1', file: new File([], 'a.mp4'), outputName: 'Một' }, { id: '2', file: new File([], 'b.mp4'), outputName: 'một' }];
    expect(() => validateNames(items, 'mp4')).toThrow('Trùng tên');
    expect(validateNames([{ ...items[0], result: { name: 'giữ.webm' } }], 'mp4').get('1')).toBe('giữ.webm');
  });
});

