import { useEffect, useState } from 'react';
import type { AppConfig, SlackOwner, SlackStatus } from '../data/types';

interface SettingsPanelProps {
  onClose: () => void;
}

const SLACK_STATE_LABEL: Record<SlackStatus['state'], string> = {
  unset: 'Not set',
  connecting: 'Connecting…',
  connected: 'Connected',
  error: 'Error',
};

export function SettingsPanel({ onClose }: SettingsPanelProps) {
  const [webhookUrl, setWebhookUrl] = useState('');
  const [webhookKey, setWebhookKey] = useState('');
  const [hasKey, setHasKey] = useState(false);
  const [slackToken, setSlackToken] = useState('');
  const [hasSlackToken, setHasSlackToken] = useState(false);
  const [slackStatus, setSlackStatus] = useState<SlackStatus>({ state: 'unset' });
  const [slackUser, setSlackUser] = useState<SlackOwner | null>(null);
  const [status, setStatus] = useState('');

  const apply = (config: AppConfig) => {
    setWebhookUrl(config.webhookUrl);
    setHasKey(config.hasKey);
    setHasSlackToken(config.hasSlackToken);
    setSlackStatus(config.slackStatus);
    setSlackUser(config.slackUser);
  };

  useEffect(() => {
    window.grok?.getConfig().then(apply);
    const offStatus = window.grok?.onSlackStatus(setSlackStatus);
    const offUser = window.grok?.onSlackUser(setSlackUser);
    return () => {
      offStatus?.();
      offUser?.();
    };
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!window.grok) return;
    apply(await window.grok.saveConfig({ webhookUrl, webhookKey: webhookKey || undefined, slackAppToken: slackToken || undefined }));
    setWebhookKey('');
    setSlackToken('');
    setStatus('Saved');
  };

  const handleResetSlackUser = async () => {
    if (window.grok) apply(await window.grok.resetSlackUser());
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
        <label>
          Slack app token
          <input
            className="settings-slack-token"
            type="password"
            autoComplete="off"
            placeholder={hasSlackToken ? 'Saved (leave blank to keep)' : 'xapp-… (connections:write)'}
            value={slackToken}
            onChange={(e) => {
              setSlackToken(e.target.value);
              setStatus('');
            }}
          />
        </label>
        <div className="settings-slack">
          <span className={`settings-slack-status settings-slack-${slackStatus.state}`}>
            Slack: {SLACK_STATE_LABEL[slackStatus.state]}
            {slackStatus.state === 'error' && slackStatus.error ? ` (${slackStatus.error})` : ''}
          </span>
          <span className="settings-slack-user">
            Accepted user: {slackUser ? `${slackUser.name || 'unnamed'} (${slackUser.id})` : 'none yet (first click claims it)'}
            {slackUser && (
              <button type="button" className="settings-slack-reset" onClick={handleResetSlackUser}>
                Reset
              </button>
            )}
          </span>
        </div>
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
