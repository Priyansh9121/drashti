import { useEffect, useState } from 'react';
import { DEFAULT_NODE_PORT, type NodeInfo, type NodePairingOffer } from '../../../shared/nodes/nodes';
import { REPORT_PRIVATE_ATTR } from '../../../shared/help/report-private';
import type { NodeDisplays, ScreenGroupConfig } from '../../../shared/screens/screens';
import { connectNodes, nodesAction, useNodes } from '../nodes/nodes-store';
import { insetCard } from '../ui/lists/cards';
import { CodeShown } from '../ui/numbers/CodeBoxes';
import { Badge } from '../ui/drawing/Badge';
import { Button } from '../ui/buttons/Button';
import { ConfirmDialog } from '../ui/dialogs/Dialog';
import { Plus, Trash2 } from '../ui/drawing/icons';
import { Notice } from '../ui/dialogs/Notice';
import { Checkbox } from '../ui/buttons/Toggle';
import { Faces } from '../ui/drawing/Faces';
import { SectionTitle } from '../ui/panels/Panel';
import { DisplayRow } from './DisplayRow';
import { DarkAsk } from './RemoveAsk';
import { screensAction, useScreens } from './screens-store';

/*
 * Output nodes in Screens (Session 13): pairing one (a code and this
 * computer's address to type on the node), and each node with the displays
 * it reported, which go into screen groups like this computer's own.
 */

const timeOf = (iso: string | null) =>
  iso ? new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '';

function useSecondsLeft(until: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => {
      setNow(Date.now());
    }, 1000);
    return () => {
      clearInterval(t);
    };
  }, []);
  return Math.max(0, Math.round((until - now) / 1000));
}

export function PairingCard({ pairing }: { pairing: NodePairingOffer }) {
  const left = useSecondsLeft(pairing.expiresAt);
  // The port only when it is not the one a node takes by itself.
  const [first = 'this computer', ...others] = pairing.addresses.map((address) =>
    pairing.port === DEFAULT_NODE_PORT ? address : `${address}:${pairing.port}`,
  );
  return (
    <div className="space-y-2 rounded-lg border border-accent bg-panel px-4 py-3" data-testid="node-pairing">
      <p className="text-sm">On the node, in its window, type Main’s address and this code:</p>
      <div className="flex flex-wrap items-baseline gap-x-8 gap-y-2">
        <div>
          <div className="text-xs text-muted">Main’s address</div>
          <div className="font-mono text-lg" data-testid="node-pairing-address">
            {first}
          </div>
          {others.length > 0 && <div className="text-xs text-muted">or {others.join(', ')}</div>}
        </div>
        <div>
          <div className="text-xs text-muted">Code</div>
          <CodeShown
            code={pairing.code}
            className="h-12 w-72 text-3xl font-bold"
            data-testid="node-pairing-code"
            data-a11y-picture=""
            {...{ [REPORT_PRIVATE_ATTR]: '' }}
          />
        </div>
      </div>
      <div className="flex items-center gap-3 text-xs text-muted">
        <span>
          Works once, for {Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')} more.
        </span>
        <Button
          size="sm"
          variant="ghost"
          onClick={() => void nodesAction(() => window.drashti.nodes.cancelPairing())}
        >
          Cancel
        </Button>
      </div>
    </div>
  );
}

function NodeCard({
  node,
  displays,
  groups,
}: {
  node: NodeInfo;
  displays: NodeDisplays | undefined;
  groups: ScreenGroupConfig[];
}) {
  const [removing, setRemoving] = useState(false);
  const snapshot = useScreens((s) => s.snapshot);
  const mine = (snapshot?.groups ?? []).flatMap((g) => g.screens).filter((sc) => sc.nodeId === node.id);
  const usedBy = (displayId: number) =>
    mine.find(
      (sc) =>
        snapshot?.status.find((st) => st.screenId === sc.id)?.displayId === displayId ||
        sc.displayKey?.id === displayId,
    )?.name ?? null;
  return (
    <li {...insetCard('space-y-2')} data-testid="node-card" data-node={node.id}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-bold">{node.name}</span>
        <Badge tone={node.online ? 'success' : 'warning'} data-testid="node-online">
          {node.online ? 'Online' : 'Offline'}
        </Badge>
        {node.since && (
          <span className="text-xs text-muted">
            {node.online ? 'since' : 'since'} {timeOf(node.since)}
          </span>
        )}
        <span className="flex-1" />
        <Button
          variant="danger"
          size="sm"
          icon={Trash2}
          onClick={() => {
            setRemoving(true);
          }}
        >
          Remove
        </Button>
      </div>
      <div className="space-y-1 border-t border-line pt-2">
        <Checkbox
          label="Shared show view"
          checked={node.controller ?? false}
          onChange={(event) => {
            const on = event.target.checked;
            void nodesAction(() => window.drashti.nodes.setController(node.id, on));
          }}
        />
        <p className="text-xs text-muted">
          Shows LIVE and NEXT on that computer too, and lets it press what you tick below.
        </p>
      </div>
      {node.controller && (
        <fieldset className="space-y-2 border-t border-line pt-2">
          <legend className="d-label">What that computer may press</legend>
          {(
            [
              {
                id: 'show',
                label: 'Show controls',
                words: 'Next, Back and playlist steps; Clear all, Put it back, Black-out and Wallpaper.',
              },
              {
                id: 'media',
                label: 'Media playback',
                words: 'Pause, play on, skip or take off video and sound playing on Main.',
              },
            ] as const
          ).map((area) => (
            <div key={area.id} className="space-y-1">
              <Checkbox
                label={area.label}
                checked={node.controllerAreas?.includes(area.id) ?? false}
                onChange={(event) => {
                  const allowed = new Set(node.controllerAreas ?? []);
                  if (event.target.checked) allowed.add(area.id);
                  else allowed.delete(area.id);
                  void nodesAction(() => window.drashti.nodes.setControllerAreas(node.id, [...allowed]));
                }}
              />
              <p className="text-xs text-muted">{area.words}</p>
            </div>
          ))}
        </fieldset>
      )}
      {node.versionRefused && (
        <Notice tone="danger" compact data-testid="node-version-refused">
          This node runs Drashti {node.versionRefused}, and this computer runs{' '}
          {useNodes.getState().status?.main.version}. It needs updating: on the node, press{' '}
          <strong>Update to Drashti {useNodes.getState().status?.main.version}</strong>, or install that
          version there by hand. Until then it is refused.
        </Notice>
      )}
      {!displays || displays.displays.length === 0 ? (
        <p className="text-xs text-muted">
          {node.online ? 'It has reported no displays yet.' : 'Its displays show here once it has connected.'}
        </p>
      ) : (
        <ul className="space-y-2">
          {displays.displays.map((d) => (
            <DisplayRow
              key={d.id}
              display={d}
              usedBy={usedBy(d.id)}
              groups={groups}
              onUse={(groupId) => {
                void screensAction(() => window.drashti.screens.assignNodeDisplay(groupId, node.id, d.id));
              }}
            />
          ))}
        </ul>
      )}
      {removing && (
        <DarkAsk
          title={`Remove “${node.name}”?`}
          confirmLabel="Remove"
          goes={(screen) => screen.nodeId === node.id}
          back="To use it again, pair it again with a new code."
          onCancel={() => {
            setRemoving(false);
          }}
          onConfirm={() => {
            setRemoving(false);
            void nodesAction(() => window.drashti.nodes.remove(node.id));
          }}
          testId="node-remove-confirm"
        />
      )}
    </li>
  );
}

/**
 * Main's identity for its nodes could not be read (Session 23): nothing follows until a new one is
 * made here, after which each node is paired again.
 */
function IdentityHold({ problem }: { problem: string }) {
  const [asking, setAsking] = useState(false);
  return (
    <Notice
      tone="danger"
      title="The nodes cannot follow this computer"
      data-testid="nodes-identity-problem"
      actions={
        <Button
          variant="secondary"
          onClick={() => {
            setAsking(true);
          }}
        >
          Make a new identity…
        </Button>
      }
    >
      {problem}
      {asking && (
        <ConfirmDialog
          title="Make a new identity for the nodes?"
          confirmLabel="Make a new identity"
          onCancel={() => {
            setAsking(false);
          }}
          onConfirm={() => {
            setAsking(false);
            void nodesAction(() => window.drashti.nodes.newIdentity());
          }}
          testId="nodes-new-identity-confirm"
        >
          <p>
            Every node paired with this computer must then be paired again: on each node, press Unpair…, then
            pair it with a new code from here. The old identity stays in Drashti's data folder.
          </p>
        </ConfirmDialog>
      )}
    </Notice>
  );
}

export function NodesSection({ groups }: { groups: ScreenGroupConfig[] }) {
  const status = useNodes((s) => s.status);
  const error = useNodes((s) => s.error);
  const snapshot = useScreens((s) => s.snapshot);
  useEffect(() => {
    connectNodes();
  }, []);
  return (
    <section className="space-y-2" data-testid="nodes-section">
      <div className="flex items-center gap-2">
        <SectionTitle className="flex-1">Nodes (other computers)</SectionTitle>
        <Faces what="Online" names={(status?.nodes ?? []).filter((n) => n.online).map((n) => n.name)} />
        <Button
          icon={Plus}
          data-testid="pair-node"
          onClick={() => void nodesAction(() => window.drashti.nodes.startPairing())}
        >
          Pair a node
        </Button>
      </div>
      <p className="text-sm text-muted">
        Another computer on this network, running Drashti as a Node, shows this show on its own screens.
      </p>
      {error && <Notice tone="danger">{error}</Notice>}
      {status?.identityProblem && <IdentityHold problem={status.identityProblem} />}
      {status?.message && status.message !== status.identityProblem && (
        <Notice tone="warning">{status.message}</Notice>
      )}
      {status?.pairing && <PairingCard pairing={status.pairing} />}
      {status && status.nodes.length > 0 && (
        <ul className="space-y-2">
          {status.nodes.map((n) => (
            <NodeCard
              key={n.id}
              node={n}
              displays={snapshot?.nodes.find((x) => x.id === n.id)}
              groups={groups}
            />
          ))}
        </ul>
      )}
    </section>
  );
}
