import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { strings } from '../../shared/strings';
import { composeFamilyLink } from '../familyLink';
import { MembersList } from './SettingsRows';
import { canLeaveFamily, canRemoveMember, cleanMemberName } from './settingsRules';

describe('settings rules', () => {
  it('last member cannot be removed', () => {
    const html = renderToString(
      <MembersList
        members={[{ id: 'member-1', name: 'أحمد' }]}
        selfId="member-2"
        confirmingId={null}
        busyId={null}
        onAskRemove={() => undefined}
        onCancelRemove={() => undefined}
        onConfirmRemove={() => undefined}
      />,
    );

    expect(canRemoveMember(0)).toBe(true);
    expect(canRemoveMember(1)).toBe(false);
    expect(canRemoveMember(2)).toBe(true);
    expect(html).not.toContain('data-remove-member');
    expect(html).toContain(strings.settingsLastMember);

    const emptyHtml = renderToString(
      <MembersList
        members={[]}
        selfId="member-2"
        confirmingId={null}
        busyId={null}
        onAskRemove={() => undefined}
        onCancelRemove={() => undefined}
        onConfirmRemove={() => undefined}
      />,
    );
    expect(emptyHtml).not.toContain(strings.settingsLastMember);
  });

  it('last member cannot leave the family', () => {
    expect(canLeaveFamily(0)).toBe(true);
    expect(canLeaveFamily(1)).toBe(false);
    expect(canLeaveFamily(2)).toBe(true);
  });

  it('name validation trims and rejects empty or too long names', () => {
    expect(cleanMemberName('  أحمد  ')).toBe('أحمد');
    expect(cleanMemberName('   ')).toBeNull();
    expect(cleanMemberName('ا'.repeat(41))).toBeNull();
    expect(cleanMemberName('ا'.repeat(40))).toBe('ا'.repeat(40));
  });

  it('family link URL is composed from the page URL and the secret', () => {
    expect(composeFamilyLink('https://talabatna.example/?tab=cart#top', 'secret-1')).toBe(
      'https://talabatna.example/?link=secret-1',
    );
  });
});
