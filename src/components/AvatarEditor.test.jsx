// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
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
});
