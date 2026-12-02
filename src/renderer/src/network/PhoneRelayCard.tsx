import { useEffect, useSyncExternalStore } from 'react';
import { PHONE_RELAY_OFF } from '../../../shared/phone-relay';
import { useMode } from '../operator/mode-store';
import { RelayCard } from './RelayCard';
import type { RelayCardController } from './relay-controller';

export interface PhoneRelayCardProps {
  editable: boolean;
  controller?: RelayCardController;
}
function ControlledCard({ editable, controller }: { editable: boolean; controller: RelayCardController }) {
  useMode((s) => s.mode);
  const pro = useMode.getState().mode === 'pro';
  const view = useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot);
  useEffect(() => {
    controller.start();
    return () => controller.dispose();
  }, [controller]);
  return (
    <RelayCard
      key={view.privateGeneration}
      {...view}
      editable={editable && pro}
      onConfigure={(value) => controller.configure(value)}
      onSetOn={(on) => controller.setOn(on)}
      onStartPairing={(kind, name) => controller.startPairing(kind, name)}
      onCancelPairing={() => controller.cancelPairing()}
      onForget={() => controller.forget()}
    />
  );
}
/** No default API exists: this component remains unmounted by the application. */
export function PhoneRelayCard({ editable, controller }: PhoneRelayCardProps) {
  if (controller) return <ControlledCard editable={editable} controller={controller} />;
  return (
    <RelayCard
      editable={false}
      status={PHONE_RELAY_OFF}
      config={null}
      offer={null}
      onConfigure={() => {
        /* Inert test/fallback callback. */
      }}
      onSetOn={() => {
        /* Inert test/fallback callback. */
      }}
      onStartPairing={() => {
        /* Inert test/fallback callback. */
      }}
      onCancelPairing={() => {
        /* Inert test/fallback callback. */
      }}
      onForget={() => {
        /* Inert test/fallback callback. */
      }}
    />
  );
}
