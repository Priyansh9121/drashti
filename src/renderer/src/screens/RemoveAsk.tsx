import { useState } from 'react';
import { screenLabels } from '../../../shared/screen-labels';
import type { ScreenConfig, ScreenGroupConfig } from '../../../shared/screens';
import { useBesideShow31 } from '../engine/show-on31';
import { Button } from '../ui/Button';
import { ConfirmDialog } from '../ui/Dialog';
import { Trash2 } from '../ui/icons';
import { screensAction, useScreens } from './screens-store';

/*
 * Taking a screen, a group with screens or a node out. The hall's picture goes with it, so each asks first and names what
 * goes dark, the same words everywhere (alpha.31: Screens did it at one press, its dashboard asked). While the show is on
 * the question stands beside LIVE, never over it.
 */

/** The question: which screens go dark at once, by the names they have in Screens, and how they come back. */
export function DarkAsk({
  title,
  confirmLabel,
  goes,
  back,
  onCancel,
  onConfirm,
  testId,
}: {
  title: string;
  confirmLabel: string;
  goes: (screen: ScreenConfig) => boolean;
  back: string;
  onCancel: () => void;
  onConfirm: () => void;
  testId: string;
}) {
  const snapshot = useScreens((s) => s.snapshot);
  const all = snapshot?.groups.flatMap((g) => g.screens) ?? [];
  const labels = screenLabels(all);
  // One that is switched off is dark already.
  const names = all.filter((s) => s.enabled && goes(s)).map((s) => `“${labels.get(s.id) ?? s.name}”`);
  return (
    <ConfirmDialog
      title={title}
      confirmLabel={confirmLabel}
      besideShow={useBesideShow31()}
      onCancel={onCancel}
      onConfirm={onConfirm}
      testId={testId}
    >
      {names.length > 0 && (
        <p className="text-fg">
          {new Intl.ListFormat('en').format(names)} {names.length === 1 ? 'goes' : 'go'} dark at once.
        </p>
      )}
      <p>{back}</p>
    </ConfirmDialog>
  );
}

export function RemoveScreen({ id, name, testId }: { id: string; name: string; testId: string }) {
  const [asking, setAsking] = useState(false);
  return (
    <>
      <Button
        variant="danger"
        size="sm"
        icon={Trash2}
        aria-label={`Remove ${name}`}
        onClick={() => {
          setAsking(true);
        }}
      >
        Remove
      </Button>
      {asking && (
        <DarkAsk
          title={`Remove “${name}”?`}
          confirmLabel="Remove"
          goes={(screen) => screen.id === id}
          back="You can use its display again in Screens."
          onCancel={() => {
            setAsking(false);
          }}
          onConfirm={() => {
            setAsking(false);
            void screensAction(() => window.drashti.screens.removeScreen(id));
          }}
          testId={testId}
        />
      )}
    </>
  );
}

export function DeleteGroup({ group }: { group: ScreenGroupConfig }) {
  const [asking, setAsking] = useState(false);
  const act = () => {
    setAsking(false);
    void screensAction(() => window.drashti.screens.deleteGroup(group.id));
  };
  return (
    <>
      <Button
        variant="danger"
        size="sm"
        icon={Trash2}
        onClick={() => {
          // Nothing goes dark with an empty one.
          if (group.screens.length > 0) setAsking(true);
          else act();
        }}
      >
        Delete group
      </Button>
      {asking && (
        <DarkAsk
          title={`Delete “${group.name}”?`}
          confirmLabel="Delete"
          goes={(screen) => screen.groupId === group.id}
          back="You can use its displays again in Screens."
          onCancel={() => {
            setAsking(false);
          }}
          onConfirm={act}
          testId="group-delete-confirm"
        />
      )}
    </>
  );
}
