import 'fake-indexeddb/auto';
import { createRef } from 'react';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { strings } from '../../shared/strings';
import { clearLocalData, getSetting, writeSetting } from '../db';
import { composeFamilyLink } from '../familyLink';
import { regenerateAndRememberLink } from '../familyLinkStorage';
import { createSyncClient } from '../sync';
import { FamilyLinkPanel, MembersList, SwipeActionRows } from './SettingsRows';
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

describe('settings rows', () => {
  it('renders both swipe rows', () => {
    const html = renderToString(
      <SwipeActionRows
        actions={{ right: 'bought', left: 'later' }}
        color="#b3261e"
        onChange={() => undefined}
      />,
    );

    expect(html.match(/role="group"/g)).toHaveLength(2);
    expect(html).toContain(strings.settingsSwipeRight);
    expect(html).toContain(strings.settingsSwipeLeft);
    for (const label of [
      strings.detailBought,
      strings.detailLater,
      strings.swipeActionRemove,
      strings.swipeActionNone,
    ]) {
      expect(html.split(label)).toHaveLength(3);
    }
    expect(html.match(/aria-pressed="true"/g)).toHaveLength(2);
  });
});

describe('saved Family link', () => {
  const savedUrl = 'https://talabatna.example/?link=saved-secret';

  beforeEach(async () => {
    await clearLocalData();
  });

  afterEach(async () => {
    await clearLocalData();
  });

  function renderPanel(linkUrl: string | null): string {
    return renderToString(
      <FamilyLinkPanel
        linkUrl={linkUrl}
        confirming={false}
        busy={false}
        status={null}
        onShare={() => undefined}
        onCopy={() => undefined}
        onAskRegenerate={() => undefined}
        onCancelRegenerate={() => undefined}
        onConfirmRegenerate={() => undefined}
        inputRef={createRef<HTMLInputElement>()}
        regenerateRef={createRef<HTMLButtonElement>()}
      />,
    );
  }

  it('shows the saved link', () => {
    const html = renderPanel(savedUrl);

    expect(html).toContain(savedUrl);
    expect(html).toContain(strings.settingsLinkShare);
    expect(html).toContain(strings.settingsLinkCopy);
    expect(html).toContain(strings.settingsLinkMakeNew);
    expect(html).not.toContain(strings.settingsLinkWarning);
  });

  it('regenerate replaces the saved link', async () => {
    await writeSetting('familyLinkSecret', 'old-secret');

    const secret = await regenerateAndRememberLink('token-1', async () => 'new-secret');

    expect(secret).toBe('new-secret');
    expect(await getSetting('familyLinkSecret')).toBe('new-secret');
  });

  it('signing out clears the saved link', async () => {
    await writeSetting('familyLinkSecret', 'saved-secret');

    const client = createSyncClient();
    await client.signOut();

    expect(await getSetting('familyLinkSecret')).toBeUndefined();
  });
});
