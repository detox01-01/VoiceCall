import { Bell, RefreshCw, Sliders, X } from 'lucide-react';
import type { PushState } from '../utils/pushNotifications';

interface DeviceSettingsProps {
  devices: MediaDeviceInfo[];
  selectedDeviceId: string;
  echoCancellation: boolean;
  noiseSuppression: boolean;
  autoGainControl: boolean;
  enhancedNoiseCancellation: boolean;
  pushToTalk: boolean;
  pushState: PushState;
  onTogglePush: (enable: boolean) => void;
  onDeviceChange: (deviceId: string) => void;
  onRefreshDevices: () => void;
  onToggleOption: (
    key: 'echoCancellation' | 'noiseSuppression' | 'autoGainControl' | 'enhancedNoiseCancellation',
    value: boolean,
  ) => void;
  onTogglePushToTalk: (value: boolean) => void;
  onClose: () => void;
}

export function DeviceSettings({
  devices,
  selectedDeviceId,
  echoCancellation,
  noiseSuppression,
  autoGainControl,
  enhancedNoiseCancellation,
  pushToTalk,
  pushState,
  onTogglePush,
  onDeviceChange,
  onRefreshDevices,
  onToggleOption,
  onTogglePushToTalk,
  onClose,
}: DeviceSettingsProps) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/75 p-4 backdrop-blur-sm sm:items-center">
      <section className="w-full max-w-md space-y-4 rounded-3xl border border-slate-800 bg-slate-900 p-5 shadow-2xl">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Sliders className="h-4 w-4 text-emerald-400" />
            <h2 className="text-base font-semibold text-white">Audio Settings</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <label className="text-xs font-medium uppercase tracking-wider text-slate-400">
              Microphone
            </label>
            <button
              type="button"
              onClick={onRefreshDevices}
              className="inline-flex items-center gap-1 text-xs text-emerald-400 hover:text-emerald-300"
            >
              <RefreshCw className="h-3 w-3" />
              Refresh
            </button>
          </div>
          <select
            value={selectedDeviceId}
            onChange={(e) => onDeviceChange(e.target.value)}
            className="w-full rounded-xl border border-slate-700 bg-slate-950/80 px-3.5 py-2.5 text-sm text-white focus:border-emerald-500 focus:outline-none"
          >
            <option value="">Default Microphone</option>
            {devices.map((d, i) => (
              <option key={d.deviceId || i} value={d.deviceId}>
                {d.label || `Microphone ${i + 1}`}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between gap-4 rounded-xl border border-slate-800 bg-slate-950/50 px-4 py-3">
            <div className="flex items-start gap-2.5">
              <Bell className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
              <div>
                <div className="text-sm font-medium text-white">Call Alerts (Closed / Locked)</div>
                <div className="text-xs text-slate-400">
                  {pushState === 'unsupported'
                    ? 'On iPhone, add VoiceCall to Home Screen first to enable alerts.'
                    : pushState === 'denied'
                      ? 'Blocked in browser settings. Enable Notifications to get alerts.'
                      : 'Sends one clean notification when someone calls while offline.'}
                </div>
              </div>
            </div>
            {pushState !== 'unsupported' && pushState !== 'denied' && (
              <button
                type="button"
                onClick={() => onTogglePush(pushState !== 'enabled')}
                className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  pushState === 'enabled'
                    ? 'bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/35 hover:bg-emerald-500/25'
                    : 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
                }`}
              >
                {pushState === 'enabled' ? 'On' : 'Enable'}
              </button>
            )}
          </div>
          <ToggleRow
            label="Push-to-Talk Mode"
            description="Hold Space (PC) or Hold button (phone) to speak."
            checked={pushToTalk}
            onChange={onTogglePushToTalk}
          />
          <ToggleRow
            label="Enhanced Noise Cancellation"
            description="Cuts fan/AC rumble, hiss, and quiet background noise with a voice gate."
            checked={enhancedNoiseCancellation}
            onChange={(v) => onToggleOption('enhancedNoiseCancellation', v)}
          />
          <ToggleRow
            label="Echo Cancellation"
            description="Prevents speaker sound from looping into your mic."
            checked={echoCancellation}
            onChange={(v) => onToggleOption('echoCancellation', v)}
          />
          <ToggleRow
            label="Noise Suppression"
            description="Reduces background fan and ambient noise."
            checked={noiseSuppression}
            onChange={(v) => onToggleOption('noiseSuppression', v)}
          />
          <ToggleRow
            label="Auto Gain Control"
            description="Automatically balances microphone volume."
            checked={autoGainControl}
            onChange={(v) => onToggleOption('autoGainControl', v)}
          />
        </div>
      </section>
    </div>
  );
}

function ToggleRow({
  label,
  description,
  checked,
  onChange,
}: {
  label: string;
  description: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-4 rounded-xl border border-slate-800 bg-slate-950/50 px-4 py-3">
      <div>
        <div className="text-sm font-medium text-white">{label}</div>
        <div className="text-xs text-slate-400">{description}</div>
      </div>
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="h-5 w-5 rounded border-slate-600 bg-slate-800 accent-emerald-500"
      />
    </label>
  );
}
