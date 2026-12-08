import { describe, it, expect } from 'vitest';
import { APP_HELP } from './appHelp.js';
import { USERNAME_COOLDOWN_DAYS, DISPLAY_NAME_MAX } from '../../src/lib/friends.js';
import { BIO_MAX } from '../../src/lib/editProfile.js';

// Mapr explains Edit Profile from APP_HELP, so its numbers follow the code.
describe('APP_HELP on Edit Profile', () => {
  it('quotes the name, handle and bio limits and the handle cooldown', () => {
    expect(APP_HELP).toContain('- Edit Profile (December 2026)');
    expect(APP_HELP).toContain(`your name (up to ${DISPLAY_NAME_MAX} characters`);
    expect(APP_HELP).toContain('3 to 30 lowercase letters, numbers, _ or .');
    expect(APP_HELP).toContain(`once every ${USERNAME_COOLDOWN_DAYS} days`);
    expect(APP_HELP).toContain(`a bio (up to ${BIO_MAX} characters`);
  });
});
