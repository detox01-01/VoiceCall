import { RefreshCw, Sliders } from 'lucide-react';

interface DeviceSettingsProps {
  devices: MediaDeviceInfo[];
  selectedDeviceId: string;
  echoCancellation: boolean;
  noiseSuppression: boolean;
  autoGainControl: boolean;
  pushToTalk: boolean;
  displayName: string;
  onDisplayNameChange: (name: string) => void;
  onDeviceChange: (deviceId: string) => void;
  onRefreshDevices: () => void;
  onToggleOption: (key: 'echoCancellation' | 'noiseSuppression' | 'autoGainControl', value: boolean) => void;
  onTogglePushToTalk: (value: boolean) => void;
}

export function DeviceSettings({
  devices,
  selectedDeviceId,
  echoCancellation,
  noiseSuppression,
  autoGainControl,
  pushToTalk,
  displayName,
  onDisplayNameChange,
  onDeviceChange,
  onRefreshDevices,
  onToggleOption,
  onTogglePushToTalk,
}: DeviceSettingsProps) {
  return (
    <section className="space-y-5 rounded-2xl border border-slate-800/80 bg-slate-900/60 p-5 sm:p-6">
      <div className="flex items-center gap-2">
        <Sliders className="h-4 w-4 text-cyan-400" />
        <h2 className="text-base font-semibold text-white">Audio & Profile Settings</h2>
      </div>

      <div>
        <label className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-slate-400">
          Display Name (reconnection applies)
        </label>
        <input
          type="text"
          value={displayName}
          onChange={(e) => onDisplayNameChange(e.target.value)}
          placeholder="Your nickname"
          maxLength={24}
          className="w-full rounded-xl border border-slate-700 bg-slate-950/80 px-4 py-2.5 text-sm text-white focus:border-cyan-500 focus:outline-none"
        />
      </div>

      <div>
        <div className="mb-1.5 flex items-center justify-between">
          <label className="text-xs font-medium uppercase tracking-wider text-slate-400">
            Microphone
          </label>
          <button
            type="button"
            onClick={onRefreshDevices}
            className="inline-flex items-center gap-1 text-xs text-cyan-400 hover:text-cyan-300"
          >
            <RefreshCw className="h-3 w-3" />
            Refresh
          </button>
        </div>
        <select
          value={selectedDeviceId}
          onChange={(e) => onDeviceChange(e.target.value)}
          className="w-full rounded-xl border border-slate-700 bg-slate-950/80 px-3.5 py-2.5 text-sm text-white focus:border-cyan-500 focus:outline-none"
        >
          <option value="">Default Microphone</option>
          {devices.map((d, i) => (
            <option key={d.deviceId || i} value={d.deviceId}>
              {d.label || `Microphone ${i + 1}`}
            </option>
          ))}
        </select>
      </div>

      <div className="space-y-2.5">
        <ToggleRow
          label="Push-to-Talk Mode"
          description="Hold Space (PC) or the Talk button (phone) to transmit."
          checked={pushToTalk}
          onChange={onTogglePushToTalk}
        />
        <ToggleRow
          label="Echo Cancellation"
          description="Prevents phone speaker audio from looping back into your mic."
          checked={echoCancellation}
          onChange={(v) => onToggleOption('echoCancellation', v)}
        />
        <ToggleRow
          label="Noise Suppression"
          description="Reduces background fan, keyboard, and ambient noise."
          checked={noiseSuppression}
          onChange={(v) => onToggleOption('noiseSuppression', v)}
        />
        <ToggleRow
          label="Auto Gain Control"
          description="Automatically balances your mic loudness."
          checked={autoGainControl}
          onChange={(v) => onToggleOption('autoGainControl', v)}
        />
      </div>
    </section>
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
        className="h-5 w-5 rounded border-slate-600 bg-slate-800 accent-cyan-500"
      />
    </label>
  );
}
