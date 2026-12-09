import { type ReactNode, type RefObject, useEffect, useRef } from 'react';
import { strings } from '../../shared/strings';
import type { MemberSummary } from '../api';
import { readableInk } from '../ink';
import type { SwipeAction, SwipeActions, SwipeSide } from '../swipeActions';

interface SettingsSectionProps {
  readonly title: string;
  readonly icon: string;
  readonly color: string;
  readonly children: ReactNode;
}

/** One saturated appliqué heading over a group of stitched setting rows. */
export function SettingsSection({ title, icon, color, children }: SettingsSectionProps) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="flex items-center gap-2 text-xl font-black">
        <span
          aria-hidden="true"
          className="flex h-10 w-10 items-center justify-center rounded-xl text-xl leading-none"
          style={{ backgroundColor: color, color: readableInk(color) }}
        >
          {icon}
        </span>
        {title}
      </h2>
      <div className="flex flex-col gap-2">{children}</div>
    </section>
  );
}

interface SettingsRowProps {
  readonly icon: string;
  readonly label: string;
  readonly color: string;
  readonly hint?: string;
  readonly control?: ReactNode;
  readonly children?: ReactNode;
}

/** A white patch with a dashed running stitch in the section colour. */
export function SettingsRow({ icon, label, color, hint, control, children }: SettingsRowProps) {
  return (
    <div
      className="rounded-2xl border-2 border-dashed bg-white p-3 text-[#1c2a5e] dark:bg-[#16204a] dark:text-[#f7f1e3]"
      style={{ borderColor: color }}
    >
      <div className="flex min-h-12 items-center gap-3">
        <span
          aria-hidden="true"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-2xl leading-none"
          style={{ backgroundColor: `${color}1f` }}
        >
          {icon}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-lg font-bold leading-tight">{label}</p>
          {hint === undefined ? null : (
            <p className="mt-0.5 text-sm font-semibold opacity-70">{hint}</p>
          )}
        </div>
        {control}
      </div>
      {children === undefined ? null : <div className="mt-3">{children}</div>}
    </div>
  );
}

interface Choice<T extends string> {
  readonly id: T;
  readonly label: string;
}

interface ChoiceGroupProps<T extends string> {
  readonly label: string;
  readonly choices: readonly Choice<T>[];
  readonly value: T;
  readonly onChange: (value: T) => void;
}

/** A segmented choice: madder red marks the active stitch. */
export function ChoiceGroup<T extends string>({
  label,
  choices,
  value,
  onChange,
}: ChoiceGroupProps<T>) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {choices.map((choice) => (
        <button
          key={choice.id}
          type="button"
          aria-pressed={choice.id === value}
          onClick={() => onChange(choice.id)}
          className={`min-h-12 rounded-full px-4 text-base font-bold ${
            choice.id === value
              ? 'bg-[#b3261e] text-[#f7f1e3]'
              : 'border-2 border-[#1c2a5e]/15 bg-white dark:border-[#f7f1e3]/20 dark:bg-[#101733]'
          }`}
        >
          {choice.label}
        </button>
      ))}
    </div>
  );
}

const swipeActionChoices: readonly { readonly id: SwipeAction; readonly label: string }[] = [
  { id: 'bought', label: strings.detailBought },
  { id: 'later', label: strings.detailLater },
  { id: 'remove', label: strings.swipeActionRemove },
  { id: 'none', label: strings.swipeActionNone },
];

interface SwipeActionRowsProps {
  readonly actions: SwipeActions;
  readonly color: string;
  readonly onChange: (side: SwipeSide, action: SwipeAction) => void;
}

/** One row per physical side; each side picks its own action. */
export function SwipeActionRows({ actions, color, onChange }: SwipeActionRowsProps) {
  return (
    <>
      <SettingsRow icon="➡️" label={strings.settingsSwipeRight} color={color}>
        <ChoiceGroup
          label={strings.settingsSwipeRight}
          choices={swipeActionChoices}
          value={actions.right}
          onChange={(action) => onChange('right', action)}
        />
      </SettingsRow>
      <SettingsRow icon="⬅️" label={strings.settingsSwipeLeft} color={color}>
        <ChoiceGroup
          label={strings.settingsSwipeLeft}
          choices={swipeActionChoices}
          value={actions.left}
          onChange={(action) => onChange('left', action)}
        />
      </SettingsRow>
    </>
  );
}

interface FamilyLinkPanelProps {
  readonly linkUrl: string | null;
  readonly confirming: boolean;
  readonly busy: boolean;
  readonly status: string | null;
  readonly onShare: () => void;
  readonly onCopy: () => void;
  readonly onAskRegenerate: () => void;
  readonly onCancelRegenerate: () => void;
  readonly onConfirmRegenerate: () => void;
  readonly inputRef: RefObject<HTMLInputElement | null>;
  readonly regenerateRef: RefObject<HTMLButtonElement | null>;
}

/**
 * The saved Family link, or the rotate-and-show fallback for a phone that
 * joined before the link was kept locally. The old warning only appears after
 * the Member deliberately asks for a new link.
 */
export function FamilyLinkPanel({
  linkUrl,
  confirming,
  busy,
  status,
  onShare,
  onCopy,
  onAskRegenerate,
  onCancelRegenerate,
  onConfirmRegenerate,
  inputRef,
  regenerateRef,
}: FamilyLinkPanelProps) {
  if (linkUrl === null) {
    return confirming ? (
      <LinkConfirm busy={busy} onCancel={onCancelRegenerate} onConfirm={onConfirmRegenerate} />
    ) : (
      <button
        ref={regenerateRef}
        type="button"
        onClick={onAskRegenerate}
        className="min-h-12 w-full rounded-xl border-2 border-[#1f7a4d] px-4 text-base font-bold text-[#1f7a4d] dark:border-[#7dd3a8] dark:text-[#7dd3a8]"
      >
        {strings.settingsLinkShow}
      </button>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <input
        ref={inputRef}
        readOnly
        dir="ltr"
        value={linkUrl}
        aria-label={strings.familyLink}
        onFocus={(event) => event.currentTarget.select()}
        className="min-h-12 w-full rounded-xl border-2 border-[#1f7a4d]/40 bg-white px-3 text-sm font-semibold dark:bg-[#101733]"
      />
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={onShare}
          className="min-h-12 rounded-xl bg-[#1f7a4d] px-4 text-base font-black text-[#f7f1e3]"
        >
          {strings.settingsLinkShare}
        </button>
        <button
          type="button"
          onClick={onCopy}
          className="min-h-12 rounded-xl border-2 border-[#1f7a4d] px-4 text-base font-bold text-[#1f7a4d] dark:border-[#7dd3a8] dark:text-[#7dd3a8]"
        >
          {strings.settingsLinkCopy}
        </button>
      </div>
      {status === null ? null : (
        <p role="status" className="text-sm font-bold">
          {status}
        </p>
      )}
      {confirming ? (
        <LinkConfirm busy={busy} onCancel={onCancelRegenerate} onConfirm={onConfirmRegenerate} />
      ) : (
        <button
          ref={regenerateRef}
          type="button"
          onClick={onAskRegenerate}
          className="min-h-12 w-full rounded-xl border-2 border-[#1f7a4d] px-4 text-base font-bold text-[#1f7a4d] dark:border-[#7dd3a8] dark:text-[#7dd3a8]"
        >
          {strings.settingsLinkMakeNew}
        </button>
      )}
    </div>
  );
}

interface LinkConfirmProps {
  readonly busy: boolean;
  readonly onCancel: () => void;
  readonly onConfirm: () => void;
}

function LinkConfirm({ busy, onCancel, onConfirm }: LinkConfirmProps) {
  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm font-bold">{strings.settingsLinkWarning}</p>
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          autoFocus
          onClick={onCancel}
          className="min-h-12 rounded-xl bg-white px-4 text-base font-bold dark:bg-[#101733]"
        >
          {strings.settingsLinkCancel}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={onConfirm}
          className="min-h-12 rounded-xl bg-[#b3261e] px-4 text-base font-bold text-[#f7f1e3] disabled:opacity-50"
        >
          {strings.settingsLinkConfirm}
        </button>
      </div>
    </div>
  );
}

interface MembersListProps {
  readonly members: readonly MemberSummary[];
  readonly selfId: string | null;
  readonly confirmingId: string | null;
  readonly busyId: string | null;
  readonly onAskRemove: (id: string) => void;
  readonly onCancelRemove: () => void;
  readonly onConfirmRemove: (id: string) => void;
}

/**
 * The Family roster.
 * The remove control is never rendered for the last Member or for this phone: leaving is a separate row, not a remove.
 */
export function MembersList({
  members,
  selfId,
  confirmingId,
  busyId,
  onAskRemove,
  onCancelRemove,
  onConfirmRemove,
}: MembersListProps) {
  const onlyMember = members.length === 1;
  const previousConfirming = useRef<string | null>(null);

  useEffect(() => {
    const previous = previousConfirming.current;
    if (previous !== null && confirmingId === null) {
      document.querySelector<HTMLButtonElement>(`[data-remove-member="${previous}"]`)?.focus();
    }
    previousConfirming.current = confirmingId;
  }, [confirmingId]);

  return (
    <div className="flex flex-col gap-2">
      {onlyMember ? (
        <p
          role="status"
          className="rounded-xl bg-[#e8a317]/20 px-3 py-2 text-sm font-bold text-[#1c2a5e] dark:text-[#f7f1e3]"
        >
          {strings.settingsLastMember}
        </p>
      ) : null}
      <ul className="flex flex-col gap-2">
        {members.map((member) => (
          <li
            key={member.id}
            className="flex min-h-12 flex-wrap items-center gap-2 rounded-xl bg-[#1c2a5e]/5 px-3 py-2 dark:bg-white/5"
          >
            <span aria-hidden="true" className="text-2xl leading-none">
              👤
            </span>
            <span className="min-w-0 flex-1 truncate text-base font-bold">{member.name}</span>
            {member.id === selfId ? (
              <span className="rounded-full bg-[#1c2a5e] px-2.5 py-1 text-xs font-black text-[#f7f1e3] dark:bg-[#2f3f7a]">
                {strings.settingsYou}
              </span>
            ) : null}
            {member.id === selfId || onlyMember ? null : confirmingId === member.id ? (
              <div
                role="group"
                aria-label={strings.settingsRemoveQuestion}
                className="flex w-full flex-wrap items-center justify-end gap-2"
              >
                <span className="text-sm font-bold">{strings.settingsRemoveQuestion}</span>
                <button
                  type="button"
                  disabled={busyId === member.id}
                  onClick={() => onConfirmRemove(member.id)}
                  className="min-h-12 rounded-xl bg-[#b3261e] px-3 text-sm font-black text-[#f7f1e3] disabled:opacity-50"
                >
                  {strings.settingsRemoveConfirm}
                </button>
                <button
                  type="button"
                  autoFocus
                  onClick={onCancelRemove}
                  className="min-h-12 rounded-xl bg-white px-3 text-sm font-bold dark:bg-[#101733]"
                >
                  {strings.settingsRemoveCancel}
                </button>
              </div>
            ) : (
              <button
                type="button"
                data-remove-member={member.id}
                aria-label={`${strings.settingsRemove} ${member.name}`}
                onClick={() => onAskRemove(member.id)}
                className="min-h-12 rounded-xl border-2 border-[#b3261e] px-3 text-sm font-bold text-[#b3261e] dark:border-[#f2a19b] dark:text-[#f2a19b]"
              >
                {strings.settingsRemove}
              </button>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
