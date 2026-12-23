import { useState, type ReactNode } from 'react';
import type { ScreenGroupConfig } from '../../../shared/screens';
import { Button } from '../ui/Button';
import { ConfirmDialog } from '../ui/Dialog';
import { Trash2 } from '../ui/icons';
import { screensAction } from './screens-store';

/*
 * Taking a screen, or a group with screens, out. The hall's picture goes with it, so each asks first, the same words
 * everywhere (alpha.31: Screens did it at one press, its dashboard asked).
 */

function Ask({
  name,
  verb,
  label = verb,
  ariaLabel,
  asks = true,
  act,
  testId,
  children,
}: {
  name: string;
  verb: 'Remove' | 'Delete';
  label?: string;
  ariaLabel?: string;
  asks?: boolean;
  act: () => void;
  testId: string;
  children: ReactNode;
}) {
  const [asking, setAsking] = useState(false);
  return (
    <>
      <Button
        variant="danger"
        size="sm"
        icon={Trash2}
        aria-label={ariaLabel}
        onClick={() => {
          if (asks) setAsking(true);
          else act();
        }}
      >
        {label}
      </Button>
      {asking && (
        <ConfirmDialog
          title={`${verb} “${name}”?`}
          confirmLabel={verb}
          onCancel={() => {
            setAsking(false);
          }}
          onConfirm={() => {
            setAsking(false);
            act();
          }}
          testId={testId}
        >
          <p>{children}</p>
        </ConfirmDialog>
      )}
    </>
  );
}

export function RemoveScreen({ id, name, testId }: { id: string; name: string; testId: string }) {
  return (
    <Ask
      name={name}
      verb="Remove"
      ariaLabel={`Remove ${name}`}
      act={() => void screensAction(() => window.drashti.screens.removeScreen(id))}
      testId={testId}
    >
      It goes dark, and the display is no longer used. You can give it a job again in Screens.
    </Ask>
  );
}

export function DeleteGroup({ group }: { group: ScreenGroupConfig }) {
  const screens = group.screens.length;
  return (
    <Ask
      name={group.name}
      verb="Delete"
      label="Delete group"
      asks={screens > 0}
      act={() => void screensAction(() => window.drashti.screens.deleteGroup(group.id))}
      testId="group-delete-confirm"
    >
      {screens === 1 ? 'Its screen goes dark' : `Its ${String(screens)} screens go dark`}, and{' '}
      {screens === 1 ? 'the display is' : 'the displays are'} no longer used. You can give{' '}
      {screens === 1 ? 'it a job' : 'them jobs'} again in Screens.
    </Ask>
  );
}
