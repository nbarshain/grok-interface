import { useEffect, useState } from 'react';

interface SettingsPanelProps {
  onClose: () => void;
}

export function SettingsPanel({ onClose }: SettingsPanelProps) {
  const [webhookUrl, setWebhookUrl] = useState('');
  const [webhookKey, setWebhookKey] = useState('');
  const [hasKey, setHasKey] = useState(false);
  const [status, setStatus] = useState('');

  useEffect(() => {
    window.grok?.getConfig().then((config) => {
      setWebhookUrl(config.webhookUrl);
      setHasKey(config.hasKey);
    });
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!window.grok) return;
    const config = await window.grok.saveConfig({ webhookUrl, webhookKey: webhookKey || undefined });
    setWebhookUrl(config.webhookUrl);
    setHasKey(config.hasKey);
    setWebhookKey('');
    setStatus('Saved');
  };

  return (
    <div className="settings-overlay" onClick={onClose}>
      <form className="settings-panel" onClick={(e) => e.stopPropagation()} onSubmit={handleSave}>
        <h3>Settings</h3>
        <label>
          Webhook URL
          <input
            className="settings-url"
            type="url"
            value={webhookUrl}
            onChange={(e) => {
              setWebhookUrl(e.target.value);
              setStatus('');
            }}
          />
        </label>
        <label>
          Webhook key
          <input
            className="settings-key"
            type="password"
            autoComplete="off"
            placeholder={hasKey ? 'Saved (leave blank to keep)' : 'Not set'}
            value={webhookKey}
            onChange={(e) => {
              setWebhookKey(e.target.value);
              setStatus('');
            }}
          />
        </label>
        <div className="settings-actions">
          <span className="settings-status">{status}</span>
          <button type="button" className="settings-cancel" onClick={onClose}>
            Close
          </button>
          <button type="submit" className="settings-save">
            Save
          </button>
        </div>
      </form>
    </div>
  );
}
