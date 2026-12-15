// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach, beforeAll, afterAll } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const saveAvatar = vi.fn();
const removeAvatar = vi.fn(async () => {});
vi.mock('../lib/avatar', async (orig) => ({ ...(await orig()), saveAvatar, removeAvatar }));
const { default: AvatarEditor } = await import('./AvatarEditor.jsx');

let root;
afterEach(() => {
  act(() => root?.unmount());
  document.body.innerHTML = '';
  vi.clearAllMocks();
});

async function render(props) {
  const host = document.createElement('div');
  document.body.appendChild(host);
  await act(async () => {
    root = createRoot(host);
    root.render(<AvatarEditor uid="u1" hasPhoto onClose={() => {}} {...props} />);
  });
}
const button = (text) => [...document.body.querySelectorAll('button')].find((b) => b.textContent.trim() === text);

describe('AvatarEditor', () => {
  it('removes the picture right away by default', async () => {
    const onSaved = vi.fn();
    await render({ onSaved });
    await act(async () => button('Remove picture').click());
    expect(removeAvatar).toHaveBeenCalledWith('u1');
    expect(onSaved).toHaveBeenCalledWith(null);
  });

  it('with onStage (Edit Profile) only hands Remove back, saving nothing', async () => {
    const onStage = vi.fn();
    const onClose = vi.fn();
    await render({ onStage, onClose });
    await act(async () => button('Remove picture').click());
    expect(onStage).toHaveBeenCalledWith(null);
    expect(onClose).toHaveBeenCalled();
    expect(removeAvatar).not.toHaveBeenCalled();
    expect(saveAvatar).not.toHaveBeenCalled();
  });

  describe('Try again', () => {
    // jsdom has no image decoding or canvas: a stand-in Image that fails the
    // first time when told to, and a canvas that hands back a blob.
    const images = { failNext: false };
    const RealImage = globalThis.Image;
    beforeAll(() => {
      globalThis.Image = class {
        naturalWidth = 400;
        naturalHeight = 300;
        set src(v) {
          const fail = images.failNext;
          images.failNext = false;
          setTimeout(() => (fail ? this.onerror?.() : this.onload?.()), 0);
        }
      };
      URL.createObjectURL = () => 'blob:pic';
      URL.revokeObjectURL = () => {};
      HTMLCanvasElement.prototype.getContext = () => ({ drawImage: () => {} });
      HTMLCanvasElement.prototype.toBlob = (cb) => cb(new Blob(['jpeg'], { type: 'image/jpeg' }));
    });
    afterAll(() => {
      globalThis.Image = RealImage;
    });
    const pick = async () => {
      const input = document.body.querySelectorAll('input[type=file]')[1];
      const file = new File(['x'], 'me.jpg', { type: 'image/jpeg' });
      Object.defineProperty(input, 'files', { value: [file], configurable: true });
      await act(async () => input.dispatchEvent(new Event('change', { bubbles: true })));
      await act(async () => new Promise((r) => setTimeout(r, 5)));
    };
    const tryAgain = () => [...document.body.querySelectorAll('button')].find((b) => /try again/i.test(b.textContent));

    it('a photo that failed to open opens again', async () => {
      images.failNext = true;
      await render();
      await pick();
      expect(document.body.textContent).toContain("Couldn't open that photo");
      await act(async () => tryAgain().click());
      await act(async () => new Promise((r) => setTimeout(r, 5)));
      expect(document.body.textContent).toContain('Move and zoom');
      expect(document.body.textContent).not.toContain("Couldn't open that photo");
    });

    it("a picture that didn't save is sent again", async () => {
      saveAvatar.mockRejectedValueOnce(new Error('offline')).mockResolvedValue('https://x/a.jpg');
      const onSaved = vi.fn();
      await render({ onSaved });
      await pick();
      await act(async () => button('Save').click());
      expect(document.body.textContent).toContain("Couldn't save your picture");
      await act(async () => tryAgain().click());
      expect(saveAvatar).toHaveBeenCalledTimes(2);
      expect(saveAvatar.mock.calls[1][0]).toBe('u1');
      expect(onSaved).toHaveBeenCalledWith('https://x/a.jpg');
    });
  });
});
