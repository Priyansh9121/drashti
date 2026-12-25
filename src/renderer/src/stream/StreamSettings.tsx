import { useEffect, useId, useState } from 'react';
import { createPortal } from 'react-dom';
import type {
  DeviceChoice,
  StreamDestination,
  StreamProfile,
  StreamProfileInput,
} from '../../../shared/stream/stream';
import {
  MAX_PLACES,
  placeName,
  SOUND_DELAY_MAX_MS,
  STREAM_PRESET_IDS,
  STREAM_PRESETS,
  uploadNeededMbps,
  YOUTUBE_RTMPS_URL,
} from '../../../shared/stream/stream';
import { Button } from '../ui/buttons/Button';
import { Dialog } from '../ui/dialogs/Dialog';
import { Field, Select, Slider, TextInput } from '../ui/panels/Field';
import { HoldButton } from '../ui/buttons/HoldButton';
import { KeyRound, Plus, Trash2 } from '../ui/drawing/icons';
import { Notice } from '../ui/dialogs/Notice';
import { SectionTitle } from '../ui/panels/Panel';
import { Loading } from '../ui/panels/States';
import { Toggle } from '../ui/buttons/Toggle';
import { loadProfiles, streamAction, useStream, watchProgram } from './stream-store';
import { STREAM_FAILED } from './stream-failed-words';
import { saveTypedKey } from './key-form';
import { keyInAddress } from '../../../shared/stream/stream-schema';
import { cutText } from '../../../shared/words/text';
import { RecordingFolder } from './RecordButton';
import { VideoOutSettings } from './VideoOutSettings';
import { YouTubeSettings } from './YouTubeSettings';

/*
 * Stream settings: profiles, each with a name, where it goes (the RTMPS
 * address), its key, a preset, the camera and sound input, the delay that
 * lines the sound up with the picture, and whether Drashti's own sound goes
 * in. The key is typed once and never shown again: the window is only told
 * that one is saved. Since Session 28 a profile can send the same stream to
 * up to two more places (Facebook, another platform), each with its own key.
 */

const inputOf = (p: StreamProfile): StreamProfileInput => ({
  name: p.name,
  url: p.url,
  preset: p.preset,
  camera: p.camera,
  sound: p.sound,
  soundDelayMs: p.soundDelayMs,
  mixOwnSound: p.mixOwnSound,
  more: p.more.map((d) => ({ id: d.id, url: d.url })),
});

/**
 * The draft with each field not changed here following what was saved elsewhere since (YouTube's card in
 * Screens, the setup wizard), so saving the draft never puts an old camera back.
 */
function followed(
  draft: StreamProfileInput,
  base: StreamProfileInput,
  saved: StreamProfileInput,
): StreamProfileInput {
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  const pick = <K extends keyof StreamProfileInput>(k: K) => (same(draft[k], base[k]) ? saved[k] : draft[k]);
  return {
    name: pick('name'),
    url: pick('url'),
    preset: pick('preset'),
    camera: pick('camera'),
    sound: pick('sound'),
    soundDelayMs: pick('soundDelayMs'),
    mixOwnSound: pick('mixOwnSound'),
    more: pick('more'),
  };
}

/** Where a place's key is found, for its field's hint. */
function keyHint(url: string): string {
  const name = placeName(url);
  if (name === 'YouTube') return 'From YouTube Studio: Go live > Stream > Stream key.';
  if (name === 'Facebook') return 'From Facebook: Live Producer > Streaming software > Stream key.';
  return 'From the platform’s own live settings.';
}

/**
 * A stream key pasted on the end of an address (security SEC-2): said, and offered to move into its Stream key
 * field (`onMove`; null when it cannot be, `why` saying so). The address is still taken as it is if it is saved.
 */
function KeyInAddressNotice({
  url,
  testId,
  onMove,
  why = '',
}: {
  url: string;
  testId: string;
  onMove: ((found: { address: string; key: string }) => void) | null;
  why?: string;
}) {
  const found = keyInAddress(url);
  if (!found) return null;
  return (
    <Notice
      tone="warning"
      data-testid={testId}
      actions={
        onMove && (
          <Button
            size="sm"
            data-testid={`${testId}-move`}
            onClick={() => {
              onMove(found);
            }}
          >
            Move the key to Stream key
          </Button>
        )
      }
    >
      This address seems to end with the stream key. A key belongs in Stream key: kept in this computer’s
      secure storage and never shown again, not in the library and its backups.{why}
    </Notice>
  );
}

/** A place's key (the profile's own when no `place`): saved (never shown), or a field to paste one into. */
function KeyField({
  profile,
  place,
  index = 0,
  offered,
  onTaken,
}: {
  profile: StreamProfile;
  place?: StreamDestination;
  index?: number;
  /** A key moved out of the address (security SEC-2): put in the field, for the operator to save. */
  offered?: string;
  /** The offered key was saved, or the saved one kept. */
  onTaken?: () => void;
}) {
  const has = place ? place.hasKey : profile.hasKey;
  const url = place ? place.url : profile.url;
  // The profile's own keeps its test ids; another place's are numbered.
  const tid = (id: string) => (index === 0 ? id : `${id}-${String(index)}`);
  const storage = useStream((s) => s.profiles?.keyStorage);
  const [replacing, setReplacing] = useState(false);
  const [key, setKey] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  // A key moved here from the address: in the field once (adjusting state while rendering, as React recommends).
  const [taken, setTaken] = useState<string | undefined>(undefined);
  if (offered !== taken) {
    setTaken(offered);
    if (offered !== undefined) {
      setKey(offered);
      setReplacing(true);
    }
  }
  if (storage && !storage.available)
    return (
      <Notice tone="warning" data-testid="stream-key-unavailable">
        {storage.message}
      </Notice>
    );
  if (has && !replacing)
    return (
      <div className="flex flex-wrap items-center gap-2" data-testid={tid('stream-key-saved')}>
        <span className="inline-flex items-center gap-1.5 text-sm text-success-fg">
          <KeyRound size={14} aria-hidden="true" />
          {place ? `A key is saved for ${placeName(url)}.` : 'A key is saved for this profile.'}
        </span>
        <Button size="sm" onClick={() => setReplacing(true)}>
          Replace key
        </Button>
        <HoldButton
          to="remove the key"
          size="sm"
          onHeld={() =>
            void streamAction(
              () => window.drashti.stream.removeKey(profile.id, place?.id),
              STREAM_FAILED.removeKey,
            )
          }
        />
      </div>
    );
  return (
    <form
      className="flex flex-wrap items-start gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        // The typed key stays in the field until it is saved: a refusal or a failure keeps it to save again (UP-MUST-1,
        // key-form.ts).
        void saveTypedKey(key, (typed) => window.drashti.stream.setKey(profile.id, typed, place?.id), {
          clear: () => {
            setKey('');
          },
          say: setMessage,
          saved: (profiles) => {
            useStream.setState({ profiles });
            setReplacing(false);
            onTaken?.();
          },
        });
      }}
    >
      <Field
        label={place ? `Stream key for ${placeName(url)}` : 'Stream key'}
        hint={`${keyHint(url)} It is kept in this computer’s secure storage and never shown again.`}
        error={message}
        className="min-w-60 flex-1"
      >
        <TextInput
          type="password"
          autoComplete="off"
          spellCheck={false}
          value={key}
          data-testid={tid('stream-key-input')}
          onChange={(e) => {
            setKey(e.target.value);
          }}
        />
      </Field>
      <Button
        type="submit"
        variant="primary"
        className="mt-5"
        disabled={key.trim() === ''}
        data-testid={tid('save-stream-key')}
      >
        Save key
      </Button>
      {replacing && (
        <Button
          className="mt-5"
          onClick={() => {
            setReplacing(false);
            setKey('');
            onTaken?.();
          }}
        >
          Keep the saved key
        </Button>
      )}
    </form>
  );
}

function DeviceSelect({
  label,
  value,
  devices,
  none,
  onChange,
  testId,
}: {
  label: string;
  value: DeviceChoice | null;
  devices: DeviceChoice[];
  none: string;
  onChange: (d: DeviceChoice | null) => void;
  testId: string;
}) {
  // A chosen device that is not connected stays listed, so it is not lost by accident.
  const all = value && !devices.some((d) => d.id === value.id) ? [...devices, value] : devices;
  return (
    <Field label={label}>
      <Select
        data-testid={testId}
        value={value?.id ?? ''}
        onChange={(e) => {
          onChange(all.find((d) => d.id === e.target.value) ?? null);
        }}
      >
        <option value="">{none}</option>
        {all.map((d) => (
          <option key={d.id} value={d.id}>
            {d.label}
            {devices.some((x) => x.id === d.id) ? '' : ' (not connected)'}
          </option>
        ))}
      </Select>
    </Field>
  );
}

function ProfileForm({
  profile,
  active,
  foot,
}: {
  profile: StreamProfile;
  active: boolean;
  /** The dialog's foot, where Save profile stands: in sight however long the form is. */
  foot: HTMLElement | null;
}) {
  const formId = useId();
  const status = useStream((s) => s.status);
  const saved = inputOf(profile);
  const [draft, setDraft] = useState<StreamProfileInput>(saved);
  const [base, setBase] = useState(saved);
  // Saved elsewhere meanwhile: follow it (adjusting state while rendering, as React recommends).
  if (JSON.stringify(base) !== JSON.stringify(saved)) {
    setBase(saved);
    setDraft((d) => followed(d, base, saved));
  }
  const [error, setError] = useState<string | null>(null);
  const set = (patch: Partial<StreamProfileInput>) => {
    setDraft((d) => ({ ...d, ...patch }));
  };
  // Keys moved out of an address into a Stream key field (security SEC-2): '' for the profile's own, else a place's id.
  const [moved, setMoved] = useState<Record<string, string>>({});
  const forget = (where: string) => {
    setMoved(({ [where]: _gone, ...rest }) => rest);
  };
  const storage = useStream((s) => s.profiles?.keyStorage);
  const canKeep = !storage || storage.available;
  const changed = JSON.stringify(draft) !== JSON.stringify(saved);
  return (
    <div className="space-y-4" data-testid="stream-profile-form">
      {/* First: the one thing every new mandir has to put in (it lay under the whole form, out of sight). */}
      <section className="space-y-2" aria-label={profile.more.length > 0 ? 'Stream keys' : 'Stream key'}>
        <KeyField
          key={profile.id}
          profile={profile}
          offered={moved['']}
          onTaken={() => {
            forget('');
          }}
        />
        {profile.more.map((d, i) => (
          <KeyField
            key={d.id}
            profile={profile}
            place={d}
            index={i + 1}
            offered={moved[d.id]}
            onTaken={() => {
              forget(d.id);
            }}
          />
        ))}
      </section>
      <form
        id={formId}
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          void streamAction(
            () => window.drashti.stream.saveProfile(profile.id, draft),
            STREAM_FAILED.saveProfile,
          ).then((r) => {
            setError(r.ok ? null : r.message);
          });
        }}
      >
        <div className="grid grid-cols-2 gap-3">
          <Field label="Profile name">
            <TextInput
              value={draft.name}
              onChange={(e) => set({ name: e.target.value })}
              data-testid="stream-name"
            />
          </Field>
          <Field label="Internet" hint={STREAM_PRESETS[draft.preset].note}>
            <Select
              value={draft.preset}
              data-testid="stream-preset"
              onChange={(e) =>
                set({ preset: STREAM_PRESET_IDS.find((id) => id === e.target.value) ?? 'good' })
              }
            >
              {STREAM_PRESET_IDS.map((id) => (
                <option key={id} value={id}>
                  {STREAM_PRESETS[id].label}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <Field
          label="Address"
          hint={`From YouTube Studio: Go live > Stream > Stream URL. For YouTube it is ${YOUTUBE_RTMPS_URL}.`}
        >
          <TextInput
            value={draft.url}
            onChange={(e) => set({ url: e.target.value })}
            data-testid="stream-url"
          />
        </Field>
        <KeyInAddressNotice
          url={draft.url}
          testId="stream-url-has-key"
          onMove={
            canKeep
              ? (found) => {
                  set({ url: found.address });
                  setMoved((m) => ({ ...m, '': found.key }));
                }
              : null
          }
        />
        <OtherPlaces
          draft={draft}
          set={set}
          onMove={
            canKeep
              ? (i, found) => {
                  const id = draft.more?.[i]?.id;
                  if (!id || !profile.more.some((d) => d.id === id)) return;
                  set({
                    more: (draft.more ?? []).map((x, n) => (n === i ? { ...x, url: found.address } : x)),
                  });
                  setMoved((m) => ({ ...m, [id]: found.key }));
                }
              : null
          }
          saved={profile.more.map((d) => d.id)}
        />
        <SectionTitle>Camera and sound</SectionTitle>
        {!status?.programOn && <Loading label="Looking for cameras and sound inputs…" />}
        <div className="grid grid-cols-2 gap-3">
          <DeviceSelect
            label="Camera (or capture card)"
            value={draft.camera}
            devices={status?.inputs.cameras ?? []}
            none="No camera"
            onChange={(camera) => set({ camera })}
            testId="stream-camera"
          />
          <DeviceSelect
            label="Sound input (the mixer’s line in)"
            value={draft.sound}
            devices={status?.inputs.microphones ?? []}
            none="No sound input"
            onChange={(sound) => set({ sound })}
            testId="stream-sound"
          />
        </div>
        <Field
          label="Sound delay"
          hint="Holds the sound back to line it up with the camera’s picture: raise it if lips move after the words are heard."
        >
          <Slider
            min={0}
            max={SOUND_DELAY_MAX_MS}
            step={10}
            value={draft.soundDelayMs}
            format={(v) => `${v} ms`}
            data-testid="stream-delay"
            onChange={(e) => set({ soundDelayMs: Number(e.target.value) })}
          />
        </Field>
        <div className="space-y-1">
          <Toggle
            checked={draft.mixOwnSound}
            onChange={(mixOwnSound) => set({ mixOwnSound })}
            label="Put Drashti’s own sound in the stream (videos and audio cues)"
            data-testid="stream-own-sound"
          />
          <p className="text-xs text-faint">
            For a mandir whose mixer cannot send the hall’s sound to this computer. Leave it off when the
            mixer’s feed already has it, or it is heard twice.
          </p>
        </div>
        {error && <Notice tone="danger">{error}</Notice>}
      </form>
      {foot &&
        createPortal(
          <>
            <p className="mr-auto text-sm text-muted">
              {changed ? 'Not saved yet.' : 'Everything here is saved.'}
            </p>
            {!active && (
              <Button
                onClick={() =>
                  void streamAction(
                    () => window.drashti.stream.useProfile(profile.id),
                    STREAM_FAILED.useProfile,
                  ).then((r) => {
                    setError(r.ok ? null : r.message);
                  })
                }
              >
                Use this profile
              </Button>
            )}
            <Button
              type="submit"
              form={formId}
              variant="primary"
              disabled={!changed}
              data-testid="save-stream-profile"
            >
              Save profile
            </Button>
          </>,
          foot,
        )}
    </div>
  );
}

/**
 * The other places the same stream goes to (Session 28): two at most, each an address (its key below once
 * it is saved), and the upload all of them need at the preset chosen.
 */
function OtherPlaces({
  draft,
  set,
  onMove,
  saved,
}: {
  draft: StreamProfileInput;
  set: (patch: Partial<StreamProfileInput>) => void;
  /** Move a key pasted on the end of the place's address into its Stream key field (security SEC-2). */
  onMove: ((index: number, found: { address: string; key: string }) => void) | null;
  /** The ids of the places saved already: only those have a Stream key field yet. */
  saved: readonly string[];
}) {
  const more = draft.more ?? [];
  const places = 1 + more.length;
  const preset = STREAM_PRESETS[draft.preset];
  return (
    <div className="space-y-2" data-testid="stream-other-places">
      {more.map((d, i) => (
        <div key={d.id ?? `new-${String(i)}`} className="space-y-2">
          <div className="flex items-end gap-2">
            <Field
              label={`Also send to (${placeName(d.url)})`}
              hint="Facebook: Live Producer > Streaming software > Server URL (rtmps://…)."
              className="flex-1"
            >
              <TextInput
                value={d.url}
                data-testid={`stream-place-url-${String(i + 1)}`}
                onChange={(e) => {
                  set({ more: more.map((x, n) => (n === i ? { ...x, url: e.target.value } : x)) });
                }}
              />
            </Field>
            <Button
              icon={Trash2}
              aria-label={`Take out ${placeName(d.url)}`}
              data-testid={`stream-place-remove-${String(i + 1)}`}
              onClick={() => {
                set({ more: more.filter((_, n) => n !== i) });
              }}
            >
              Take out
            </Button>
          </div>
          <KeyInAddressNotice
            url={d.url}
            testId={`stream-place-url-has-key-${String(i + 1)}`}
            onMove={
              onMove && d.id && saved.includes(d.id)
                ? (found) => {
                    onMove(i, found);
                  }
                : null
            }
            why={onMove && !(d.id && saved.includes(d.id)) ? ' Save the profile, then move it.' : ''}
          />
        </div>
      ))}
      <div className="flex flex-wrap items-center gap-3">
        {places < MAX_PLACES && (
          <Button
            size="sm"
            icon={Plus}
            data-testid="stream-add-place"
            onClick={() => {
              set({ more: [...more, { url: 'rtmps://' }] });
            }}
          >
            Also send to another platform
          </Button>
        )}
        <p className="text-xs text-muted" data-testid="stream-upload-needed">
          {places > 1 ? `${String(places)} places at once: needs` : 'Needs'} an upload of about{' '}
          {String(uploadNeededMbps(preset, places))} Mbps (compare it with a speed test on this computer).
          {places > 1 && draft.preset !== 'several' ? ' The Several platforms preset needs less.' : ''}
        </p>
      </div>
    </div>
  );
}

export function StreamSettings() {
  const open = useStream((s) => s.settingsOpen);
  return open ? <SettingsDialog /> : null;
}

export function SettingsDialog() {
  const profiles = useStream((s) => s.profiles);
  const [shown, setShown] = useState<string | null>(null);
  const [foot, setFoot] = useState<HTMLElement | null>(null);
  useEffect(() => {
    void loadProfiles();
    // The device lists come from the stream's page: keep it running while the settings are open.
    return watchProgram();
  }, []);
  const id = shown ?? profiles?.activeId ?? null;
  const profile = profiles?.profiles.find((p) => p.id === id) ?? null;
  return (
    <Dialog
      title="Stream settings"
      subtitle="Where the stream goes, and what it takes in."
      size="md"
      onClose={() => useStream.setState({ settingsOpen: false })}
      closeLabel="Close stream settings"
      testId="stream-settings"
      footer={<div ref={setFoot} className="flex min-w-0 flex-1 items-center justify-end gap-[10px]" />}
      bodyClassName="space-y-4"
    >
      {!profiles || !profile ? (
        <Loading />
      ) : (
        <>
          <div className="flex flex-wrap items-end gap-2">
            <Field label="Profile" className="min-w-48 flex-1">
              <Select
                value={profile.id}
                data-testid="stream-profile-select"
                onChange={(e) => {
                  setShown(e.target.value);
                }}
              >
                {profiles.profiles.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                    {p.id === profiles.activeId ? ' (in use)' : ''}
                  </option>
                ))}
              </Select>
            </Field>
            <Button
              icon={Plus}
              onClick={() =>
                void streamAction(
                  () =>
                    window.drashti.stream.saveProfile(null, {
                      ...inputOf(profile),
                      name: cutText(`${profile.name} (copy)`, 80),
                    }),
                  STREAM_FAILED.newProfile,
                ).then((r) => {
                  if (r.ok) setShown(r.profiles.activeId);
                })
              }
            >
              New profile
            </Button>
            <HoldButton
              to="remove the profile"
              disabled={profiles.profiles.length <= 1}
              onHeld={() =>
                void streamAction(
                  () => window.drashti.stream.removeProfile(profile.id),
                  STREAM_FAILED.removeProfile,
                ).then((r) => {
                  if (r.ok) setShown(null);
                })
              }
            />
          </div>
          <ProfileForm
            key={profile.id}
            profile={profile}
            active={profile.id === profiles.activeId}
            foot={foot}
          />
          <YouTubeSettings key={`youtube-${profile.id}`} profile={profile} />
          <section className="space-y-2" aria-label="Recording folder">
            <SectionTitle>Recording folder</SectionTitle>
            <RecordingFolder />
          </section>
          <VideoOutSettings />
        </>
      )}
    </Dialog>
  );
}
