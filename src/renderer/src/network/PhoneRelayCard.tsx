import { PHONE_RELAY_OFF } from '../../../shared/phone-relay';
import { RelayCard } from './RelayCard';
import type { RelayCardController } from './relay-controller';

export interface PhoneRelayCardProps {
  editable: boolean;
  controller?: RelayCardController;
}

/** Fail-closed wrapper scaffold. Its actual IPC lifecycle follows the controller's observed RED. */
export function PhoneRelayCard({ editable }: PhoneRelayCardProps) {
  return (
    <RelayCard
      editable={editable}
      status={PHONE_RELAY_OFF}
      config={null}
      offer={null}
      onConfigure={() => {}}
      onSetOn={() => {}}
      onStartPairing={() => {}}
      onCancelPairing={() => {}}
      onForget={() => {}}
    />
  );
}
